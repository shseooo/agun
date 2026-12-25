/**
 * Headless balance simulator.
 *
 * Usage:
 *   node scripts/balance.ts [runs=300] [average|good] [--plan '<json>']   whole runs
 *   node scripts/balance.ts --floors [samples=80] [model=good] [--plan '<json>']  single floors
 *
 * --plan overrides FLOOR_PLAN without editing floors.ts: a JSON array
 * of 8 {enemies, allies, skill} entries. Boards are built by calling
 * generateFloor with the file plan and relics, then adding/removing
 * random units (empties -> owner, or owner -> empty, shuffled) by the
 * delta between the override and the file plan, so relic count effects
 * (reinforce/sabotage) still apply on top; the floor's skill is set
 * from the override. The enemy then plays chooseMoveWithSkill with
 * that skill. In whole-run mode, choose/retry still go through
 * runReducer for relic/banner bookkeeping, but the new battle is
 * rebuilt with the overridden board afterwards.
 *
 * Whole-run mode plays through runReducer from src/game/run.ts:
 *   start -> (move / advance)* -> choose / retry -> ...
 * Per-floor win rates are FIRST-ATTEMPT rates: a floor only counts as
 * reached once per run, and a win on a banner retry does not count as a
 * first-attempt win (the retry still progresses the run, as a real
 * player would use it). Average moves / 150-move-limit hits cover every
 * battle attempt, including retries.
 *
 * Single-floor mode plays floor f directly, so every floor gets the same
 * number of samples: the player is given f-1 random relics (respecting
 * each relic's max), then that one floor is played through runReducer
 * move/advance only (no retry: banner has no effect here). Work is
 * spread over at most 4 worker threads, one job per floor/sample pair
 * with a seed derived from (floor, sample), so results do not depend
 * on how tasks are partitioned.
 *
 * Player models (both modes):
 *   average: chooseMove normal on 70% of turns, hard on 30%
 *   good:    chooseMove hard on every turn
 * The enemy plays chooseMoveWithSkill with floor.skill (0 = easy,
 * 0.5 = normal, 1 = hard). Whole-run relic choices are random from
 * the offers.
 */
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { chooseMove, chooseMoveWithSkill } from "../src/game/ai.ts";
import { FLOOR_COUNT, FLOOR_PLAN, generateFloor, mulberry32 } from "../src/game/floors.ts";
import { RELICS } from "../src/game/relics.ts";
import { createBattle, reachOf, runReducer } from "../src/game/run.ts";
import type { Run, RunAction } from "../src/game/run-types.ts";
import type { CellKey, Difficulty, Floor, FloorKind, Owner, RelicId, Relics } from "../src/game/types.ts";

const MOVE_LIMIT = 150;

const RELIC_IDS: readonly RelicId[] = [
  "reinforce",
  "sabotage",
  "boots",
  "afterimage",
  "shield",
  "momentum",
  "ambush",
  "banner",
];

type Model = "average" | "good";

interface FloorStats {
  reached: number;
  firstWins: number;
}

interface RunResult {
  cleared: boolean;
  everOwned: ReadonlySet<RelicId>;
}

interface ModelStats {
  runs: number;
  cleared: number;
  floors: Map<number, FloorStats>;
  battles: number;
  totalMoves: number;
  limitHits: number;
  results: RunResult[];
}

function newModelStats(): ModelStats {
  return {
    runs: 0,
    cleared: 0,
    floors: new Map(),
    battles: 0,
    totalMoves: 0,
    limitHits: 0,
    results: [],
  };
}

function floorStatsFor(stats: ModelStats, index: number): FloorStats {
  let entry = stats.floors.get(index);
  if (!entry) {
    entry = { reached: 0, firstWins: 0 };
    stats.floors.set(index, entry);
  }
  return entry;
}

function playerDifficulty(model: Model, rng: () => number): Difficulty {
  if (model === "good") return "hard";
  return rng() < 0.7 ? "normal" : "hard";
}

function noteOwned(state: Run, everOwned: Set<RelicId>): void {
  for (const id of RELIC_IDS) {
    if ((state.relics[id] ?? 0) > 0) everOwned.add(id);
  }
}

interface BattleOutcome {
  /** The battle reached phase "over" (outcome win or lose). */
  finished: boolean;
  /** moveCount delta over this battle attempt. */
  moves: number;
}

/**
 * Play one battle attempt through move/advance. Returns false when the
 * battle got stuck (the caller then ends the run / scores a loss). The
 * reducer itself ends a battle once moveCount reaches 150.
 */
