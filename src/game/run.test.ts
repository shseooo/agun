import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseMoveWithSkill } from "./ai.ts";
import { countUnits, legalMoves } from "./engine.ts";
import { FLOOR_COUNT, generateFloor, mulberry32 } from "./floors.ts";
import { RELICS, offerRelics } from "./relics.ts";
import { createBattle, createRun, phaseDelay, reachOf, runReducer } from "./run.ts";
import type { Battle, Run, RunAction } from "./run-types.ts";
import type { Board, Floor, Move, RelicId, Relics } from "./types.ts";

function dispatch(state: Run, action: RunAction): Run {
  const next = runReducer(state, action);
  if (next === null) throw new Error(`reducer returned null for ${action.type}`);
  return next;
}

function runWith(
  board: Board,
  relics: Relics = {},
  overrides: Partial<Battle> = {},
  floorIndex = 1,
): Run {
  const floor: Floor = {
    index: floorIndex,
    kind: "siege",
    name: "test",
    boss: false,
    skill: 0.5,
    board,
  };
  const battle: Battle = {
    floor,
    board,
    turn: "player",
    phase: "idle",
    selected: null,
    lastMove: null,
    moveCount: 0,
    burst: [],
    blocked: [],
    pending: null,
    outcome: null,
    shields: 2 * (relics.shield ?? 0),
    afterimages: 2 * (relics.afterimage ?? 0),
    enemySkips: relics.ambush ?? 0,
    notice: null,
    ...overrides,
  };
  return { seed: 1, relics, battle, offers: [] };
}

const cloneBoard: Board = {
  "0,0": "player",
  "1,0": null,
  "0,1": null,
  "2,0": "enemy",
  "3,0": null,
};

const captureBoard: Board = {
  "0,0": "player",
  "1,0": null,
  "0,1": null,
  "2,0": "enemy",
  "2,1": null,
  "3,0": "enemy",
};

const wipeBoard: Board = {
  "0,0": "player",
  "1,0": null,
  "0,1": null,
  "2,0": "enemy",
  "2,1": null,
};

const momentumBoard: Board = {
  "0,0": "player",
  "1,0": null,
  "0,1": null,
  "2,0": "enemy",
  "2,-1": "enemy",
  "1,-1": "enemy",
  "1,1": "enemy",
  "4,0": "enemy",
};

describe("reachOf / createBattle / createRun", () => {
  it("reachOf gives the player 3 with boots, 2 otherwise; enemy always 2", () => {
    assert.deepEqual(reachOf({}), { player: 2, enemy: 2 });
    assert.deepEqual(reachOf({ boots: 1 }), { player: 3, enemy: 2 });
  });

  it("createBattle sets charges from relics and idle defaults", () => {
    const battle = createBattle(generateFloor(1, 1, {}), {
      shield: 2,
      afterimage: 1,
      ambush: 2,
    });
    assert.equal(battle.shields, 4);
    assert.equal(battle.afterimages, 2);
    assert.equal(battle.enemySkips, 2);
    assert.equal(battle.turn, "player");
    assert.equal(battle.phase, "idle");
    assert.equal(battle.moveCount, 0);
    assert.equal(battle.selected, null);
    assert.equal(battle.lastMove, null);
    assert.equal(battle.pending, null);
    assert.equal(battle.outcome, null);
    assert.equal(battle.notice, null);
    assert.deepEqual(battle.burst, []);
    assert.deepEqual(battle.blocked, []);
  });

  it("createRun starts on floor 1 with no relics or offers", () => {
    const run = createRun(7);
    assert.equal(run.seed, 7);
    assert.deepEqual(run.relics, {});
    assert.deepEqual(run.offers, []);
    assert.equal(run.battle.floor.index, 1);
    assert.equal(run.battle.phase, "idle");
  });
});

