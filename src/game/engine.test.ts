import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  applyMove,
  countUnits,
  legalMoves,
  legalMovesFrom,
  opponent,
  resolveEnd,
  STANDARD_REACH,
} from "./engine.ts";
import { chooseMove } from "./ai.ts";
import type { Board, Move, Owner, Reach } from "./types.ts";

function boardOf(entries: Array<[string, Owner | null]>): Board {
  const board: Record<string, Owner | null> = {};
  for (const [key, value] of entries) board[key] = value;
  return board;
}

function hasMove(moves: Move[], from: string, to: string, kind: Move["kind"]): boolean {
  return moves.some((m) => m.from === from && m.to === to && m.kind === kind);
}

describe("applyMove", () => {
  test("clone: distance 1 keeps the origin and captures adjacent opponents", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["2,0", "enemy"],
      ["1,1", "player"],
      ["3,0", "enemy"],
    ]);
    const result = applyMove(board, { from: "0,0", to: "1,0", kind: "clone" });
    assert.equal(result.moved["0,0"], "player");
    assert.equal(result.moved["1,0"], "player");
    assert.equal(result.moved["2,0"], "enemy"); // not converted yet
    assert.deepEqual(result.captured, ["2,0"]);
    assert.deepEqual(result.blocked, []);
    assert.equal(result.board["2,0"], "player");
    assert.equal(result.board["3,0"], "enemy");
  });

  test("jump: distance 2 vacates the origin and captures adjacent opponents", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["2,0", null],
      ["3,0", "enemy"],
    ]);
    const result = applyMove(board, { from: "0,0", to: "2,0", kind: "jump" });
    assert.equal(result.moved["0,0"], null);
    assert.equal(result.moved["2,0"], "player");
    assert.deepEqual(result.captured, ["3,0"]);
    assert.equal(result.board["3,0"], "player");
  });

  test("only opponents adjacent to the destination convert", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["2,0", "enemy"],
      ["3,0", "enemy"],
      ["0,2", "enemy"],
    ]);
    const result = applyMove(board, { from: "0,0", to: "1,0", kind: "clone" });
    assert.deepEqual(result.captured, ["2,0"]);
    assert.equal(result.board["3,0"], "enemy");
    assert.equal(result.board["0,2"], "enemy");
  });

  test("keepOrigin: a jump does not vacate its origin", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["2,0", null],
    ]);
    const kept = applyMove(board, { from: "0,0", to: "2,0", kind: "jump" }, { keepOrigin: true });
    assert.equal(kept.moved["0,0"], "player");
    assert.equal(kept.moved["2,0"], "player");
    const vacated = applyMove(board, { from: "0,0", to: "2,0", kind: "jump" });
    assert.equal(vacated.moved["0,0"], null);
  });

  test("shields: the first n adjacent opponents in DIRECTIONS order are blocked", () => {
    const board = boardOf([
      ["-1,0", "player"],
      ["0,0", null],
      ["1,0", "enemy"],
      ["0,1", "enemy"],
    ]);
    const result = applyMove(board, { from: "-1,0", to: "0,0", kind: "clone" }, { shields: 1 });
    // "1,0" comes before "0,1" in DIRECTIONS, so it is the shielded one.
    assert.deepEqual(result.blocked, ["1,0"]);
    assert.deepEqual(result.captured, ["0,1"]);
    assert.equal(result.board["1,0"], "enemy");
    assert.equal(result.board["0,1"], "player");
  });

  test("shields: enough shields block every adjacent opponent", () => {
    const board = boardOf([
      ["-1,0", "player"],
      ["0,0", null],
      ["1,0", "enemy"],
      ["0,1", "enemy"],
    ]);
    const result = applyMove(board, { from: "-1,0", to: "0,0", kind: "clone" }, { shields: 5 });
    assert.deepEqual(result.blocked, ["1,0", "0,1"]);
    assert.deepEqual(result.captured, []);
    assert.equal(result.board["1,0"], "enemy");
    assert.equal(result.board["0,1"], "enemy");
  });

  test("does not mutate the input board", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["2,0", "enemy"],
    ]);
    const snapshot = JSON.parse(JSON.stringify(board)) as Board;
    const result = applyMove(board, { from: "0,0", to: "1,0", kind: "clone" });
    assert.deepEqual(board, snapshot);
    assert.notEqual(result.moved, board);
    assert.notEqual(result.board, board);
    assert.notEqual(result.moved, result.board);
  });

  test("throws when the origin has no unit (empty or missing)", () => {
    const emptyOrigin = boardOf([
      ["0,0", null],
      ["1,0", null],
    ]);
    assert.throws(() => applyMove(emptyOrigin, { from: "0,0", to: "1,0", kind: "clone" }), Error);
    const missingOrigin = boardOf([["1,0", null]]);
    assert.throws(() => applyMove(missingOrigin, { from: "0,0", to: "1,0", kind: "clone" }), Error);
  });

  test("throws when the destination is occupied or missing", () => {
    const occupied = boardOf([
      ["0,0", "player"],
      ["1,0", "enemy"],
    ]);
    assert.throws(() => applyMove(occupied, { from: "0,0", to: "1,0", kind: "clone" }), Error);
    const missing = boardOf([["0,0", "player"]]);
    assert.throws(() => applyMove(missing, { from: "0,0", to: "1,0", kind: "clone" }), Error);
  });

  test("throws when kind does not match the distance", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["2,0", null],
    ]);
    assert.throws(() => applyMove(board, { from: "0,0", to: "2,0", kind: "clone" }), Error);
    assert.throws(() => applyMove(board, { from: "0,0", to: "1,0", kind: "jump" }), Error);
  });
});

