/** 펫 종류 레지스트리 — 종류별 이모지 + 사분면별 표정/행동 정의. */

export type Species = "hamster" | "cat" | "dog" | "rabbit" | "penguin" | "chick" | "redpanda" | "snowman" | "sunnydoll";

export const SPECIES: { key: Species; emoji: string; name: string }[] = [
  { key: "hamster", emoji: "🐹", name: "햄스터" },
  { key: "cat", emoji: "🐱", name: "고양이" },
  { key: "dog", emoji: "🐶", name: "강아지" },
  { key: "rabbit", emoji: "🐰", name: "토끼" },
  { key: "penguin", emoji: "🐧", name: "펭귄" },
  { key: "chick", emoji: "🐤", name: "병아리" },
  { key: "redpanda", emoji: "🦝", name: "레서판다" },
  { key: "snowman", emoji: "☃️", name: "눈사람" },
  { key: "sunnydoll", emoji: "☀️", name: "맑음인형" },
];

export function speciesEmoji(key: string | null | undefined): string {
  return SPECIES.find((s) => s.key === key)?.emoji ?? "🐹";
}

export type Costume =
  | "none" | "straw_hat" | "ribbon" | "worry_doll" | "crown"
  | "halo" | "flower_crown" | "sprout_pin" | "party_hat";

export const COSTUMES: { key: Costume; name: string }[] = [
  { key: "none", name: "기본" },
  { key: "straw_hat", name: "밀짚모자" },
  { key: "ribbon", name: "리본" },
  { key: "worry_doll", name: "걱정인형" },
  { key: "crown", name: "왕관" },
  { key: "halo", name: "천사링" },
  { key: "flower_crown", name: "꽃화관" },
  { key: "sprout_pin", name: "새싹 머리핀" },
  { key: "party_hat", name: "파티 고깔" },
];

/** 사분면별 보조 표정(펫 위 상태 배지: 이모지+라벨)과 행동(애니메이션 종류) */
export const QUADRANT_BEHAVIOR: Record<
  string,
  {
    accessory: string;
    label: string; // 배지에 이모지와 함께 표시 — 이모지만으론 뜻이 안 읽혀서
    motion: "bounce" | "sway" | "tremble" | "droop" | "breathe";
  }
> = {
  positive_high: { accessory: "✨", label: "신남", motion: "bounce" },   // 신나서 통통
  positive_low: { accessory: "🌿", label: "평온", motion: "sway" },      // 편안하게 살랑
  negative_high: { accessory: "💦", label: "긴장", motion: "tremble" },  // 초조하게 파르르
  negative_low: { accessory: "💧", label: "가라앉음", motion: "droop" }, // 축 처져 느린 숨
  neutral: { accessory: "💭", label: "그냥그럼", motion: "breathe" },    // 무던하게 숨쉬기
};
