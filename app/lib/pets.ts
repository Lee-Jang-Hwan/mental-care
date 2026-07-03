/** 펫 종류 레지스트리 — 종류별 이모지 + 사분면별 표정/행동 정의. */

export type Species = "hamster" | "cat" | "dog" | "rabbit" | "penguin" | "chick";

export const SPECIES: { key: Species; emoji: string; name: string }[] = [
  { key: "hamster", emoji: "🐹", name: "햄스터" },
  { key: "cat", emoji: "🐱", name: "고양이" },
  { key: "dog", emoji: "🐶", name: "강아지" },
  { key: "rabbit", emoji: "🐰", name: "토끼" },
  { key: "penguin", emoji: "🐧", name: "펭귄" },
  { key: "chick", emoji: "🐤", name: "병아리" },
];

export function speciesEmoji(key: string | null | undefined): string {
  return SPECIES.find((s) => s.key === key)?.emoji ?? "🐹";
}

export type Costume = "none" | "straw_hat" | "ribbon" | "scarf" | "crown";

export const COSTUMES: { key: Costume; name: string }[] = [
  { key: "none", name: "기본" },
  { key: "straw_hat", name: "밀짚모자" },
  { key: "ribbon", name: "리본" },
  { key: "scarf", name: "목도리" },
  { key: "crown", name: "왕관" },
];

/** 사분면별 보조 표정(펫 옆에 뜨는 감정 표식)과 행동(애니메이션 종류) */
export const QUADRANT_BEHAVIOR: Record<
  string,
  { accessory: string; motion: "bounce" | "sway" | "tremble" | "droop" | "breathe" }
> = {
  positive_high: { accessory: "✨", motion: "bounce" },   // 신나서 통통
  positive_low: { accessory: "🌿", motion: "sway" },      // 편안하게 살랑
  negative_high: { accessory: "💦", motion: "tremble" },  // 초조하게 파르르
  negative_low: { accessory: "🫂", motion: "droop" },     // 축 처져 느린 숨
  neutral: { accessory: "…", motion: "breathe" },         // 무던하게 숨쉬기
};