describe("legalMoves", () => {
  test("reach 3 applies to one side only", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", "enemy"],
      ["2,0", null],
      ["3,0", null],
      ["4,0", null],
    ]);
    const reach: Reach = { player: 3, enemy: 2 };
    assert.ok(hasMove(legalMovesFrom(board, "0,0", reach), "0,0", "3,0", "jump"));
    assert.ok(!hasMove(legalMovesFrom(board, "0,0", reach), "0,0", "4,0", "jump"));
    assert.ok(hasMove(legalMovesFrom(board, "1,0", reach), "1,0", "3,0", "jump"));
    assert.ok(!hasMove(legalMovesFrom(board, "1,0", reach), "1,0", "4,0", "jump"));
    // Standard reach (2) does not allow the distance-3 move.
    assert.ok(!hasMove(legalMovesFrom(board, "0,0"), "0,0", "3,0", "jump"));
  });

  test("missing cells are not targets, but a jump may cross one", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["2,0", null],
      ["0,1", null],
    ]);
    const moves = legalMovesFrom(board, "0,0");
    assert.equal(moves.length, 2);
    assert.ok(hasMove(moves, "0,0", "2,0", "jump")); // over the missing "1,0"
    assert.ok(hasMove(moves, "0,0", "0,1", "clone"));
    assert.ok(!moves.some((m) => m.to === "1,0"));
    assert.deepEqual(legalMovesFrom(board, "1,0"), []); // missing origin
    assert.deepEqual(legalMovesFrom(board, "2,0"), []); // empty origin
  });
});

describe("countUnits / opponent / STANDARD_REACH", () => {
  test("counts units and empty cells; reach is 2 for both sides", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", "enemy"],
      ["2,0", null],
      ["3,0", "player"],
    ]);
    assert.deepEqual(countUnits(board), { player: 2, enemy: 1, empty: 1 });
    assert.deepEqual(STANDARD_REACH, { player: 2, enemy: 2 });
    assert.equal(opponent("player"), "enemy");
    assert.equal(opponent("enemy"), "player");
  });
});

describe("resolveEnd", () => {
  test("returns null when the next side still has a legal move", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["2,0", "enemy"],
    ]);
    assert.equal(resolveEnd(board, "player"), null);
  });

  test("wiped out: a side with no units loses all empty cells to the opponent", () => {
    const board = boardOf([
      ["0,0", "enemy"],
      ["1,0", "enemy"],
      ["2,0", null],
      ["3,0", null],
    ]);
    const result = resolveEnd(board, "player");
    assert.ok(result);
    assert.deepEqual(result.filled, ["2,0", "3,0"]);
    assert.deepEqual(countUnits(result.board), { player: 0, enemy: 4, empty: 0 });
    assert.equal(result.outcome, "lose");
  });

  test("blocked: units with no reachable empty cell lose all empty cells", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", "enemy"],
      ["2,0", "enemy"],
      ["0,1", "enemy"],
      ["5,0", null],
      ["6,0", null],
    ]);
    const result = resolveEnd(board, "player");
    assert.ok(result);
    assert.deepEqual(result.filled, ["5,0", "6,0"]);
    assert.equal(result.board["5,0"], "enemy");
    assert.equal(result.outcome, "lose");
  });

  test("a tie after filling is a loss for the player", () => {
    const board = boardOf([
      ["0,0", "enemy"],
      ["5,0", null],
    ]);
    const result = resolveEnd(board, "enemy");
    assert.ok(result);
    assert.deepEqual(result.filled, ["5,0"]);
    assert.equal(result.board["5,0"], "player");
    assert.deepEqual(countUnits(result.board), { player: 1, enemy: 1, empty: 0 });
    assert.equal(result.outcome, "lose");
  });
});

describe("chooseMove", () => {
  test("returns null when the side has no legal move", () => {
    const board = boardOf([
      ["0,0", "enemy"],
      ["1,0", null],
    ]);
    assert.equal(chooseMove(board, "player", "normal"), null);
    assert.equal(chooseMove(board, "player", "hard"), null);
  });

  test("returns only legal moves for every difficulty", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["0,1", null],
      ["2,0", null],
      ["3,0", "enemy"],
    ]);
    const legal = new Set(legalMoves(board, "player").map((m) => `${m.from}->${m.to}:${m.kind}`));
    assert.ok(legal.size > 0);
    const cases: Array<[Parameters<typeof chooseMove>[2], () => number]> = [
      ["easy", () => 0], // random branch
      ["easy", () => 0.99], // maximum-gain branch
      ["normal", () => 0.5],
      ["hard", () => 0.5],
    ];
    for (const [difficulty, rng] of cases) {
      const move = chooseMove(board, "player", difficulty, STANDARD_REACH, rng);
      assert.ok(move, `expected a move for ${difficulty}`);
      assert.ok(legal.has(`${move.from}->${move.to}:${move.kind}`), `${difficulty} picked an illegal move`);
    }
  });

  test("normal picks a maximum-capture move", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["0,1", null],
      ["0,-1", null],
      ["2,-1", null],
      ["2,0", "enemy"],
      ["1,1", "enemy"],
    ]);
    const move = chooseMove(board, "player", "normal", STANDARD_REACH, () => 0.5);
    assert.ok(move);
    assert.equal(move.to, "1,0");
    assert.equal(applyMove(board, move).captured.length, 2);
  });

  test("hard finishes off the last opponent", () => {
    const board = boardOf([
      ["0,0", "player"],
      ["1,0", null],
      ["0,1", null],
      ["2,0", "enemy"],
    ]);
    const move = chooseMove(board, "player", "hard", STANDARD_REACH, () => 0.5);
    assert.ok(move);
    assert.equal(move.to, "1,0");
    assert.equal(countUnits(applyMove(board, move).board).enemy, 0);
  });
});
