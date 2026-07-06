# Expo 참고사항

- ⚠️ **네이티브 모듈(react-native-*) 추가 = 개발 빌드 재빌드 필수.**
  JS 리로드로는 네이티브가 안 생겨 부팅 크래시(`TurboModuleRegistry ... could not be found`).
  추가 시: ①require를 try/catch 가드로 감싸 구 빌드에서 기능만 숨기기
  ②`eas build --profile development --platform android` 재빌드 안내.
  (2026-07-06 view-shot 크래시 사례)

- 이 프로젝트는 **Expo SDK 54** 고정이다 (`expo ~54.x`) — Play스토어 Expo Go 최신이
  SDK 54까지만 지원하기 때문. SDK를 올리려면 개발 빌드(EAS)로 전환해야 한다.
- API 확인은 https://docs.expo.dev/versions/v54.0.0/ 기준으로.
- expo-notifications는 로컬 알림만 사용한다 (원격 푸시는 Expo Go에서 제거됨 —
  lib/notifications.ts의 LogBox 주석 참고).