function playBattleCore(
  getState: () => Run,
  dispatch: (action: RunAction) => void,
  model: Model,
  rng: () => number,
): BattleOutcome {
  const startMoveCount = getState().battle.moveCount;

  for (let guard = 0; guard < 10_000; guard++) {
    const battle = getState().battle;
    if (battle.phase === "over") break;
    if (battle.phase === "idle") {
      if (battle.moveCount - startMoveCount >= MOVE_LIMIT) break;
      const move =
        battle.turn === "player"
          ? chooseMove(
              battle.board,
              battle.turn,
              playerDifficulty(model, rng),
              reachOf(getState().relics),
              rng,
            )
          : chooseMoveWithSkill(
              battle.board,
              battle.turn,
              battle.floor.skill,
              reachOf(getState().relics),
              rng,
            );
      if (!move) {
        // Should not happen in idle: the reducer settles no-move
        // positions on advance. Nudge it and give up if it sticks.
        const before = getState();
        dispatch({ type: "advance" });
        if (getState() === before) break;
        continue;
      }
      const before = getState();
      dispatch({ type: "move", move });
      if (getState() === before) break; // move ignored: do not spin forever
    } else {
      dispatch({ type: "advance" });
    }
  }

  const finalState = getState();
  return {
    finished: finalState.battle.phase === "over",
    moves: finalState.battle.moveCount - startMoveCount,
  };
}

function playBattle(
  getState: () => Run,
  dispatch: (action: RunAction) => void,
  model: Model,
  stats: ModelStats,
  rng: () => number,
): boolean {
  const outcome = playBattleCore(getState, dispatch, model, rng);
  stats.battles += 1;
  stats.totalMoves += outcome.moves;
  if (outcome.moves >= MOVE_LIMIT) stats.limitHits += 1;
  return outcome.finished;
}

interface PlanEntry {
  enemies: number;
  allies: number;
  skill: number;
}

/** Parse and validate a --plan JSON array of FLOOR_COUNT entries. */
function parsePlan(raw: string): PlanEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error(`--plan is not valid JSON: ${raw}`);
    process.exit(1);
  }
  if (!Array.isArray(parsed) || parsed.length !== FLOOR_COUNT) {
    console.error(`--plan must be a JSON array of ${FLOOR_COUNT} entries`);
    process.exit(1);
  }
  return parsed.map((entry, index) => {
    if (
      typeof entry !== "object" ||
      entry === null ||
      !Number.isInteger((entry as PlanEntry).enemies) ||
      (entry as PlanEntry).enemies < 0 ||
      !Number.isInteger((entry as PlanEntry).allies) ||
      (entry as PlanEntry).allies < 0 ||
      typeof (entry as PlanEntry).skill !== "number" ||
      !Number.isFinite((entry as PlanEntry).skill)
    ) {
      console.error(`--plan entry ${index + 1} needs integer enemies/allies >= 0 and a finite skill`);
      process.exit(1);
    }
    return {
      enemies: (entry as PlanEntry).enemies,
      allies: (entry as PlanEntry).allies,
      skill: Math.min(1, Math.max(0, (entry as PlanEntry).skill)),
    };
  });
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Add `delta` units of `owner` (or remove `-delta`) on a mutable board copy. */
function adjustCounts(
  board: Record<CellKey, Owner | null>,
  owner: Owner,
  delta: number,
  rng: () => number,
): void {
  if (delta > 0) {
    const empties = shuffled(Object.keys(board).filter((key) => board[key] === null), rng);
    for (const key of empties.slice(0, delta)) board[key] = owner;
  } else if (delta < 0) {
    const owned = shuffled(Object.keys(board).filter((key) => board[key] === owner), rng);
    for (const key of owned.slice(0, -delta)) board[key] = null;
  }
}

/**
 * generateFloor, then (with a plan override) shift unit counts by the
 * delta between the override and the file plan and set the skill.
 * Relic count effects already applied by generateFloor stay on top.
 */
function generateFloorFor(
  index: number,
  seed: number,
  relics: Relics,
  plan: PlanEntry[] | undefined,
  rng: () => number,
): Floor {
  const base = generateFloor(index, seed, relics);
  if (!plan) return base;
  const target = plan[index - 1] as PlanEntry;
  const filePlan = FLOOR_PLAN[index - 1] as { enemies: number; allies: number; skill: number };
  const board: Record<CellKey, Owner | null> = { ...base.board };
  adjustCounts(board, "enemy", target.enemies - filePlan.enemies, rng);
  adjustCounts(board, "player", target.allies - filePlan.allies, rng);
  return { ...base, skill: target.skill, board };
}

