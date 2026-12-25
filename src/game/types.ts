export type Owner = "player" | "enemy";
/** "q,r" axial coordinates, pointy-top hexes. */
export type CellKey = string;
/** Every existing cell has an entry; null means empty. Missing key = not on the board. */
export type Board = Readonly<Record<CellKey, Owner | null>>;
export interface Move {
  from: CellKey;
  to: CellKey;
  /** clone = distance 1 (origin stays), jump = distance 2 or more (origin is vacated). */
  kind: "clone" | "jump";
}
/** Longest allowed move per side. 2 is standard; the boots relic gives the player 3. */
export type Reach = Readonly<Record<Owner, number>>;
export interface MoveOptions {
  /** A jump leaves its origin unit behind. */
  keepOrigin?: boolean;
  /** Up to this many opponent units resist conversion. */
  shields?: number;
}
export interface MoveResult {
  /** Board after the unit arrived but BEFORE neighbours are converted. */
  moved: Board;
  /** Opponent cells adjacent to move.to that get converted. */
  captured: CellKey[];
  /** Opponent cells adjacent to move.to that were saved by a shield. */
  blocked: CellKey[];
  /** Final board after conversion. */
  board: Board;
}
export type Difficulty = "easy" | "normal" | "hard";
export type Outcome = "win" | "lose";
export type RelicId = "reinforce" | "sabotage" | "boots" | "afterimage" | "shield" | "momentum" | "ambush" | "banner";
/** Number of copies owned. */
export type Relics = Readonly<Partial<Record<RelicId, number>>>;
export type FloorKind = "siege" | "wedge" | "standoff" | "melee";
export interface Floor {
  /** 1-based. */
  index: number;
  kind: FloorKind;
  name: string;
  boss: boolean;
  /** Enemy skill, 0 = easy, 0.5 = normal, 1 = hard. */
  skill: number;
  board: Board;
}
