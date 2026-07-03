/** 감정 스티커 — 캘린더 날짜 칸에 붙는 동그란 얼굴 (사분면 색 + 표정). */
import Svg, { Circle, Path } from "react-native-svg";

export const QUAD_COLORS: Record<string, string> = {
  positive_high: "#F2C14E",
  positive_low: "#93C68B",
  negative_high: "#C69BD8",
  negative_low: "#8AA8C8",
  neutral: "#C2BBAE",
};

const DARK = "#4F463C";

export default function EmotionSticker({
  quadrant,
  size = 34,
  intensity = 3,
}: {
  quadrant: string;
  size?: number;
  intensity?: number;
}) {
  const color = QUAD_COLORS[quadrant] ?? QUAD_COLORS.neutral;
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={18} fill={color} />
      {/* 강도 4~5는 진한 테두리로 */}
      {intensity >= 4 && (
        <Circle cx={20} cy={20} r={18} fill="none" stroke={DARK} strokeWidth={1.6} opacity={0.35} />
      )}
      {quadrant === "positive_high" && (
        <>
          <Path d="M11,18 Q14,14 17,18" stroke={DARK} strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <Path d="M23,18 Q26,14 29,18" stroke={DARK} strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <Path d="M13,24 Q20,31 27,24" stroke={DARK} strokeWidth={2.2} fill="none" strokeLinecap="round" />
        </>
      )}
      {quadrant === "positive_low" && (
        <>
          <Path d="M11,17 Q14,20 17,17" stroke={DARK} strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <Path d="M23,17 Q26,20 29,17" stroke={DARK} strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <Path d="M15,25 Q20,29 25,25" stroke={DARK} strokeWidth={2} fill="none" strokeLinecap="round" />
        </>
      )}
      {quadrant === "negative_high" && (
        <>
          <Circle cx={14} cy={17} r={2.6} fill={DARK} />
          <Circle cx={26} cy={17} r={2.6} fill={DARK} />
          <Path d="M13,26 Q16,23 20,26 Q24,29 27,26" stroke={DARK} strokeWidth={2} fill="none" strokeLinecap="round" />
        </>
      )}
      {quadrant === "negative_low" && (
        <>
          <Path d="M11,18 L17,18" stroke={DARK} strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M23,18 L29,18" stroke={DARK} strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M15,27 Q20,24 25,27" stroke={DARK} strokeWidth={2} fill="none" strokeLinecap="round" />
        </>
      )}
      {(quadrant === "neutral" || !QUAD_COLORS[quadrant]) && (
        <>
          <Circle cx={14} cy={17} r={2.2} fill={DARK} />
          <Circle cx={26} cy={17} r={2.2} fill={DARK} />
          <Path d="M15,26 L25,26" stroke={DARK} strokeWidth={2} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}
