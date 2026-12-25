import { applyMove, countUnits, legalMoves, STANDARD_REACH } from "./engine.ts";
import type { Board, Difficulty, Move, Owner, Reach } from "./types.ts";

/** gain = captured * 2 + (1 if clone). */
function gainOf(board: Board, move: Move): number {
  const { captured } = applyMove(board, move);
  return captured.length * 2 + (move.kind === "clone" ? 1 : 0);
}

function bestGain(board: Board, owner: Owner, reach: Reach): number {
  let best = 0;
  for (const move of legalMoves(board, owner, reach)) {
    const gain = gainOf(board, move);
    if (gain > best) best = gain;
  }
  return best;
}

function pickRandom<T>(items: T[], rng: () => number): T {
  const index = Math.min(items.length - 1, Math.max(0, Math.floor(rng() * items.length)));
  return items[index] as T;
}

function pickBest<T>(items: T[], score: (item: T) => number, rng: () => number): T {
  let bestScore: number | null = null;
  const tied: T[] = [];
  for (const item of items) {
    const value = score(item);
    if (bestScore === null || value > bestScore) {
      bestScore = value;
      tied.length = 0;
      tied.push(item);
    } else if (value === bestScore) {
      tied.push(item);
    }
  }
  return pickRandom(tied, rng);
}

export function chooseMove(
  board: Board,
  owner: Owner,
  difficulty: Difficulty,
  reach: Reach = STANDARD_REACH,
  rng: () => number = Math.random,
): Move | null {
  const moves = legalMoves(board, owner, reach);
  if (moves.length === 0) return null;

  if (difficulty === "easy" && rng() < 0.5) {
    return pickRandom(moves, rng);
  }

  if (difficulty === "hard") {
    const foe = owner === "player" ? "enemy" : "player";
    return pickBest(moves, (move) => {
      const result = applyMove(board, move);
      const counts = countUnits(result.board);
      const ownAfter = owner === "player" ? counts.player : counts.enemy;
      const foeAfter = owner === "player" ? counts.enemy : counts.player;
      if (foeAfter === 0) return 1000;
      return ownAfter - foeAfter - bestGain(result.board, foe, reach);
    }, rng);
  }

  // normal (and easy's non-random branch): maximum gain, ties at random.
  return pickBest(moves, (move) => gainOf(board, move), rng);
}

/**
 * Continuous skill knob: 0 = easy, 0.5 = normal, 1 = hard, clamped to
 * 0..1. Per turn, below 0.5 play "normal" with probability 2*skill and
 * "easy" otherwise; from 0.5 play "hard" with probability 2*skill-1
 * and "normal" otherwise. At exactly 0, 0.5 and 1 the tier is chosen
 * directly with no extra rng draw, so a seeded rng behaves exactly
 * like chooseMove with that tier.
 */
export function chooseMoveWithSkill(
  board: Board,
  owner: Owner,
  skill: number,
  reach: Reach = STANDARD_REACH,
  rng: () => number = Math.random,
): Move | null {
  const clamped = Math.min(1, Math.max(0, skill));
  if (clamped === 0) return chooseMove(board, owner, "easy", reach, rng);
  if (clamped === 0.5) return chooseMove(board, owner, "normal", reach, rng);
  if (clamped === 1) return chooseMove(board, owner, "hard", reach, rng);
  if (clamped < 0.5) {
    return chooseMove(board, owner, rng() < 2 * clamped ? "normal" : "easy", reach, rng);
  }
  return chooseMove(board, owner, rng() < 2 * clamped - 1 ? "hard" : "normal", reach, rng);
}
