import { DIRECTIONS, distance, parseKey, toKey } from "./hex.ts";
import type { Board, CellKey, Floor, FloorKind, Relics } from "./types.ts";

/** Standard mulberry32 seeded generator. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const FLOOR_COUNT = 8;

export const FLOOR_PLAN: readonly { enemies: number; allies: number; skill: number }[] = [
  { enemies: 4, allies: 3, skill: 0.1 },
  { enemies: 5, allies: 3, skill: 0.25 },
  { enemies: 6, allies: 3, skill: 0.4 },
  { enemies: 14, allies: 4, skill: 0.6 },
  { enemies: 7, allies: 3, skill: 0.6 },
  { enemies: 8, allies: 4, skill: 0.8 },
  { enemies: 9, allies: 4, skill: 0.9 },
  { enemies: 24, allies: 4, skill: 1 },
];

const MIN_CELLS = 26;
const MAX_OCCUPANCY = 0.6;
/** Enemy-count adjustment per kind, added on non-boss floors before sabotage. */
export const KIND_ADJUST: Readonly<Record<FloorKind, number>> = {
  siege: 1,
  wedge: -1,
  standoff: -1,
  melee: 1,
};

const FLOOR_NAMES: Record<FloorKind, string> = {
  siege: "포위망",
  wedge: "쐐기 협곡",
  standoff: "대치",
  melee: "난전",
};

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Shuffle first, then stable-sort by key, so ties between equal keys
 * end up in a random (but deterministic for a given rng) order.
 */
function orderedBy<T>(
  items: readonly T[],
  rng: () => number,
  key: (item: T) => number,
  descending = false,
): T[] {
  const shuffled = shuffle(items, rng);
  shuffled.sort((a, b) => (descending ? key(b) - key(a) : key(a) - key(b)));
  return shuffled;
}

/** "Hexagon n": every q,r with max(|q|,|r|,|q+r|) <= n. */
function hexagon(n: number): CellKey[] {
  const cells: CellKey[] = [];
  for (let q = -n; q <= n; q++) {
    const rMin = Math.max(-n, -q - n);
    const rMax = Math.min(n, -q + n);
    for (let r = rMin; r <= rMax; r++) {
      cells.push(toKey(q, r));
    }
  }
  return cells;
}

const HEXAGON_4_CORNERS: ReadonlySet<string> = new Set([
  "4,0",
  "4,-4",
  "0,-4",
  "-4,0",
  "-4,4",
  "0,4",
]);

/** Hexagon 4 without its 6 corner cells (55 cells). */
function hexagon4Cut(): CellKey[] {
  return hexagon(4).filter((key) => !HEXAGON_4_CORNERS.has(key));
}

/** Triangle pointing down: rows r = 0..n-1 with q from 0 to n-1-r. */
function wedge(n: number): CellKey[] {
  const cells: CellKey[] = [];
  for (let r = 0; r < n; r++) {
    for (let q = 0; q <= n - 1 - r; q++) {
      cells.push(toKey(q, r));
    }
  }
  return cells;
}

/** Parallelogram: q 0..6, r 0..6. */
function parallelogram(): CellKey[] {
  const cells: CellKey[] = [];
  for (let r = 0; r <= 6; r++) {
    for (let q = 0; q <= 6; q++) {
      cells.push(toKey(q, r));
    }
  }
  return cells;
}

function shapeFor(kind: FloorKind, rng: () => number): CellKey[] {
  switch (kind) {
    case "siege":
      return rng() < 0.5 ? hexagon(3) : hexagon4Cut();
    case "wedge":
      return wedge(7 + Math.floor(rng() * 3));
    case "standoff": {
      const pick = Math.floor(rng() * 3);
      if (pick === 0) return hexagon(3);
      if (pick === 1) return hexagon4Cut();
      return parallelogram();
    }
    case "melee":
      return hexagon4Cut();
  }
}

function neighbours(key: CellKey): CellKey[] {
  const [q, r] = parseKey(key);
  return DIRECTIONS.map(([dq, dr]) => toKey(q + dq, r + dr));
}

/** Largest group of cells connected by adjacency (first found wins ties). */
function largestComponent(cells: readonly CellKey[]): CellKey[] {
  const present = new Set(cells);
  const seen = new Set<CellKey>();
  let largest: CellKey[] = [];
  for (const start of cells) {
    if (seen.has(start)) continue;
    const component: CellKey[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length > 0) {
      const current = stack.pop() as CellKey;
      component.push(current);
      for (const neighbour of neighbours(current)) {
        if (present.has(neighbour) && !seen.has(neighbour)) {
          seen.add(neighbour);
          stack.push(neighbour);
        }
      }
    }
    if (component.length > largest.length) largest = component;
  }
  return largest;
}

