/**
 * 떨어지는 보슬비 — 네이티브 드라이버 translateY 루프 (GPU, 부하 거의 0).
 * 타일 2장을 세로로 이어붙여 무한 낙하. 바람 느낌으로 살짝 기울임.
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Line } from "react-native-svg";

// 빗방울 위치 (viewBox 100×100) — 성기게, 보슬비답게
const DROPS = [
  { x: 8, y: 4 }, { x: 22, y: 14 }, { x: 35, y: 2 }, { x: 47, y: 18 },
  { x: 58, y: 7 }, { x: 71, y: 15 }, { x: 84, y: 4 }, { x: 94, y: 12 },
  { x: 15, y: 34 }, { x: 29, y: 44 }, { x: 43, y: 37 }, { x: 55, y: 48 },
  { x: 68, y: 40 }, { x: 80, y: 47 }, { x: 92, y: 36 }, { x: 5, y: 52 },
  { x: 38, y: 60 }, { x: 62, y: 66 }, { x: 18, y: 70 }, { x: 88, y: 63 },
  { x: 50, y: 78 }, { x: 27, y: 86 }, { x: 74, y: 84 }, { x: 10, y: 92 },
];

function RainTile({ h }: { h: number }) {
  return (
    <Svg width="100%" height={h} viewBox="0 0 100 100" preserveAspectRatio="none">
      {DROPS.map((d, i) => (
        <Line
          key={i}
          x1={d.x}
          y1={d.y}
          x2={d.x - 0.7}
          y2={d.y + 3.2}
          stroke="#5E7A9E"
          strokeWidth={0.5}
          strokeLinecap="round"
          opacity={i % 3 === 0 ? 0.75 : 0.5}
        />
      ))}
    </Svg>
  );
}

export default function RainLayer() {
  const fall = useRef(new Animated.Value(0)).current;
  const { height } = useWindowDimensions();

  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(fall, {
        toValue: 1,
        duration: 2400, // 보슬보슬 — 폭우 아님
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [fall]);

  const translateY = fall.interpolate({ inputRange: [0, 1], outputRange: [0, height] });

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 1, overflow: "hidden" }]}>
      <Animated.View
        style={{
          position: "absolute",
          top: -height,
          left: 0,
          right: 0,
          height: height * 2,
          transform: [{ translateY }],
        }}
      >
        <RainTile h={height} />
        <RainTile h={height} />
      </Animated.View>
    </View>
  );
}