describe("start and ignored actions", () => {
  it("only start works from null", () => {
    assert.equal(runReducer(null, { type: "tap", key: "0,0" }), null);
    assert.equal(runReducer(null, { type: "advance" }), null);
    assert.equal(runReducer(null, { type: "choose", relic: "boots" }), null);
    assert.equal(runReducer(null, { type: "retry" }), null);
    assert.equal(runReducer(null, { type: "move", move: { from: "0,0", to: "1,0", kind: "clone" } }), null);
    const run = runReducer(null, { type: "start", seed: 3 });
    assert.notEqual(run, null);
    assert.equal(run?.seed, 3);
  });

  it("start while moving replaces the run", () => {
    let state = createRun(1);
    const move = legalMoves(state.battle.board, "player")[0];
    assert.ok(move);
    state = dispatch(state, { type: "move", move });
    assert.equal(state.battle.phase, "moving");
    state = dispatch(state, { type: "start", seed: 99 });
    assert.equal(state.seed, 99);
    assert.equal(state.battle.phase, "idle");
    assert.equal(state.battle.floor.index, 1);
    assert.equal(state.battle.moveCount, 0);
  });
});

describe("tap selection", () => {
  it("selects, clears on re-tap, switches, and clears on other cells", () => {
    let state = runWith(cloneBoard);
    state = dispatch(state, { type: "tap", key: "0,0" });
    assert.equal(state.battle.selected, "0,0");
    state = dispatch(state, { type: "tap", key: "0,0" });
    assert.equal(state.battle.selected, null);

    state = dispatch(state, { type: "tap", key: "0,0" });
    state = dispatch(state, { type: "tap", key: "2,0" }); // enemy cell
    assert.equal(state.battle.selected, null);

    state = dispatch(state, { type: "tap", key: "0,0" });
    state = dispatch(state, { type: "tap", key: "9,9" }); // off board
    assert.equal(state.battle.selected, null);
  });

  it("tap on an empty or enemy cell with no selection returns the same state", () => {
    const state = runWith(cloneBoard);
    assert.strictEqual(runReducer(state, { type: "tap", key: "1,0" }), state);
    assert.strictEqual(runReducer(state, { type: "tap", key: "2,0" }), state);
  });

  it("tap on a legal destination performs the move", () => {
    let state = runWith(cloneBoard);
    state = dispatch(state, { type: "tap", key: "0,0" });
    state = dispatch(state, { type: "tap", key: "0,1" });
    assert.equal(state.battle.phase, "moving");
    assert.equal(state.battle.moveCount, 1);
    assert.equal(state.battle.selected, null);
    assert.equal(state.battle.board["0,1"], "player");
    assert.notEqual(state.battle.pending, null);
  });

  it("tap is ignored on the enemy turn and while moving", () => {
    const enemyTurn = runWith(cloneBoard, {}, { turn: "enemy" });
    assert.strictEqual(runReducer(enemyTurn, { type: "tap", key: "2,0" }), enemyTurn);
    const moving = dispatch(runWith(cloneBoard), {
      type: "move",
      move: { from: "0,0", to: "0,1", kind: "clone" },
    });
    assert.strictEqual(runReducer(moving, { type: "tap", key: "0,0" }), moving);
  });
});

