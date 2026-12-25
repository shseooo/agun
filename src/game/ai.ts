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