function playRun(
  model: Model,
  seed: number,
  rng: () => number,
  stats: ModelStats,
  plan: PlanEntry[] | undefined,
): RunResult {
  let state: Run | null;
  if (plan) {
    state = {
      seed,
      relics: {},
      battle: createBattle(generateFloorFor(1, seed, {}, plan, rng), {}),
      offers: [],
    };
  } else {
    state = runReducer(null, { type: "start", seed });
    if (!state) throw new Error(`runReducer returned no run for seed ${seed}`);
  }

  const everOwned = new Set<RelicId>();
  noteOwned(state, everOwned);
  let attemptForFloor = 0;
  let currentFloorIndex = -1;

  const dispatch = (action: RunAction): void => {
    state = runReducer(state, action);
  };

  while (state) {
    const floorIndex = state.battle.floor.index;
    if (floorIndex !== currentFloorIndex) {
      currentFloorIndex = floorIndex;
      attemptForFloor = 0;
    }
    attemptForFloor += 1;
    const isFirstAttempt = attemptForFloor === 1;
    if (isFirstAttempt) floorStatsFor(stats, floorIndex).reached += 1;

    const finished = playBattle(() => state as Run, dispatch, model, stats, rng);
    if (!finished) break; // move limit / stuck: run ends here
    if (!state) break;

    const { battle } = state;
    if (battle.outcome === "win") {
      if (isFirstAttempt) floorStatsFor(stats, floorIndex).firstWins += 1;
      if (floorIndex === 8) {
        stats.cleared += 1;
        return { cleared: true, everOwned };
      }
      if (battle.phase === "over" && state.offers.length > 0) {
        const pick = state.offers[Math.floor(rng() * state.offers.length)] as RelicId;
        dispatch({ type: "choose", relic: pick });
        if (state && plan) {
          // The reducer generated the next floor from the file plan;
          // rebuild it with the override (relic gain is kept).
          state = {
            ...state,
            battle: createBattle(
              generateFloorFor(state.battle.floor.index, state.seed, state.relics, plan, rng),
              state.relics,
            ),
            offers: [],
          };
        }
        if (state) noteOwned(state, everOwned);
      } else {
        // No offers (e.g. every relic maxed): try advancing into the
        // next floor; if the reducer will not move on, end the run.
        const before: Run | null = state;
        dispatch({ type: "advance" });
        if (!state || state === before || state.battle.floor.index === floorIndex) break;
      }
    } else if (battle.outcome === "lose") {
      if ((state.relics.banner ?? 0) > 0) {
        const before: Run | null = state;
        dispatch({ type: "retry" });
        if (!state || state === before) break; // retry ignored
        if (plan) {
          // Rebuild the replayed floor with the override (the seed
          // increment and banner spend from the reducer are kept).
          state = {
            ...state,
            battle: createBattle(
              generateFloorFor(state.battle.floor.index, state.seed, state.relics, plan, rng),
              state.relics,
            ),
            offers: [],
          };
        }
      } else {
        break;
      }
    } else {
      break; // phase "over" without an outcome: treat as run end
    }
  }

  return { cleared: false, everOwned };
}

function pct(numerator: number, denominator: number): string {
  return denominator === 0 ? "n/a" : `${((100 * numerator) / denominator).toFixed(1)}%`;
}

function printModel(model: Model, stats: ModelStats): void {
  console.log(`=== ${model} ===`);
  console.log(`runs: ${stats.runs}  full-clear: ${pct(stats.cleared, stats.runs)} (${stats.cleared}/${stats.runs})`);
  for (let index = 1; index <= 8; index++) {
    const entry = stats.floors.get(index) ?? { reached: 0, firstWins: 0 };
    console.log(
      `floor ${index}: reached ${entry.reached}, first-attempt win ${pct(entry.firstWins, entry.reached)} (${entry.firstWins}/${entry.reached})`,
    );
  }
  console.log(
    `avg moves per battle: ${stats.battles === 0 ? "n/a" : (stats.totalMoves / stats.battles).toFixed(1)} ` +
      `(${stats.totalMoves} moves / ${stats.battles} battles)`,
  );
  console.log(
    `battles hitting the ${MOVE_LIMIT}-move limit: ${stats.limitHits} (${pct(stats.limitHits, stats.battles)} of battles)`,
  );
}

