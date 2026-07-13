/**
 * 사진 선택 — 가드된 래퍼 (AGENTS.md: 네이티브 모듈은 try/catch 가드 필수).
 * 구 개발빌드(모듈 없음)·웹에선 available=false로 기능만 조용히 숨긴다.
 * ⚠️ expo-image-picker는 네이티브 모듈 — v6 빌드부터 실제 동작.
 *
 * 프라이버시: exif:false로 요청하고, 서버도 재인코딩으로 EXIF(위치)를 제거한다.
 */
import { Platform } from "react-native";

let Picker: typeof import("expo-image-picker") | null = null;
try {
  if (Platform.OS !== "web") {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    Picker = require("expo-image-picker");
  }
} catch {
  Picker = null; // 구 빌드 — 기능만 조용히 비활성
}

export const photoPicker = {
  available: !!Picker,

  /** 갤러리에서 한 장 고르기. 취소·미지원이면 null. */
  async pick(): Promise<string | null> {
    if (!Picker) return null;
    try {
      const res = await Picker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.8,
        exif: false,
      });
      if (res.canceled || !res.assets?.length) return null;
      return res.assets[0].uri;
    } catch {
      return null;
    }
  },
};
