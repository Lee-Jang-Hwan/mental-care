/**
 * 소셜 로그인 브랜드 심볼 — 각 사 브랜드 가이드 색상 준수.
 *  카카오: 검정 말풍선 on #FEE500 / 네이버: 흰 N on #03C75A
 *  구글: 4색 G on 흰 버튼 / 페이스북: 흰 f on #1877F2
 */
import Svg, { Path } from "react-native-svg";

export function KakaoLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12,3C6.48,3,2,6.54,2,10.9c0,2.8,1.86,5.26,4.66,6.65l-0.95,3.51c-0.08,0.31,0.27,0.56,0.54,0.38l4.18-2.76c0.51,0.05,1.03,0.08,1.57,0.08c5.52,0,10-3.54,10-7.86S17.52,3,12,3z"
        fill="#191919"
      />
    </Svg>
  );
}

export function NaverLogo({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M16.27,12.85L7.38,0H0v24h7.73V11.15L16.62,24H24V0h-7.73V12.85z" fill="#FFFFFF" />
    </Svg>
  );
}

export function GoogleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M23.49,12.27c0-0.79-0.07-1.54-0.2-2.27H12v4.51h6.47c-0.29,1.48-1.14,2.73-2.4,3.58v3h3.86C22.19,19.01,23.49,15.93,23.49,12.27z"
        fill="#4285F4"
      />
      <Path
        d="M12,24c3.24,0,5.95-1.08,7.93-2.91l-3.86-3c-1.08,0.72-2.45,1.16-4.07,1.16c-3.13,0-5.78-2.11-6.73-4.96H1.29v3.09C3.26,21.3,7.31,24,12,24z"
        fill="#34A853"
      />
      <Path
        d="M5.27,14.29C5.02,13.57,4.89,12.8,4.89,12s0.14-1.57,0.38-2.29V6.62H1.29C0.47,8.24,0,10.06,0,12s0.47,3.76,1.29,5.38L5.27,14.29z"
        fill="#FBBC05"
      />
      <Path
        d="M12,4.75c1.77,0,3.35,0.61,4.6,1.8l3.42-3.42C17.95,1.19,15.24,0,12,0C7.31,0,3.26,2.7,1.29,6.62l3.98,3.09C6.22,6.86,8.87,4.75,12,4.75z"
        fill="#EA4335"
      />
    </Svg>
  );
}

export function FacebookLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M17,2h-3c-2.76,0-5,2.24-5,5v3H6v4h3v8h4v-8h3l1-4h-4V7c0-0.55,0.45-1,1-1h3V2z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}
