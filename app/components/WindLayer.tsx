/**
 * 지나가는 바람 — 긴장(negative_high)의 날씨. 잎사귀가 흩날리고 바람 스트릭이 흐른다.
 * RainLayer와 같은 네이티브 드라이버 타일 루프 (가로 방향) — GPU, 부하 거의 0.
 * 케어 톤: 위협(먹구름·번개)이 아니라 '지나가는 바람' — 함께 숨쉬기 제안과 이어진다.
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Ellipse, G, Path } from "react-native-svg";

// 잎사귀·바람 스트릭 배치 (viewBox 100×100, 화면 상반부 위주)
const LEAVES = [
  { x: 6, y: 12, r: 30, s: 1.0 }, { x: 30, y: 24, r: -20, s: 0.8 },
  { x: 52, y: 9, r: 60, s: 0.9 }, { x: 74, y: 30, r: 10, s: 1.1 },
  { x: 90, y: 16, r: -45, s: 0.7 }, { x: 18, y: 42, r: 80, s: 0.9 },
  { x: 62, y: 47, r: -60, s: 0.8 }, { x: 40, y: 36, r: 25, s: 0.7 },
];
const STREAKS = [
  "M2,18 Q12,15 22,18 Q30,20 38,17",
  "M46,32 Q56,29 66,32 Q73,34 81,31",
  "M14,52 Q24,49 34,52",
  "M60,10 Q70,7 80,10",
];

function WindTile({ w, h }: { w: number; h: number }) {
  return (
    <Svg width={w} height={h} viewBox="0 0 100 100" preserveAspectRatio="none">
      <G>
        {STREAKS.map((d, i) => (
          <Path key={i} d={d} stroke="#FFFFFF" strokeWidth={0.55} fill="none" strokeLinecap="round" opacity={0.55} />
        ))}
        {LEAVES.map((l, i) => (
          <G key={i} transform={`translate(${l.x}, ${l.y}) rotate(${l.r}) scale(${l.s})`}>
            {/* 작은 잎 — 수채 톤 초록 */}
            <Ellipse cx={0} cy={0} rx={1.5} ry={0.8} fill={i % 3 === 0 ? "#8FBF7E" : "#A9C98A"} opacity={0.9} />
            <Path d="M-1.4,0 Q0,-0.1 1.4,0" stroke="#6FA05A" strokeWidth={0.18} fill="none" opacity={0.8} />
          </G>
        ))}
      </G>
    </Svg>
  );
}

export default function WindLayer() {
  const drift = useRef(new Animated.Value(0)).current;   // 좌→우 흐름
  const bob = useRef(new Animated.Value(0)).current;      // 위아래 일렁임
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    const a1 = Animated.loop(
      Animated.timing(drift, { toValue: 1, duration: 3800, easing: Easing.linear, useNativeDriver: true }),
    );
    const a2 = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    a1.start();
    a2.start();
    return () => {
      a1.stop();
      a2.stop();
    };
  }, [drift, bob]);

  const translateX = drift.interpolate({ inputRange: [0, 1], outputRange: [0, width] });
  const translateY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -9] });

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 1, overflow: "hidden" }]}>
      <Animated.View
        style={{
          position: "absolute",
          top: 0,
          left: -width,
          width: width * 2,
          height,
          flexDirection: "row",
          transform: [{ translateX }, { translateY }],
        }}
      >
        <WindTile w={width} h={height} />
        <WindTile w={width} h={height} />
      </Animated.View>
    </View>
  );
}