function printRelicSplit(stats: ModelStats): void {
  console.log("good model — full-clear rate by ever-owned relic");
  console.log("(ever-owned includes runs that owned the relic at any point;");
  console.log(" surviving longer earns more relics, so this is survival-biased)");
  console.log(
    "relic        ever runs  ever clear%   never runs  never clear%",
  );
  for (const id of RELIC_IDS) {
    let ever = 0;
    let everClears = 0;
    let never = 0;
    let neverClears = 0;
    for (const result of stats.results) {
      if (result.everOwned.has(id)) {
        ever += 1;
        if (result.cleared) everClears += 1;
      } else {
        never += 1;
        if (result.cleared) neverClears += 1;
      }
    }
    console.log(
      `${id.padEnd(12)} ${String(ever).padStart(9)}  ${pct(everClears, ever).padStart(11)}   ` +
        `${String(never).padStart(10)}  ${pct(neverClears, never).padStart(12)}`,
    );
  }
}

const MAX_WORKERS = 4;

interface SingleFloorTask {
  floor: number;
  sample: number;
  seed: number;
  model: Model;
}

interface SingleFloorResult {
  floor: number;
  kind: FloorKind;
  win: boolean;
  moves: number;
  limitHit: boolean;
}

/** Draw `count` relics at random, one at a time, respecting each max. */
function drawStartingRelics(count: number, rng: () => number): Relics {
  const relics: Partial<Record<RelicId, number>> = {};
  for (let i = 0; i < count; i++) {
    const eligible = RELIC_IDS.filter((id) => (relics[id] ?? 0) < RELICS[id].max);
    if (eligible.length === 0) break;
    const pick = eligible[Math.floor(rng() * eligible.length)] as RelicId;
    relics[pick] = (relics[pick] ?? 0) + 1;
  }
  return relics;
}

/** Play floor f once, with f-1 random starting relics. No retry. */
function playSingleFloor(task: SingleFloorTask, plan: PlanEntry[] | undefined): SingleFloorResult {
  const relics = drawStartingRelics(
    task.floor - 1,
    mulberry32((task.seed ^ 0x85ebca6b) >>> 0),
  );
  const floor = generateFloorFor(
    task.floor,
    task.seed,
    relics,
    plan,
    mulberry32((task.seed ^ 0x27d4eb2f) >>> 0),
  );
  let state: Run = {
    seed: task.seed,
    relics,
    battle: createBattle(floor, relics),
    offers: [],
  };
  const dispatch = (action: RunAction): void => {
    state = runReducer(state, action) as Run;
  };
  const outcome = playBattleCore(
    () => state,
    dispatch,
    task.model,
    mulberry32((task.seed ^ 0x9e3779b9) >>> 0),
  );
  return {
    floor: task.floor,
    kind: floor.kind,
    win: outcome.finished && state.battle.outcome === "win",
    moves: outcome.moves,
    limitHit: outcome.moves >= MOVE_LIMIT,
  };
}

