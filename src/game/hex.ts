import type { CellKey } from "./types.ts";

export const HEX_SIZE = 40;
/** Vertical squash that gives the board its tilted, tabletop look. */
export const SQUASH = 0.8;
/** Height of a tile's extruded side, in SVG units. */
export const TILE_DEPTH = 14;

export const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1],
];

export const toKey = (q: number, r: number): CellKey => `${q},${r}`;

export function parseKey(key: CellKey): [number, number] {
  const [q, r] = key.split(",").map(Number);
  return [q, r];
}

export function distance(a: CellKey, b: CellKey): number {
  const [aq, ar] = parseKey(a);
  const [bq, br] = parseKey(b);
  const dq = aq - bq;
  const dr = ar - br;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

/** Centre of a cell's top face in SVG units. */
export function toPixel(key: CellKey): { x: number; y: number } {
  const [q, r] = parseKey(key);
  return {
    x: HEX_SIZE * Math.sqrt(3) * (q + r / 2),
    y: HEX_SIZE * 1.5 * r * SQUASH,
  };
}

/** Corners of the top face relative to its centre: top, upper-right, lower-right, bottom, lower-left, upper-left. */
export const HEX_CORNERS: readonly { x: number; y: number }[] = [-90, -30, 30, 90, 150, 210].map(
  (deg) => ({
    x: +(HEX_SIZE * Math.cos((deg * Math.PI) / 180)).toFixed(3),
    y: +(HEX_SIZE * Math.sin((deg * Math.PI) / 180) * SQUASH).toFixed(3),
  }),
);
