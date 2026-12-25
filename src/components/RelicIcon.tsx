import type { ReactNode } from "react";
import type { RelicId } from "@/game/types";

const INK = "#1c1512";
const line = { stroke: INK, strokeWidth: 2, strokeLinejoin: "round", strokeLinecap: "round" } as const;

/** Badge colour and 32x32 drawing of every relic. */
const ICONS: Record<RelicId, { color: string; art: ReactNode }> = {
  // Officer's head with a plus
  reinforce: {
    color: "#7fb2e5",
    art: (
      <>
        <path d="M4 28 Q4 20 13 20 Q22 20 22 28 Z" fill="#343947" {...line} />
        <circle cx={13} cy={15} r={6} fill="#f0c090" {...line} />
        <path d="M6 13 L5 7 Q13 3 21 7 L20 13 Q13 10 6 13 Z" fill="#343947" {...line} />
        <path d="M25 13 V21 M21 17 H29" fill="none" stroke={INK} strokeWidth={6} strokeLinecap="round" />
        <path d="M25 13 V21 M21 17 H29" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
      </>
    ),
  },
  // Supply crate, crossed out
  sabotage: {
    color: "#f0a35e",
    art: (
      <>
        <rect x={5} y={8} width={22} height={18} rx={1.5} fill="#b9783a" {...line} />
        <path d="M5 14 H27 M5 20 H27" fill="none" {...line} strokeWidth={1.5} />
        <path d="M7 6 L25 28 M25 6 L7 28" fill="none" stroke={INK} strokeWidth={6} strokeLinecap="round" />
        <path d="M7 6 L25 28 M25 6 L7 28" fill="none" stroke="#e5392f" strokeWidth={3} strokeLinecap="round" />
      </>
    ),
  },
  // Boot with speed lines
  boots: {
    color: "#ffd23c",
    art: (
      <>
        <path d="M12 5 H21 V17 L28 20 Q30 22 29 26 H12 Z" fill="#8a5a2b" {...line} />
        <path d="M12 26 H29 V29 H12 Z" fill="#343947" {...line} />
        <path d="M12 10 H21" fill="none" {...line} />
        <path d="M3 11 H8 M2 17 H8 M3 23 H8" fill="none" {...line} strokeWidth={2.5} />
      </>
    ),
  },
  // A figure and its ghost
  afterimage: {
    color: "#b79ae8",
    art: (
      <>
        <g opacity={0.55}>
          <path d="M3 27 Q3 17 10 17 Q17 17 17 27 Z" fill="#fff" {...line} />
          <circle cx={10} cy={11} r={5} fill="#fff" {...line} />
        </g>
        <path d="M13 27 Q13 17 21 17 Q29 17 29 27 Z" fill="#343947" {...line} />
        <circle cx={21} cy={11} r={5.5} fill="#f0c090" {...line} />
      </>
    ),
  },
  // Shield
  shield: {
    color: "#bfe3ff",
    art: (
      <>
        <path d="M16 3 L27 7 V15 Q27 25 16 30 Q5 25 5 15 V7 Z" fill="#4a7fc1" {...line} />
        <path d="M16 3 L27 7 V15 Q27 25 16 30 Z" fill="#2f5f9e" {...line} />
        <path d="M16 11 L17.6 14.6 L21.4 15 L18.5 17.6 L19.4 21.4 L16 19.4 L12.6 21.4 L13.5 17.6 L10.6 15 L14.4 14.6 Z" fill="#ffd23c" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
      </>
    ),
  },
  // Flame
  momentum: {
    color: "#ff9a76",
    art: (
      <>
        <path d="M17 2 Q19 9 24 13 Q28 17 26 23 Q23 30 16 30 Q8 30 6 23 Q5 17 9 13 Q10 17 13 17 Q12 9 17 2 Z" fill="#e5392f" {...line} />
        <path d="M17 15 Q21 19 21 23 Q20 28 16 28 Q11 28 11 23 Q12 21 14 21 Q15 18 17 15 Z" fill="#ffd23c" {...line} strokeWidth={1.5} />
      </>
    ),
  },
  // Dagger
  ambush: {
    color: "#a9c77a",
    art: (
      <g transform="rotate(45 16 16)">
        <path d="M16 0 L20 6 V19 H12 V6 Z" fill="#e6e9ee" {...line} />
        <path d="M16 3 V18" fill="none" stroke={INK} strokeWidth={1.2} />
        <rect x={8} y={19} width={16} height={3.5} rx={1} fill="#d9b04a" {...line} />
        <rect x={13.5} y={22.5} width={5} height={8} rx={1.5} fill="#8a5a2b" {...line} />
      </g>
    ),
  },
  // Flag
  banner: {
    color: "#f3cf94",
    art: (
      <>
        <path d="M9 5 Q15 2 20 5 Q24 7 28 5 V17 Q24 19 20 17 Q15 14 9 17 Z" fill="#17994a" {...line} />
        <path d="M8 4 V30" fill="none" stroke={INK} strokeWidth={4.5} strokeLinecap="round" />
        <path d="M8 4 V30" fill="none" stroke="#d9b04a" strokeWidth={1.8} strokeLinecap="round" />
      </>
    ),
  },
};

export function RelicIcon({ id, size = 40 }: { id: RelicId; size?: number }) {
  const { color, art } = ICONS[id];
  return (
    <svg width={size} height={size} viewBox="-6 -6 44 44" aria-hidden="true">
      <circle cx={16} cy={16} r={20.5} fill={color} stroke={INK} strokeWidth={2.5} />
      <g transform="translate(16 16) scale(1.02) translate(-16 -16)">{art}</g>
    </svg>
  );
}