/** 95% Wilson score interval for a proportion. */
function wilsonInterval(wins: number, n: number): [number, number] {
  if (n === 0) return [0, 0];
  const z = 1.96;
  const p = wins / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

function printSingleFloors(
  model: Model,
  samples: number,
  results: SingleFloorResult[],
  elapsedMs: number,
): void {
  const tally = (): { n: number; wins: number; moves: number; limitHits: number } => ({
    n: 0,
    wins: 0,
    moves: 0,
    limitHits: 0,
  });
  const byFloor = new Map<number, ReturnType<typeof tally>>();
  const byKind = new Map<FloorKind, ReturnType<typeof tally>>();
  for (const result of results) {
    for (const bucket of [byFloor.get(result.floor) ?? byFloor.set(result.floor, tally()).get(result.floor), byKind.get(result.kind) ?? byKind.set(result.kind, tally()).get(result.kind)]) {
      if (!bucket) continue;
      bucket.n += 1;
      if (result.win) bucket.wins += 1;
      bucket.moves += result.moves;
      if (result.limitHit) bucket.limitHits += 1;
    }
  }
  console.log(
    `single-floor mode: model=${model} samples/floor=${samples} workers<=${MAX_WORKERS} elapsed=${(elapsedMs / 1000).toFixed(1)}s`,
  );
  console.log("floor  n    wins  win rate [95% CI]      avg moves  limit hits");
  for (let floor = 1; floor <= FLOOR_COUNT; floor++) {
    const entry = byFloor.get(floor) ?? tally();
    const [lo, hi] = wilsonInterval(entry.wins, entry.n);
    console.log(
      `${String(floor).padEnd(6)} ${String(entry.n).padEnd(5)} ${String(entry.wins).padEnd(6)} ` +
        `${pct(entry.wins, entry.n).padEnd(8)} [${(100 * lo).toFixed(1)}%, ${(100 * hi).toFixed(1)}%]  ` +
        `${entry.n === 0 ? "n/a" : (entry.moves / entry.n).toFixed(1)}  ${entry.limitHits}`,
    );
  }
  console.log("\nby kind (across floors; boss floors are always siege):");
  for (const kind of ["siege", "wedge", "standoff", "melee"] as const) {
    const entry = byKind.get(kind) ?? tally();
    const [lo, hi] = wilsonInterval(entry.wins, entry.n);
    console.log(
      `${kind.padEnd(9)} n=${entry.n} wins=${entry.wins} ${pct(entry.wins, entry.n)} ` +
        `[${(100 * lo).toFixed(1)}%, ${(100 * hi).toFixed(1)}%]`,
    );
  }
  console.log("95% intervals are Wilson score intervals.");
}

async function runSingleFloors(
  samples: number,
  model: Model,
  plan: PlanEntry[] | undefined,
): Promise<void> {
  const started = performance.now();
  const tasks: SingleFloorTask[] = [];
  for (let floor = 1; floor <= FLOOR_COUNT; floor++) {
    for (let sample = 0; sample < samples; sample++) {
      tasks.push({
        floor,
        sample,
        model,
        seed: (900001 + floor * 100003 + sample * 7919) >>> 0,
      });
    }
  }
  const workerCount = Math.min(MAX_WORKERS, tasks.length);
  const chunks: SingleFloorTask[][] = Array.from({ length: workerCount }, () => []);
  tasks.forEach((task, index) => {
    const chunk = chunks[index % workerCount];
    if (chunk) chunk.push(task);
  });
  const results: SingleFloorResult[] = [];
  await Promise.all(
    chunks.map(
      (chunk) =>
        new Promise<void>((resolve, reject) => {
          if (chunk.length === 0) {
            resolve();
            return;
          }
          const worker = new Worker(new URL("./balance.ts", import.meta.url));
          worker.once("message", (message: { results: SingleFloorResult[] }) => {
            results.push(...message.results);
            void worker.terminate().finally(resolve);
          });
          worker.once("error", reject);
          worker.postMessage({ tasks: chunk, plan });
        }),
    ),
  );
  printSingleFloors(model, samples, results, performance.now() - started);
}

async function main(): Promise<void> {
  let floorsMode = false;
  let planRaw: string | undefined;
  const positionals: string[] = [];
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i] as string;
    if (arg === "--floors") {
      floorsMode = true;
    } else if (arg === "--plan") {
      planRaw = process.argv[++i];
      if (planRaw === undefined) {
        console.error("--plan needs a JSON argument");
        process.exit(1);
      }
    } else if (arg.startsWith("--plan=")) {
      planRaw = arg.slice("--plan=".length);
    } else {
      positionals.push(arg);
    }
  }
  const plan = planRaw === undefined ? undefined : parsePlan(planRaw);
  if (floorsMode) {
    const parsed = Number.parseInt(positionals[0] ?? "80", 10);
    const samples = Number.isInteger(parsed) && parsed >= 1 ? parsed : 80;
    const modelArg = positionals[1] ?? "good";
    if (modelArg !== "average" && modelArg !== "good") {
      console.error(`unknown model: ${modelArg} (expected "average" or "good")`);
      process.exit(1);
    }
    await runSingleFloors(samples, modelArg as Model, plan);
    return;
  }
  const parsed = Number.parseInt(positionals[0] ?? "300", 10);
  const runs = Number.isInteger(parsed) && parsed >= 1 ? parsed : 300;
  const onlyModel = positionals[1];
  if (onlyModel !== undefined && onlyModel !== "average" && onlyModel !== "good") {
    console.error(`unknown model: ${onlyModel} (expected "average" or "good")`);
    process.exit(1);
  }
  const models: Model[] = onlyModel ? [onlyModel] : ["average", "good"];
  const allStats = new Map<Model, ModelStats>();
  for (const model of models) {
    const stats = newModelStats();
    for (let i = 0; i < runs; i++) {
      // Same seed sequence for both models, so the comparison is paired.
      const seed = 1000 + i * 7919;
      const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
      const result = playRun(model, seed, rng, stats, plan);
      stats.results.push(result);
      stats.runs += 1;
    }
    allStats.set(model, stats);
  }

  console.log(`runs per model: ${runs}`);
  for (const model of models) {
    printModel(model, allStats.get(model) as ModelStats);
    console.log();
  }
  const goodStats = allStats.get("good");
  if (goodStats) printRelicSplit(goodStats);
}

if (!isMainThread && parentPort) {
  parentPort.on(
    "message",
    (job: { tasks: SingleFloorTask[]; plan: PlanEntry[] | undefined }) => {
      parentPort?.postMessage({
        results: job.tasks.map((task) => playSingleFloor(task, job.plan)),
      });
    },
  );
} else {
  void main();
}
