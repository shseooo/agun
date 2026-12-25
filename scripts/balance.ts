/**
 * Headless balance simulator.
 *
 * Usage: node scripts/balance.ts [runs=300] [average|good]
 *
 * Plays full runs through runReducer from src/game/run.ts:
 *   start -> (move / advance)* -> choose / retry -> ...
 * Player models:
 *   average: chooseMove normal on 70% of turns, hard on 30%
 *   good:    chooseMove hard on every turn
 * The enemy uses floor.difficulty. Relic choices are random from the offers.
 *
 * Per-floor win rates are FIRST-ATTEMPT rates: a floor only counts as
 * reached once per run, and a win on a banner retry does not count as a
 * first-attempt win (the retry still progresses the run, as a real
 * player would use it). Average moves / 150-move-limit hits cover every
 * battle attempt, including retries.
 */
import { chooseMove } from "../src/game/ai.ts";
import { mulberry32 } from "../src/game/floors.ts";
import { reachOf, runReducer } from "../src/game/run.ts";
import type { Run, RunAction } from "../src/game/run-types.ts";
import type { Difficulty, RelicId } from "../src/game/types.ts";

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

/**
 * Play one battle attempt. Returns true if the battle reached phase
 * "over" (outcome win or lose), false if it got stuck (in which case
 * the caller ends the run). The reducer itself ends a battle once
 * moveCount reaches 150; a battle counts as hitting the limit when its
 * moveCount delta reaches 150.
 */
function playBattle(
  getState: () => Run,
  dispatch: (action: RunAction) => void,
  model: Model,
  stats: ModelStats,
  rng: () => number,
): boolean {
  const startMoveCount = getState().battle.moveCount;

  for (let guard = 0; guard < 10_000; guard++) {
    const battle = getState().battle;
    if (battle.phase === "over") break;
    if (battle.phase === "idle") {
      if (battle.moveCount - startMoveCount >= MOVE_LIMIT) break;
      const difficulty =
        battle.turn === "player"
          ? playerDifficulty(model, rng)
          : battle.floor.difficulty;
      const move = chooseMove(
        battle.board,
        battle.turn,
        difficulty,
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
  const moves = finalState.battle.moveCount - startMoveCount;
  stats.battles += 1;
  stats.totalMoves += moves;
  if (moves >= MOVE_LIMIT) stats.limitHits += 1;
  return finalState.battle.phase === "over";
}

function playRun(model: Model, seed: number, rng: () => number, stats: ModelStats): RunResult {
  let state: Run | null = runReducer(null, { type: "start", seed });
  if (!state) throw new Error(`runReducer returned no run for seed ${seed}`);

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

function main(): void {
  const parsed = Number.parseInt(process.argv[2] ?? "300", 10);
  const runs = Number.isInteger(parsed) && parsed >= 1 ? parsed : 300;
  const onlyModel = process.argv[3];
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
      const result = playRun(model, seed, rng, stats);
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

main();