describe("move action and cycles", () => {
  it("ignores illegal moves (wrong side, occupied, wrong kind, out of reach)", () => {
    const state = runWith(cloneBoard);
    assert.strictEqual(
      runReducer(state, { type: "move", move: { from: "2,0", to: "3,0", kind: "clone" } }),
      state,
    );
    assert.strictEqual(
      runReducer(state, { type: "move", move: { from: "0,0", to: "2,0", kind: "jump" } }),
      state,
    );
    assert.strictEqual(
      runReducer(state, { type: "move", move: { from: "0,0", to: "0,1", kind: "jump" } }),
      state,
    );
    assert.strictEqual(
      runReducer(state, { type: "move", move: { from: "0,0", to: "3,0", kind: "jump" } }),
      state,
    );
    const booted = runWith(cloneBoard, { boots: 1 });
    const moved = dispatch(booted, { type: "move", move: { from: "0,0", to: "3,0", kind: "jump" } });
    assert.equal(moved.battle.phase, "moving");
  });

  it("clone cycle goes moving -> idle with the turn passed", () => {
    let state = dispatch(runWith(cloneBoard), {
      type: "move",
      move: { from: "0,0", to: "0,1", kind: "clone" },
    });
    assert.equal(state.battle.phase, "moving");
    assert.equal(state.battle.board["0,0"], "player");
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "idle");
    assert.equal(state.battle.turn, "enemy");
    assert.equal(state.battle.pending, null);
    state = dispatch(state, { type: "move", move: { from: "2,0", to: "3,0", kind: "clone" } });
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "idle");
    assert.equal(state.battle.turn, "player");
  });

  it("capture cycle goes moving -> capturing -> idle and flips the neighbour", () => {
    let state = dispatch(runWith(captureBoard), {
      type: "move",
      move: { from: "0,0", to: "1,0", kind: "clone" },
    });
    assert.equal(state.battle.phase, "moving");
    assert.equal(state.battle.board["2,0"], "enemy"); // not converted yet
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "capturing");
    assert.deepEqual(state.battle.burst, ["2,0"]);
    assert.equal(state.battle.board["2,0"], "player");
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "idle");
    assert.equal(state.battle.turn, "enemy");
    assert.deepEqual(state.battle.burst, []);
  });

  it("wiping out the enemy goes moving -> capturing -> filling -> over with offers", () => {
    let state = dispatch(runWith(wipeBoard), {
      type: "move",
      move: { from: "0,0", to: "1,0", kind: "clone" },
    });
    assert.equal(state.battle.phase, "moving");
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "capturing");
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "filling");
    assert.equal(state.battle.outcome, "win");
    assert.ok(state.battle.burst.length > 0);
    assert.ok(Object.values(state.battle.board).every((value) => value === "player"));
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "over");
    assert.equal(state.battle.outcome, "win");
    assert.ok(state.offers.length >= 1 && state.offers.length <= 3);
    assert.equal(new Set(state.offers).size, state.offers.length);
  });

  it("advance is ignored in idle and over", () => {
    const idle = runWith(cloneBoard);
    assert.strictEqual(runReducer(idle, { type: "advance" }), idle);
    const over = runWith(cloneBoard, {}, { phase: "over", outcome: "lose" });
    assert.strictEqual(runReducer(over, { type: "advance" }), over);
  });
});

