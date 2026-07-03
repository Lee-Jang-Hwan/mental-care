/**
 * 숲 씬 — 홈의 풀스크린 배경. 시간대에 따라 하늘·나무·잔디 색이 변한다.
 * viewBox 100×100 (stretch) — 하늘(0~62) / 먼 숲(48~66) / 좌우 큰 나무 / 잔디(62~100)
 */
import { StyleSheet } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { timeTheme } from "../lib/theme";

export default function ForestScene({ t }: { t: ReturnType<typeof timeTheme> }) {
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={t.skyTop} />
          <Stop offset="1" stopColor={t.skyBottom} />
        </LinearGradient>
        <LinearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={t.grass} />
          <Stop offset="1" stopColor={t.grassDark} />
        </LinearGradient>
      </Defs>

      {/* 하늘 */}
      <Rect x={0} y={0} width={100} height={70} fill="url(#sky)" />

      {/* 밤하늘 별 / 낮 구름 */}
      {t.night ? (
        <G>
          <Circle cx={18} cy={12} r={0.7} fill="#EDEAF7" opacity={0.9} />
          <Circle cx={34} cy={7} r={0.5} fill="#EDEAF7" opacity={0.7} />
          <Circle cx={55} cy={14} r={0.6} fill="#EDEAF7" opacity={0.8} />
          <Circle cx={74} cy={6} r={0.5} fill="#EDEAF7" opacity={0.7} />
          <Circle cx={87} cy={16} r={0.7} fill="#EDEAF7" opacity={0.9} />
          <Circle cx={63} cy={24} r={0.4} fill="#EDEAF7" opacity={0.6} />
          <Path d="M78,10 A5,5 0 1,1 73,4 A4,4 0 0,0 78,10 Z" fill="#F3EBC9" opacity={0.95} />
        </G>
      ) : (
        <G opacity={0.85}>
          <Ellipse cx={24} cy={13} rx={9} ry={3.2} fill="#ffffff" opacity={0.8} />
          <Ellipse cx={30} cy={11} rx={6} ry={2.6} fill="#ffffff" opacity={0.7} />
          <Ellipse cx={72} cy={20} rx={8} ry={2.8} fill="#ffffff" opacity={0.6} />
        </G>
      )}

      {/* 먼 숲 라인 */}
      <Path
        d="M0,62 Q6,50 13,58 Q19,46 27,56 Q33,48 40,57 Q48,45 56,56 Q62,48 70,57 Q78,46 86,56 Q92,50 100,60 L100,72 L0,72 Z"
        fill={t.treeFar}
        opacity={0.75}
      />

      {/* 왼쪽 큰 나무 */}
      <Rect x={7} y={42} width={4.5} height={26} rx={2} fill={t.trunk} />
      <Circle cx={9} cy={34} r={13} fill={t.treeNear} />
      <Circle cx={17} cy={40} r={9} fill={t.treeNear} opacity={0.92} />
      <Circle cx={2} cy={41} r={8} fill={t.treeNear} opacity={0.92} />

      {/* 오른쪽 큰 나무 */}
      <Rect x={88} y={40} width={4.8} height={28} rx={2} fill={t.trunk} />
      <Circle cx={90} cy={31} r={14} fill={t.treeNear} />
      <Circle cx={81} cy={38} r={9} fill={t.treeNear} opacity={0.92} />
      <Circle cx={98} cy={39} r={9} fill={t.treeNear} opacity={0.92} />

      {/* 잔디 언덕 */}
      <Path d="M0,66 Q25,60 50,64 Q75,68 100,63 L100,100 L0,100 Z" fill="url(#grass)" />

      {/* 잔디 디테일 — 풀 몇 포기와 밝은 자리 */}
      <Ellipse cx={50} cy={88} rx={26} ry={7} fill="#ffffff" opacity={t.night ? 0.05 : 0.14} />
      <G stroke={t.grassDark} strokeWidth={0.7} strokeLinecap="round" opacity={0.8}>
        <Path d="M20,80 Q20.5,77 21.5,76" fill="none" />
        <Path d="M22,80 Q22.5,77.5 24,77" fill="none" />
        <Path d="M76,84 Q76.5,81 77.5,80" fill="none" />
        <Path d="M78,84 Q78.5,81.5 80,81" fill="none" />
        <Path d="M35,92 Q35.5,89 36.5,88" fill="none" />
        <Path d="M64,93 Q64.5,90 65.5,89" fill="none" />
      </G>
      {/* 꽃 (낮에만) */}
      {!t.night && (
        <G>
          <Circle cx={27} cy={83} r={1.1} fill="#F2A9B8" />
          <Circle cx={71} cy={87} r={1.1} fill="#F5D76E" />
        </G>
      )}
    </Svg>
  );
}
