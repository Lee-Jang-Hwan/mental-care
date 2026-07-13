/**
 * 인증 사진 이미지 — 서버 사진(GET /checkin/photo/*)은 Authorization 헤더가 필수인데,
 * RN 기본 Image는 Android에서 source.headers를 실어 보내지 않아 401이 난다 (실측).
 * expo-image는 헤더를 지원하므로 그걸 쓰고, 모듈 없는 구 개발빌드에선 RN Image로 폴백
 * (AGENTS.md 가드 원칙 — 사진만 안 뜨고 크래시는 없다).
 */
import { Image as RNImage, ImageStyle, StyleProp } from "react-native";

let ExpoImage: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  ExpoImage = require("expo-image").Image;
} catch {
  ExpoImage = null;
}

export default function AuthImage({
  source,
  style,
}: {
  source: { uri: string; headers?: Record<string, string> };
  style: StyleProp<ImageStyle>;
}) {
  if (ExpoImage) {
    return <ExpoImage source={source} style={style} contentFit="cover" transition={150} />;
  }
  return <RNImage source={source} style={style} />;
}