describe("relics", () => {
  it("afterimage keeps the origin on jumps and runs out", () => {
    const board: Board = {
      "0,0": "player",
      "0,1": null,
      "2,0": null,
      "4,0": "enemy",
      "3,0": null,
    };
    const cloned = dispatch(runWith(board, { afterimage: 1 }), {
      type: "move",
      move: { from: "0,0", to: "0,1", kind: "clone" },
    });
    assert.equal(cloned.battle.afterimages, 2); // clones do not consume
    assert.equal(cloned.battle.notice, null);

    const jumped = dispatch(runWith(board, { afterimage: 1 }), {
      type: "move",
      move: { from: "0,0", to: "2,0", kind: "jump" },
    });
    assert.equal(jumped.battle.board["0,0"], "player");
    assert.equal(jumped.battle.board["2,0"], "player");
    assert.equal(jumped.battle.afterimages, 1);
    assert.equal(jumped.battle.notice, "분신술!");

    const plain = dispatch(runWith(board, {}, { afterimages: 0 }), {
      type: "move",
      move: { from: "0,0", to: "2,0", kind: "jump" },
    });
    assert.equal(plain.battle.board["0,0"], null);
  });

  it("shields block enemy captures and run out", () => {
    const board: Board = {
      "0,0": "enemy",
      "1,0": null,
      "2,0": "player",
      "1,1": "player",
      "3,0": null,
    };
    let state = dispatch(runWith(board, { shield: 1 }, { turn: "enemy", shields: 2 }), {
      type: "move",
      move: { from: "0,0", to: "1,0", kind: "clone" },
    });
    assert.equal(state.battle.shields, 0);
    assert.equal(state.battle.notice, "방패병이 막아냈다!");
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "capturing");
    assert.deepEqual(state.battle.blocked, ["2,0", "1,1"]);
    assert.deepEqual(state.battle.burst, []);
    assert.equal(state.battle.board["2,0"], "player");
    assert.equal(state.battle.board["1,1"], "player");

    const one = dispatch(runWith(board, { shield: 1 }, { turn: "enemy", shields: 1 }), {
      type: "move",
      move: { from: "0,0", to: "1,0", kind: "clone" },
    });
    assert.deepEqual(one.battle.pending?.blocked, ["2,0"]);
    assert.deepEqual(one.battle.pending?.captured, ["1,1"]);
    assert.equal(one.battle.shields, 0);
  });

  it("momentum grants another turn on a 4+ capture", () => {
    let state = dispatch(runWith(momentumBoard, { momentum: 1 }), {
      type: "move",
      move: { from: "0,0", to: "1,0", kind: "clone" },
    });
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "capturing");
    assert.equal(state.battle.burst.length, 4);
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "idle");
    assert.equal(state.battle.turn, "player");
    assert.equal(state.battle.notice, "기세! 한 번 더");

    const plain = dispatch(
      dispatch(runWith(momentumBoard), {
        type: "move",
        move: { from: "0,0", to: "1,0", kind: "clone" },
      }),
      { type: "advance" },
    );
    const settled = dispatch(plain, { type: "advance" });
    assert.equal(settled.battle.turn, "enemy");
  });

  it("ambush skips the enemy's first turn", () => {
    let state = dispatch(runWith(cloneBoard, { ambush: 1 }), {
      type: "move",
      move: { from: "0,0", to: "0,1", kind: "clone" },
    });
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "idle");
    assert.equal(state.battle.turn, "player");
    assert.equal(state.battle.enemySkips, 0);
    assert.equal(state.battle.notice, "기습! 적이 멈칫했다");
    state = dispatch(state, { type: "move", move: { from: "0,1", to: "1,0", kind: "clone" } });
    state = dispatch(state, { type: "advance" }); // capturing (captures 2,0)
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.turn, "enemy");
  });

  it("momentum and ambush do not revive a wiped-out side", () => {
    const onlyFour: Board = {
      "0,0": "player",
      "1,0": null,
      "0,1": null,
      "2,0": "enemy",
      "2,-1": "enemy",
      "1,-1": "enemy",
      "1,1": "enemy",
    };
    let state = dispatch(runWith(onlyFour, { momentum: 1 }), {
      type: "move",
      move: { from: "0,0", to: "1,0", kind: "clone" },
    });
    state = dispatch(state, { type: "advance" });
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "filling");
    assert.equal(state.battle.outcome, "win");

    let ambushed = dispatch(runWith(wipeBoard, { ambush: 1 }), {
      type: "move",
      move: { from: "0,0", to: "1,0", kind: "clone" },
    });
    ambushed = dispatch(ambushed, { type: "advance" });
    ambushed = dispatch(ambushed, { type: "advance" });
    assert.equal(ambushed.battle.phase, "filling");
    assert.equal(ambushed.battle.enemySkips, 1);
  });

  it("banner retry replays the lost floor with a new seed and spends one banner", () => {
    let state = dispatch(runWith(wipeBoard, { banner: 2 }, { turn: "enemy" }), {
      type: "move",
      move: { from: "2,0", to: "1,0", kind: "clone" },
    });
    state = dispatch(state, { type: "advance" });
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "filling");
    assert.equal(state.battle.outcome, "lose");
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "over");
    assert.equal(state.battle.outcome, "lose");
    state = dispatch(state, { type: "retry" });
    assert.equal(state.seed, 2);
    assert.equal(state.relics.banner, 1);
    assert.equal(state.battle.floor.index, 1);
    assert.equal(state.battle.phase, "idle");
    assert.equal(state.battle.turn, "player");
  });

  it("retry is ignored without a banner or on a win", () => {
    const loseNoBanner = runWith(cloneBoard, {}, { phase: "over", outcome: "lose" });
    assert.strictEqual(runReducer(loseNoBanner, { type: "retry" }), loseNoBanner);
    const winWithBanner = runWith(cloneBoard, { banner: 1 }, { phase: "over", outcome: "win" });
    assert.strictEqual(runReducer(winWithBanner, { type: "retry" }), winWithBanner);
  });
});

