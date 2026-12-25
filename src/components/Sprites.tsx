import { HEX_CORNERS, TILE_DEPTH } from "@/game/hex";
import type { Owner } from "@/game/types";

const OUTLINE = "#1c1512";
const outline = {
  stroke: OUTLINE,
  strokeWidth: 2.5,
  strokeLinejoin: "round" as const,
  strokeLinecap: "round" as const,
};

const points = (corners: readonly { x: number; y: number }[]): string =>
  corners.map((c) => `${c.x},${c.y}`).join(" ");

interface TileColors {
  top: string;
  side: string;
  stroke: string;
}

const TILE_COLORS: Record<"player" | "enemy" | "empty", TileColors> = {
  empty: { top: "#e2a556", side: "#b9783a", stroke: "#a8692e" },
  enemy: { top: "#b8601d", side: "#7d3d10", stroke: "#5a2a0a" },
  player: { top: "#6e6a69", side: "#454241", stroke: "#2b2928" },
};

export function HexTile({ owner }: { owner: Owner | null }) {
  const colors = owner === null ? TILE_COLORS.empty : TILE_COLORS[owner];
  const lower = HEX_CORNERS.slice(1);
  const sidePoints = [...lower, ...[...lower].reverse().map((c) => ({ x: c.x, y: c.y + TILE_DEPTH }))];
  return (
    <g>
      <polygon points={points(sidePoints)} fill={colors.side} stroke={colors.stroke} strokeWidth={2.5} strokeLinejoin="round" />
      <polygon points={points(HEX_CORNERS)} fill={colors.top} stroke={colors.stroke} strokeWidth={2.5} strokeLinejoin="round" />
    </g>
  );
}

export function Soldier() {
  return (
    <g>
      <ellipse cx={0} cy={0} rx={15} ry={5} fill="#000" opacity={0.25} />
      <polygon points="-10,-16 -1,-16 -1,-1 -12,-1" fill="#17181d" {...outline} />
      <polygon points="10,-16 1,-16 1,-1 12,-1" fill="#17181d" {...outline} />
      <polygon points="-10,-32 10,-32 13,-13 -13,-13" fill="#343947" {...outline} />
      <line x1={-12} y1={-17} x2={12} y2={-17} stroke="#d9b04a" strokeWidth={3} />
      <circle cx={0} cy={-41} r={13} fill="#f0c090" {...outline} />
      <circle cx={-5} cy={-39} r={2.2} fill={OUTLINE} />
      <circle cx={5} cy={-39} r={2.2} fill={OUTLINE} />
      <path d="M -3 -33 L 3 -33" stroke={OUTLINE} strokeWidth={1.8} strokeLinecap="round" />
      <path d="M -13 -47 L -16 -57 Q 0 -65 16 -57 L 13 -47 Z" fill="#343947" {...outline} />
      <path d="M -14 -48 Q 0 -53 14 -48 L 15 -44 Q 0 -49 -15 -44 Z" fill="#17181d" {...outline} />
      <circle cx={0} cy={-55} r={3} fill="#d9b04a" stroke={OUTLINE} strokeWidth={1.5} />
      {/* Rifle, held in front of the body */}
      <line x1={-15} y1={-9} x2={18} y2={-30} stroke={OUTLINE} strokeWidth={7} strokeLinecap="round" />
      <line x1={-15} y1={-9} x2={-3} y2={-16.6} stroke="#8a5a2b" strokeWidth={4} strokeLinecap="round" />
      <line x1={-1} y1={-17.9} x2={18} y2={-30} stroke="#7d8290" strokeWidth={2.6} strokeLinecap="round" />
      <circle cx={-7} cy={-15} r={3.4} fill="#f0c090" stroke={OUTLINE} strokeWidth={2} />
      <circle cx={8} cy={-23} r={3.4} fill="#f0c090" stroke={OUTLINE} strokeWidth={2} />
    </g>
  );
}

export function Raider() {
  return (
    <g>
      <ellipse cx={0} cy={0} rx={15} ry={5} fill="#000" opacity={0.25} />
      <polygon points="-10,-15 -1,-15 -1,-1 -12,-1" fill="#2a211c" {...outline} />
      <polygon points="10,-15 1,-15 1,-1 12,-1" fill="#2a211c" {...outline} />
      <polygon points="-11,-31 11,-31 10,-13 -10,-13" fill="#dfaa66" {...outline} />
      <line x1={-10} y1={-15} x2={10} y2={-15} stroke="#17110d" strokeWidth={4} />
      <path d="M -10 -28 L -17 -17" stroke={OUTLINE} strokeWidth={8} strokeLinecap="round" />
      <path d="M -10 -28 L -17 -17" stroke="#f3cf94" strokeWidth={4} strokeLinecap="round" />
      <circle cx={0} cy={-43} r={14} fill="#f3cf94" {...outline} />
      <path
        d="M -11 -47 Q -11 -52 0 -52 Q 11 -52 11 -47 L 10 -39 L 7 -37 L 7 -31 L -7 -31 L -7 -37 L -10 -39 Z"
        fill="#f6f0e2"
        stroke={OUTLINE}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <ellipse cx={-5} cy={-44} rx={3.8} ry={4.4} fill={OUTLINE} />
      <ellipse cx={5} cy={-44} rx={3.8} ry={4.4} fill={OUTLINE} />
      <polygon points="0,-40 -1.8,-37 1.8,-37" fill={OUTLINE} />
      <path d="M -3.5 -35 L -3.5 -31 M 0 -35 L 0 -31 M 3.5 -35 L 3.5 -31" stroke={OUTLINE} strokeWidth={1.4} />
      {/* Club, raised beside the head */}
      <line x1={13} y1={-16} x2={20} y2={-40} stroke={OUTLINE} strokeWidth={7} strokeLinecap="round" />
      <line x1={18} y1={-33} x2={21} y2={-43} stroke={OUTLINE} strokeWidth={11} strokeLinecap="round" />
      <line x1={13} y1={-16} x2={20} y2={-40} stroke="#8a5a2b" strokeWidth={3} strokeLinecap="round" />
      <line x1={18} y1={-33} x2={21} y2={-43} stroke="#a8713a" strokeWidth={6.5} strokeLinecap="round" />
      <path d="M 10 -28 L 14 -20" stroke={OUTLINE} strokeWidth={8} strokeLinecap="round" />
      <path d="M 10 -28 L 14 -20" stroke="#f3cf94" strokeWidth={4} strokeLinecap="round" />
    </g>
  );
}
