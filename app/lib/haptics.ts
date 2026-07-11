/**
 * 햅틱 — 가드된 래퍼 (AGENTS.md: 네이티브 모듈은 try/catch 가드 필수).
 * 구 개발빌드(모듈 없음)·웹에선 조용히 무시된다. v4 빌드부터 실제 진동.
 *
 * 사용 원칙(레퍼런스_분석): 아껴 쓰는 게 품질 —
 *   쓰다듬기 light · 부화/성장 success · 체크인 완료 light · 숨쉬기 페이스 tick.
 */
import { Platform } from "react-native";

let H: typeof import("expo-haptics") | null = null;
try {
  if (Platform.OS !== "web") {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    H = require("expo-haptics");
  }
} catch {
  H = null; // 구 빌드 — 기능만 조용히 비활성
}

export const haptic = {
  light() {
    H?.impactAsync(H.ImpactFeedbackStyle.Light).catch(() => {});
  },
  success() {
    H?.notificationAsync(H.NotificationFeedbackType.Success).catch(() => {});
  },
  tick() {
    H?.selectionAsync().catch(() => {});
  },
};
