# Expo 참고사항

- 이 프로젝트는 **Expo SDK 54** 고정이다 (`expo ~54.x`) — Play스토어 Expo Go 최신이
  SDK 54까지만 지원하기 때문. SDK를 올리려면 개발 빌드(EAS)로 전환해야 한다.
- API 확인은 https://docs.expo.dev/versions/v54.0.0/ 기준으로.
- expo-notifications는 로컬 알림만 사용한다 (원격 푸시는 Expo Go에서 제거됨 —
  lib/notifications.ts의 LogBox 주석 참고).
