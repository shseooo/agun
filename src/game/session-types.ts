import type { Board, CellKey, Difficulty, Floor, Move, Outcome, Owner } from "./types.ts";

/**
 * idle      waiting for the side in `turn` to move
 * moving    unit is travelling along `lastMove`; `board` already has it at the destination
 * capturing `burst` cells were just converted
 * filling   the loser cannot move; `burst` cells were just filled by the winner
 * over      `outcome` is set
 */
export type Phase = "idle" | "moving" | "capturing" | "filling" | "over";

export interface Session {
  level: Floor;
  difficulty: Difficulty;
  board: Board;
  turn: Owner;
  phase: Phase;
  selected: CellKey | null;
  lastMove: Move | null;
  /** Increments on every move, so the UI can key animations. */
  moveCount: number;
  burst: CellKey[];
  /** Result to show once `moving` is done; null outside `moving`. */
  pending: { captured: CellKey[]; board: Board } | null;
  outcome: Outcome | null;
}

export type SessionAction =
  | { type: "tap"; key: CellKey }
  | { type: "move"; move: Move }
  | { type: "advance" }
  | { type: "restart"; level: Floor; difficulty: Difficulty };

export interface GameApi {
  session: Session;
  /** Legal moves of the selected unit; [] when nothing is selected. */
  targets: Move[];
  counts: { player: number; enemy: number; empty: number };
  /** True when the player may tap cells. */
  canAct: boolean;
  tap: (key: CellKey) => void;
  restart: (level: Floor, difficulty: Difficulty) => void;
}
