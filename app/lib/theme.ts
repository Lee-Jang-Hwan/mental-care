/**
 * 위미 디자인 토큰 — 무다·무디풍의 편안한 톤.
 * 따뜻한 크림 배경 + 뉴트럴 브라운 텍스트 + 부드러운 파스텔 포인트.
 */
export const colors = {
  bg: "#FAF6EE",          // 따뜻한 크림
  card: "#FFFFFF",
  text: "#4A4238",        // 웜 브라운
  subtext: "#A39A8E",
  line: "#EFE8DC",
  primary: "#4A4238",     // 버튼 = 딥브라운 (차분)
  primaryText: "#FBF7F0",
  accent: "#F0C96C",      // 포인트 옐로우
  chip: "#F3EDE2",
  chipSelected: "#4A4238",
  userBubble: "#F0E3C8",
  petBubble: "#FFFFFF",
  danger: "#C96F4A",
  safetyBg: "#FDF3EA",
  // 감정 사분면 (부드럽게)
  quad: {
    positive_high: "#FBEED3",
    positive_low: "#E9F1E2",
    negative_high: "#F3E6EF",
    negative_low: "#E5ECF2",
    neutral: "#F0EEE9",
  } as Record<string, string>,
};

export const radius = { card: 22, chip: 18, bubble: 20, input: 14 };

export const shadow = {
  shadowColor: "#8a7a5c",
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};
