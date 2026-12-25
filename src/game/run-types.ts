import type { Board, CellKey, Floor, Move, Outcome, Owner, RelicId, Relics } from "./types.ts";
/**
 * idle      waiting for the side in `turn` to move
 * moving    unit is travelling along `lastMove`; `board` already has it at the destination
 * capturing `burst` cells were just converted
 * filling   one side cannot move; `burst` cells were just filled by the winner
 * over      `outcome` is set
 */
export type Phase = "idle" | "moving" | "capturing" | "filling" | "over";
/** One battle on one floor. */
export interface Battle {
  floor: Floor;
  board: Board;
  turn: Owner;
  phase: Phase;
  selected: CellKey | null;
  lastMove: Move | null;
  /** Increments on every move, so the UI can key animations. */
  moveCount: number;
  burst: CellKey[];
  /** Units that a shield just saved, shown while `capturing`. */
  blocked: CellKey[];
  /** Result to apply once `moving` is done; null outside `moving`. */
  pending: { captured: CellKey[]; blocked: CellKey[]; board: Board } | null;
  outcome: Outcome | null;
  /** Charges left on this floor. */
  shields: number;
  afterimages: number;
  enemySkips: number;
  /** Short Korean message about the last relic that fired, or null. */
  notice: string | null;
}
export interface Run {
  seed: number;
  relics: Relics;
  battle: Battle;
  /** Up to three relics to pick from after a win (not after the last floor), else []. */
  offers: RelicId[];
}
export type RunAction =
  | { type: "start"; seed: number }
  | { type: "tap"; key: CellKey }
  | { type: "move"; move: Move }
  | { type: "advance" }
  | { type: "choose"; relic: RelicId }
  | { type: "retry" };
export interface GameApi {
  /** null before the first run starts: show the title screen. */
  run: Run | null;
  /** Legal moves of the selected unit; [] when nothing is selected. */
  targets: Move[];
  counts: { player: number; enemy: number; empty: number };
  /** True when the player may tap cells. */
  canAct: boolean;
  /** Highest floor ever cleared (0 = none), kept in localStorage. */
  best: number;
  start: () => void;
  tap: (key: CellKey) => void;
  choose: (relic: RelicId) => void;
  /** Spends a banner relic to replay the lost floor. */
  retry: () => void;
}