describe("choose and offers", () => {
  function wonFloor1(): Run {
    let state = dispatch(runWith(wipeBoard), {
      type: "move",
      move: { from: "0,0", to: "1,0", kind: "clone" },
    });
    state = dispatch(state, { type: "advance" });
    state = dispatch(state, { type: "advance" });
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "over");
    assert.equal(state.battle.outcome, "win");
    return state;
  }

  it("choose leads to floor 2 with the relic owned", () => {
    const won = wonFloor1();
    assert.ok(won.offers.length > 0);
    const next = dispatch(won, { type: "choose", relic: won.offers[0] as RelicId });
    assert.equal(next.battle.floor.index, 2);
    assert.equal(next.relics[won.offers[0] as RelicId], 1);
    assert.deepEqual(next.offers, []);
    assert.equal(next.battle.phase, "idle");
    assert.equal(next.seed, won.seed);
  });

  it("invalid choices are ignored", () => {
    const won = wonFloor1();
    const invalid = (Object.keys(RELICS) as RelicId[]).find(
      (id) => !won.offers.includes(id),
    ) as RelicId;
    assert.strictEqual(runReducer(won, { type: "choose", relic: invalid }), won);
    const idle = runWith(cloneBoard);
    assert.strictEqual(runReducer(idle, { type: "choose", relic: "boots" }), idle);
  });

  it("a floor 8 win has no offers", () => {
    let state = dispatch(runWith(wipeBoard, {}, {}, 8), {
      type: "move",
      move: { from: "0,0", to: "1,0", kind: "clone" },
    });
    state = dispatch(state, { type: "advance" });
    state = dispatch(state, { type: "advance" });
    state = dispatch(state, { type: "advance" });
    assert.equal(state.battle.phase, "over");
    assert.equal(state.battle.outcome, "win");
    assert.deepEqual(state.offers, []);
  });

  it("offers are deterministic for a given seed and floor", () => {
    assert.deepEqual(offerRelics({}, mulberry32(1 + 104729)), offerRelics({}, mulberry32(1 + 104729)));
  });
});

describe("phaseDelay", () => {
  it("matches the animation timings", () => {
    const base = createBattle(generateFloor(1, 1, {}), {});
    assert.equal(phaseDelay({ ...base, phase: "moving" }), 380);
    assert.equal(phaseDelay({ ...base, phase: "capturing" }), 480);
    assert.equal(phaseDelay({ ...base, phase: "filling" }), 1000);
    assert.equal(phaseDelay({ ...base, phase: "idle", turn: "enemy" }), 550);
    assert.equal(phaseDelay({ ...base, phase: "idle", turn: "player" }), null);
    assert.equal(phaseDelay({ ...base, phase: "over", outcome: "win" }), null);
  });
});

describe("complete runs", () => {
  function playRun(seed: number): Run {
    let state = createRun(seed);
    const rng = mulberry32(seed * 7919 + 13);
    for (let step = 0; step < 10000; step++) {
      const battle = state.battle;
      if (battle.phase === "over") {
        const counts = countUnits(battle.board);
        assert.equal(
          counts.player + counts.enemy + counts.empty,
          Object.keys(battle.board).length,
          `seed ${seed} floor ${battle.floor.index}: units do not add up`,
        );
        if (battle.outcome === "win" && battle.floor.index < FLOOR_COUNT && state.offers.length > 0) {
          state = dispatch(state, { type: "choose", relic: state.offers[0] as RelicId });
          continue;
        }
        return state;
      }
      if (battle.phase === "idle") {
        const move = chooseMoveWithSkill(
          battle.board,
          battle.turn,
          battle.turn === "player" ? 1 : battle.floor.skill,
          reachOf(state.relics),
          rng,
        );
        assert.notEqual(move, null, `seed ${seed} floor ${battle.floor.index}: no legal move`);
        state = dispatch(state, { type: "move", move: move as Move });
      } else {
        state = dispatch(state, { type: "advance" });
      }
    }
    assert.fail(`seed ${seed}: run did not finish within 10000 steps`);
  }

  for (let seed = 1; seed <= 20; seed++) {
    it(`completes a run for seed ${seed}`, () => {
      const finalState = playRun(seed);
      assert.equal(finalState.battle.phase, "over");
      assert.ok(finalState.battle.outcome === "win" || finalState.battle.outcome === "lose");
    });
  }
});
