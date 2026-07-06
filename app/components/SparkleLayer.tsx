/**
 * 반짝임 — 활기찬 날, 별이 실제로 깜빡인다 (네이티브 드라이버 opacity 루프, 부하 ≈ 0).
 * 과하지 않게: 4개, 느린 주기, 서로 어긋난 박자.
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

// 위치: 해(좌상)·인사말(우상)·도토리(우측 나무)를 피한 중간 하늘 띠
const SPARKLES = [
  { x: "30%", y: "30%", size: 22, duration: 2200, delay: 0 },
  { x: "55%", y: "24%", size: 17, duration: 2600, delay: 700 },
  { x: "72%", y: "35%", size: 15, duration: 2000, delay: 1300 },
  { x: "42%", y: "41%", size: 13, duration: 2400, delay: 400 },
] as const;

function Sparkle({ size, duration, delay }: { size: number; duration: number; delay: number }) {
  const twinkle = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(twinkle, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(twinkle, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [twinkle, duration, delay]);

  return (
    <Animated.View
      style={{
        opacity: twinkle.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }),
        transform: [{ scale: twinkle.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.1] }) }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 20 20">
        <Path
          d="M10,1 L11.8,8.2 L19,10 L11.8,11.8 L10,19 L8.2,11.8 L1,10 L8.2,8.2 Z"
          fill="#FFD34D"
        />
      </Svg>
    </Animated.View>
  );
}

export default function SparkleLayer() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 1 }]}>
      {SPARKLES.map((sp, i) => (
        <View key={i} style={{ position: "absolute", left: sp.x, top: sp.y }}>
          <Sparkle size={sp.size} duration={sp.duration} delay={sp.delay} />
        </View>
      ))}
    </View>
  );
}
