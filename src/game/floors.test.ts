import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DIRECTIONS, parseKey } from "./hex.ts";
import {
  FLOOR_COUNT,
  FLOOR_PLAN,
  generateFloor,
  KIND_ADJUST,
  mulberry32,
} from "./floors.ts";
import { RELICS, offerRelics } from "./relics.ts";
import type { Board, Floor, FloorKind, RelicId, Relics } from "./types.ts";

function counts(board: Board): { player: number; enemy: number; empty: number } {
  let player = 0;
  let enemy = 0;
  let empty = 0;
  for (const value of Object.values(board)) {
    if (value === "player") player++;
    else if (value === "enemy") enemy++;
    else empty++;
  }
  return { player, enemy, empty };
}

function isConnected(board: Board): boolean {
  const keys = Object.keys(board);
  if (keys.length === 0) return false;
  const present = new Set(keys);
  const seen = new Set<string>([keys[0]]);
  const stack = [keys[0]];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    const [q, r] = parseKey(current);
    for (const [dq, dr] of DIRECTIONS) {
      const neighbour = `${q + dq},${r + dr}`;
      if (present.has(neighbour) && !seen.has(neighbour)) {
        seen.add(neighbour);
        stack.push(neighbour);
      }
    }
  }
  return seen.size === keys.length;
}

function expectedCounts(
  floor: Floor,
  relics: Relics,
): { player: number; enemy: number } {
  const plan = FLOOR_PLAN[floor.index - 1];
  const player = plan.allies + (relics.reinforce ?? 0);
  const baseEnemies = plan.enemies + (floor.boss ? 0 : KIND_ADJUST[floor.kind]);
  const rawEnemy = Math.max(2, baseEnemies - 2 * (relics.sabotage ?? 0));
  const enemy = Math.min(rawEnemy, Math.max(0, Math.floor(Object.keys(floor.board).length * 0.6) - player));
  return { player, enemy };
}

describe("mulberry32", () => {
  it("is deterministic and stays in [0, 1)", () => {
    const first = mulberry32(42);
    const second = mulberry32(42);
    const a = Array.from({ length: 10 }, () => first());
    const b = Array.from({ length: 10 }, () => second());
    assert.deepEqual(a, b);
    assert.ok(a.every((value) => value >= 0 && value < 1));
  });

  it("differs between seeds", () => {
    const values = new Set(Array.from({ length: 20 }, (_, seed) => mulberry32(seed)()));
    assert.ok(values.size > 1);
  });
});

describe("FLOOR_PLAN", () => {
  it("has a plan for every floor and bosses that outnumber the player", () => {
    assert.equal(FLOOR_PLAN.length, FLOOR_COUNT);
    for (const boss of [FLOOR_PLAN[3], FLOOR_PLAN[7]]) {
      assert.ok(boss.enemies >= 2 * boss.allies);
    }
  });

  it("skill never decreases from floor to floor and stays within 0..1", () => {
    for (const plan of FLOOR_PLAN) {
      assert.ok(plan.skill >= 0 && plan.skill <= 1, `skill ${plan.skill} out of range`);
    }
    for (let i = 1; i < FLOOR_PLAN.length; i++) {
      assert.ok(
        FLOOR_PLAN[i]?.skill >= (FLOOR_PLAN[i - 1]?.skill ?? 0),
        `skill decreases at floor ${i + 1}`,
      );
    }
    for (let index = 1; index <= FLOOR_COUNT; index++) {
      assert.equal(generateFloor(index, 42, {}).skill, FLOOR_PLAN[index - 1]?.skill);
    }
  });
});

