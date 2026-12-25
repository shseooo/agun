import type { RelicId, Relics } from "./types.ts";

export const RELICS: Record<RelicId, { name: string; description: string; max: number }> = {
  reinforce: { name: "증원군", description: "매 층 아군 1명을 더 데리고 시작", max: 3 },
  sabotage: { name: "보급 차단", description: "매 층 적 2명을 줄이고 시작", max: 3 },
  boots: { name: "도약 군화", description: "점프 거리가 3칸으로 늘어남", max: 1 },
  afterimage: { name: "분신술", description: "매 층 첫 점프 2번은 원래 자리에도 병사가 남음", max: 2 },
  shield: { name: "방패병", description: "매 층 처음 뒤집힐 아군 2명을 지켜냄", max: 3 },
  momentum: { name: "기세", description: "한 번에 4명 이상 뒤집으면 한 번 더 행동", max: 1 },
  ambush: { name: "기습", description: "매 층 적의 첫 차례를 건너뜀", max: 2 },
  banner: { name: "불굴의 깃발", description: "패배한 층을 다시 도전 (1회 소모)", max: 2 },
};

/** Up to 3 distinct random relics whose owned count is below their max. */
export function offerRelics(relics: Relics, rng: () => number): RelicId[] {
  const eligible = (Object.keys(RELICS) as RelicId[]).filter(
    (id) => (relics[id] ?? 0) < RELICS[id].max,
  );
  const shuffled = [...eligible];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, 3);
}
