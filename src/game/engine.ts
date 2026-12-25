import { DIRECTIONS, distance, parseKey, toKey } from "./hex.ts";
import type { Board, CellKey, Move, MoveOptions, MoveResult, Outcome, Owner, Reach } from "./types.ts";

export const STANDARD_REACH: Reach = { player: 2, enemy: 2 };

export function opponent(owner: Owner): Owner {
  return owner === "player" ? "enemy" : "player";
}

export function legalMovesFrom(board: Board, from: CellKey, reach: Reach = STANDARD_REACH): Move[] {
  const owner = board[from];
  if (owner === undefined || owner === null) return [];
  const maxDist = reach[owner];
  const moves: Move[] = [];
  for (const to of Object.keys(board)) {
    if (to === from || board[to] !== null) continue;
    const dist = distance(from, to);
    if (dist < 1 || dist > maxDist) continue;
    moves.push({ from, to, kind: dist === 1 ? "clone" : "jump" });
  }
  return moves;
}

export function legalMoves(board: Board, owner: Owner, reach: Reach = STANDARD_REACH): Move[] {
  const moves: Move[] = [];
  for (const from of Object.keys(board)) {
    if (board[from] !== owner) continue;
    moves.push(...legalMovesFrom(board, from, reach));
  }
  return moves;
}

export function applyMove(board: Board, move: Move, options: MoveOptions = {}): MoveResult {
  const owner = board[move.from];
  if (owner === undefined || owner === null) {
    throw new Error(`applyMove: no unit at ${move.from}`);
  }
  if (!(move.to in board) || board[move.to] !== null) {
    throw new Error(`applyMove: ${move.to} is not an empty existing cell`);
  }
  const dist = distance(move.from, move.to);
  const expectedKind: Move["kind"] = dist === 1 ? "clone" : "jump";
  if (move.kind !== expectedKind) {
    throw new Error(`applyMove: kind ${move.kind} does not match distance ${dist} (${move.from} -> ${move.to})`);
  }

  const foe = opponent(owner);
  const moved: Record<CellKey, Owner | null> = { ...board };
  moved[move.to] = owner;
  if (move.kind === "jump" && !options.keepOrigin) {
    moved[move.from] = null;
  }

  const [q, r] = parseKey(move.to);
  const shieldCount = Math.max(0, options.shields ?? 0);
  const captured: CellKey[] = [];
  const blocked: CellKey[] = [];
  for (const [dq, dr] of DIRECTIONS) {
    const key = toKey(q + dq, r + dr);
    if (!(key in moved) || moved[key] !== foe) continue;
    if (blocked.length < shieldCount) {
      blocked.push(key);
    } else {
      captured.push(key);
    }
  }

  const finalBoard: Record<CellKey, Owner | null> = { ...moved };
  for (const key of captured) {
    finalBoard[key] = owner;
  }

  return { moved, captured, blocked, board: finalBoard };
}

export function countUnits(board: Board): { player: number; enemy: number; empty: number } {
  let player = 0;
  let enemy = 0;
  let empty = 0;
  for (const value of Object.values(board)) {
    if (value === "player") player += 1;
    else if (value === "enemy") enemy += 1;
    else empty += 1;
  }
  return { player, enemy, empty };
}

export function resolveEnd(
  board: Board,
  next: Owner,
  reach: Reach = STANDARD_REACH,
): { board: Board; filled: CellKey[]; outcome: Outcome } | null {
  if (legalMoves(board, next, reach).length > 0) return null;
  const winner = opponent(next);
  const filled = Object.keys(board).filter((key) => board[key] === null);
  const finalBoard: Record<CellKey, Owner | null> = { ...board };
  for (const key of filled) {
    finalBoard[key] = winner;
  }
  const counts = countUnits(finalBoard);
  const outcome: Outcome = counts.player > counts.enemy ? "win" : "lose";
  return { board: finalBoard, filled, outcome };
}
