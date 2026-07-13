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

// 라운드 — 카드 20 / 바텀시트 28 / 칩·입력 14 / 버튼은 전부 pill (레퍼런스_분석_무디 §5)
export const radius = { card: 20, sheet: 28, chip: 14, bubble: 20, input: 14, pill: 999 };

/** 타입 스케일 7단 — 반 포인트 산개 금지, 이 슬롯만 사용. `...type.body`로 스프레드. */
export const type = {
  display: { fontSize: 26, fontWeight: "800", lineHeight: 34 },   // 화면 타이틀
  title:   { fontSize: 20, fontWeight: "800", lineHeight: 28 },   // 모달·카드 타이틀
  section: { fontSize: 16, fontWeight: "700", lineHeight: 22 },   // 섹션 헤더
  body:    { fontSize: 15, fontWeight: "400", lineHeight: 23 },   // 본문·말풍선
  sub:     { fontSize: 13.5, fontWeight: "400", lineHeight: 19 }, // 보조 설명
  caption: { fontSize: 12, fontWeight: "600", lineHeight: 16 },   // 칩·라벨
  tiny:    { fontSize: 11, fontWeight: "600", lineHeight: 14 },   // 뱃지·미세 라벨
} as const;

/** 간격 스케일 (4pt 그리드) — 화면 가장자리 20, 카드 패딩 20, 요소 갭 12. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

/** CTA 버튼 공통 — 풀폭 pill, 높이 52 (레퍼런스: 위계가 무자비하게 명확할 것). */
export const cta = {
  height: 52,
  borderRadius: 999,
  alignItems: "center" as const,
  justifyContent: "center" as const,
};

/** 시간대별 분위기 — 숲의 하늘·나무·잔디 색과 인사말이 하루의 리듬을 따라간다. */
export function timeTheme(hour = new Date().getHours()) {
  if (hour >= 5 && hour < 11) {
    return {
      bg: "#FBF7EC", tint: "#F6E9C9", period: "morning" as const, greeting: "좋은 아침이야", emoji: "☀️",
      skyTop: "#BEE0EE", skyBottom: "#EAF4E4", treeFar: "#9DC3A0", treeNear: "#5F9268",
      trunk: "#8A6A4E", grass: "#8FBF7E", grassDark: "#79AC6C", night: false,
    };
  }
  if (hour >= 11 && hour < 17) {
    return {
      bg: "#FAF5E8", tint: "#F3E7CD", period: "day" as const, greeting: "오후도 잘 보내고 있어?", emoji: "🌤️",
      skyTop: "#A5D4EF", skyBottom: "#DFF0DC", treeFar: "#8FBC90", treeNear: "#548A5D",
      trunk: "#85664B", grass: "#84B873", grassDark: "#6FA563", night: false,
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      bg: "#F9F0E4", tint: "#F4DFC4", period: "evening" as const, greeting: "오늘도 무사히 저녁이네", emoji: "🌇",
      skyTop: "#EFB98A", skyBottom: "#F6E2C2", treeFar: "#A08F72", treeNear: "#6C7A52",
      trunk: "#7A5A42", grass: "#95A468", grassDark: "#828F58", night: false,
    };
  }
  return {
    bg: "#F0EDF3", tint: "#E2DCEA", period: "night" as const, greeting: "포근한 밤이야", emoji: "🌙",
    skyTop: "#2E3450", skyBottom: "#59618B", treeFar: "#3D4A55", treeNear: "#2E4038",
    trunk: "#41372E", grass: "#48604F", grassDark: "#3B5243", night: true,
  };
}

export const shadow = {
  shadowColor: "#8a7a5c",
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};

/** 그림자 2단 — sm(칩·작은 요소) / md(카드·시트). 기존 shadow는 md와 동일. */
export const shadows = {
  sm: {
    shadowColor: "#8a7a5c",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  md: shadow,
};