describe("generateFloor", () => {
  it("is connected, >= 26 cells, exact counts and has an empty cell (floors 1..8, seeds 1..200)", () => {
    for (let index = 1; index <= FLOOR_COUNT; index++) {
      for (let seed = 1; seed <= 200; seed++) {
        const floor = generateFloor(index, seed, {});
        assert.equal(floor.index, index);
        assert.equal(floor.skill, FLOOR_PLAN[index - 1].skill);
        assert.ok(
          Object.keys(floor.board).length >= 26,
          `floor ${index} seed ${seed}: too few cells`,
        );
        assert.ok(isConnected(floor.board), `floor ${index} seed ${seed}: disconnected`);
        const actual = counts(floor.board);
        const expected = expectedCounts(floor, {});
        assert.equal(actual.player, expected.player, `floor ${index} seed ${seed}: allies`);
        assert.equal(actual.enemy, expected.enemy, `floor ${index} seed ${seed}: enemies`);
        assert.ok(actual.empty >= 1, `floor ${index} seed ${seed}: no empty cell`);
      }
    }
  });

  it("respects exact counts with relics (fewer enemies only from the 60% cap)", () => {
    const relics: Relics = { reinforce: 2, sabotage: 1 };
    for (let index = 1; index <= FLOOR_COUNT; index++) {
      for (let seed = 1; seed <= 20; seed++) {
        const floor = generateFloor(index, seed, relics);
        const actual = counts(floor.board);
        const expected = expectedCounts(floor, relics);
        assert.equal(actual.player, expected.player, `floor ${index} seed ${seed}: allies`);
        assert.equal(actual.enemy, expected.enemy, `floor ${index} seed ${seed}: enemies`);
        assert.ok(isConnected(floor.board));
        assert.ok(actual.empty >= 1);
      }
    }
  });

  it("is deterministic for the same arguments", () => {
    assert.deepEqual(
      generateFloor(3, 42, { reinforce: 1 }),
      generateFloor(3, 42, { reinforce: 1 }),
    );
    assert.deepEqual(generateFloor(8, 7, {}), generateFloor(8, 7, {}));
  });

  it("differs between seeds", () => {
    const boards = new Set(
      Array.from({ length: 20 }, (_, i) => JSON.stringify(generateFloor(5, i + 1, {}).board)),
    );
    assert.ok(boards.size > 1);
  });

  it("produces all four kinds on non-boss floors", () => {
    const kinds = new Set<FloorKind>();
    for (const index of [1, 2, 3, 5, 6, 7]) {
      for (let seed = 1; seed <= 200; seed++) {
        const floor = generateFloor(index, seed, {});
        assert.equal(floor.boss, false);
        kinds.add(floor.kind);
      }
    }
    assert.deepEqual([...kinds].sort(), ["melee", "siege", "standoff", "wedge"]);
  });

  it("boss floors 4 and 8 are 55-cell siege floors named 포위전", () => {
    for (const index of [4, 8]) {
      for (let seed = 1; seed <= 200; seed++) {
        const floor = generateFloor(index, seed, {});
        assert.equal(floor.boss, true);
        assert.equal(floor.kind, "siege");
        assert.equal(floor.name, "포위전");
        assert.equal(Object.keys(floor.board).length, 55);
      }
    }
  });

  it("relics change unit counts", () => {
    const floor = generateFloor(1, 42, {});
    const enemies = FLOOR_PLAN[0].enemies + KIND_ADJUST[floor.kind];
    const base = counts(floor.board);
    assert.equal(base.player, 3);
    assert.equal(base.enemy, enemies);
    const reinforced = counts(generateFloor(1, 42, { reinforce: 3 }).board);
    assert.equal(reinforced.player, 6);
    assert.ok(reinforced.enemy <= enemies);
    const sabotaged = counts(generateFloor(1, 42, { sabotage: 3 }).board);
    assert.equal(sabotaged.player, 3);
    assert.equal(sabotaged.enemy, 2);
    const sabotagedOnce = counts(generateFloor(1, 42, { sabotage: 1 }).board);
    assert.equal(sabotagedOnce.enemy, Math.max(2, enemies - 2));
  });
});

describe("RELICS / offerRelics", () => {
  it("has the specified texts and maxima", () => {
    assert.deepEqual(RELICS, {
      reinforce: { name: "증원군", description: "매 층 아군 1명을 더 데리고 시작", max: 3 },
      sabotage: { name: "보급 차단", description: "매 층 적 2명을 줄이고 시작", max: 3 },
      boots: { name: "도약 군화", description: "점프 거리가 3칸으로 늘어남", max: 1 },
      afterimage: { name: "분신술", description: "매 층 첫 점프 2번은 원래 자리에도 병사가 남음", max: 2 },
      shield: { name: "방패병", description: "매 층 처음 뒤집힐 아군 2명을 지켜냄", max: 3 },
      momentum: { name: "기세", description: "한 번에 4명 이상 뒤집으면 한 번 더 행동", max: 1 },
      ambush: { name: "기습", description: "매 층 적의 첫 차례를 건너뜀", max: 2 },
      banner: { name: "불굴의 깃발", description: "패배한 층을 다시 도전 (1회 소모)", max: 2 },
    });
  });

  it("returns up to 3 distinct relics", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const offers = offerRelics({}, mulberry32(seed));
      assert.equal(offers.length, 3);
      assert.equal(new Set(offers).size, offers.length);
    }
  });

  it("respects maxima", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const offers = offerRelics({ reinforce: 3, boots: 1, momentum: 1 }, mulberry32(seed));
      assert.ok(!offers.includes("reinforce"));
      assert.ok(!offers.includes("boots"));
      assert.ok(!offers.includes("momentum"));
      for (const id of offers as RelicId[]) assert.ok(id in RELICS);
    }
  });

  it("returns fewer when few remain", () => {
    const almostFull: Relics = {
      reinforce: 3,
      sabotage: 3,
      boots: 1,
      afterimage: 2,
      shield: 3,
      momentum: 1,
      banner: 2,
      ambush: 1,
    };
    assert.deepEqual(offerRelics(almostFull, mulberry32(1)), ["ambush"]);
    const allMax: Relics = { ...almostFull, ambush: 2 };
    assert.deepEqual(offerRelics(allMax, mulberry32(1)), []);
  });

  it("is deterministic for the same rng seed", () => {
    assert.deepEqual(offerRelics({}, mulberry32(9)), offerRelics({}, mulberry32(9)));
  });
});