/**
 * Remove a random 8% to 20% of the cells as holes, keeping the largest
 * connected group. If fewer than 26 cells remain, redo with the next
 * rng values. Falls back to the best attempt (or the untouched shape)
 * after many attempts so a floor always has at least 26 cells.
 */
function applyHoles(cells: readonly CellKey[], rng: () => number): CellKey[] {
  let best: CellKey[] = [];
  for (let attempt = 0; attempt < 100; attempt++) {
    const fraction = 0.08 + rng() * 0.12;
    const removeCount = Math.round(fraction * cells.length);
    const holeSet = new Set(shuffle(cells, rng).slice(0, removeCount));
    const remaining = cells.filter((key) => !holeSet.has(key));
    const largest = largestComponent(remaining);
    if (largest.length > best.length) best = largest;
    if (largest.length >= MIN_CELLS) return largest;
  }
  return best.length >= MIN_CELLS ? best : [...cells];
}

function placeUnits(
  cells: readonly CellKey[],
  rng: () => number,
  kind: FloorKind,
  allyCount: number,
  enemyCount: number,
): Board {
  let allyKeys: CellKey[] = [];
  let enemyKeys: CellKey[] = [];
  if (kind === "melee") {
    const anchor = cells[Math.floor(rng() * cells.length)];
    allyKeys = orderedBy(cells, rng, (key) => distance(key, anchor)).slice(0, allyCount);
    const allySet = new Set(allyKeys);
    const remaining = cells.filter((key) => !allySet.has(key));
    const farEnough = (minDistance: number): CellKey[] =>
      remaining.filter((key) => allyKeys.every((ally) => distance(key, ally) >= minDistance));
    const chosen = new Set<CellKey>();
    const take = (pool: CellKey[]): void => {
      for (const key of shuffle(pool, rng)) {
        if (enemyKeys.length >= enemyCount) return;
        if (!chosen.has(key)) {
          chosen.add(key);
          enemyKeys.push(key);
        }
      }
    };
    take(farEnough(3));
    if (enemyKeys.length < enemyCount) take(farEnough(2));
    if (enemyKeys.length < enemyCount) take(remaining);
  } else if (kind === "siege") {
    const origin = toKey(0, 0);
    allyKeys = orderedBy(cells, rng, (key) => distance(key, origin)).slice(0, allyCount);
    const allySet = new Set(allyKeys);
    const remaining = cells.filter((key) => !allySet.has(key));
    enemyKeys = orderedBy(remaining, rng, (key) => distance(key, origin), true).slice(
      0,
      enemyCount,
    );
  } else {
    // wedge / standoff: allies on the largest r, enemies on the smallest r.
    allyKeys = orderedBy(cells, rng, (key) => parseKey(key)[1], true).slice(0, allyCount);
    const allySet = new Set(allyKeys);
    const remaining = cells.filter((key) => !allySet.has(key));
    enemyKeys = orderedBy(remaining, rng, (key) => parseKey(key)[1]).slice(0, enemyCount);
  }
  const board: Record<CellKey, "player" | "enemy" | null> = {};
  for (const key of cells) board[key] = null;
  for (const key of allyKeys) board[key] = "player";
  for (const key of enemyKeys) board[key] = "enemy";
  return board as Board;
}

export function generateFloor(index: number, seed: number, relics: Relics): Floor {
  if (!Number.isInteger(index) || index < 1 || index > FLOOR_COUNT) {
    throw new RangeError(`Floor index out of range: ${index}`);
  }
  const plan = FLOOR_PLAN[index - 1];
  const rng = mulberry32(seed + index * 7919);
  const boss = index === 4 || index === 8;
  const kind: FloorKind = boss
    ? "siege"
    : (["siege", "wedge", "standoff", "melee"] as const)[Math.floor(rng() * 4)];
  const cells = boss ? hexagon4Cut() : applyHoles(shapeFor(kind, rng), rng);
  const allyCount = plan.allies + (relics.reinforce ?? 0);
  const baseEnemies = plan.enemies + (boss ? 0 : KIND_ADJUST[kind]);
  const rawEnemyCount = Math.max(2, baseEnemies - 2 * (relics.sabotage ?? 0));
  const maxEnemies = Math.max(0, Math.floor(cells.length * MAX_OCCUPANCY) - allyCount);
  return {
    index,
    kind,
    name: boss ? "포위전" : FLOOR_NAMES[kind],
    boss,
    skill: plan.skill,
    board: placeUnits(cells, rng, kind, allyCount, Math.min(rawEnemyCount, maxEnemies)),
  };
}
