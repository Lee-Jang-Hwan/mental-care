/**
 * 여름 나비 — 독립 SVG 스프라이트 (비율 안 찌그러짐) + 부드럽게 떠다니는 애니메이션.
 * 네이티브 드라이버 transform 루프 — 부하 없음. 여름 낮에만.
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path } from "react-native-svg";

function ButterflySprite({ size, hue }: { size: number; hue: "warm" | "cool" }) {
  const [w1, w2] = hue === "warm" ? ["#F5C93E", "#F2A9B8"] : ["#9DC6DE", "#F2A9B8"];
  return (
    <Svg width={size} height={size * 0.85} viewBox="0 0 40 34">
      {/* 더듬이 */}
      <Path d="M18,10 Q15,5 12,3 M22,10 Q25,5 28,3" stroke="#6B5138" strokeWidth={1.2} fill="none" strokeLinecap="round" />
      <Circle cx={12} cy={3} r={1.1} fill="#6B5138" />
      <Circle cx={28} cy={3} r={1.1} fill="#6B5138" />
      {/* 윗날개 */}
      <Path d="M18,16 Q4,4 2,12 Q1,20 16,20 Z" fill={w1} />
      <Path d="M22,16 Q36,4 38,12 Q39,20 24,20 Z" fill={w1} />
      {/* 아랫날개 */}
      <Path d="M18,20 Q6,24 8,29 Q11,33 18,24 Z" fill={w2} />
      <Path d="M22,20 Q34,24 32,29 Q29,33 22,24 Z" fill={w2} />
      {/* 날개 무늬 */}
      <Circle cx={9} cy={13} r={1.8} fill="#ffffff" opacity={0.7} />
      <Circle cx={31} cy={13} r={1.8} fill="#ffffff" opacity={0.7} />
      {/* 몸통 */}
      <Ellipse cx={20} cy={19} rx={2.2} ry={7} fill="#6B5138" />
    </Svg>
  );
}

function FloatingButterfly({
  x,
  y,
  size,
  hue,
  duration,
  delay,
}: {
  x: string;
  y: string;
  size: number;
  hue: "warm" | "cool";
  duration: number;
  delay: number;
}) {
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(drift, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [drift, duration, delay]);

  return (
    <Animated.View
      style={{
        position: "absolute",
        left: x as any,
        top: y as any,
        transform: [
          { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) },
          { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }) },
          { rotate: drift.interpolate({ inputRange: [0, 1], outputRange: ["-8deg", "8deg"] }) },
        ],
      }}
    >
      <ButterflySprite size={size} hue={hue} />
    </Animated.View>
  );
}

export default function Butterflies({ night }: { night: boolean }) {
  const m = new Date().getMonth() + 1;
  const summer = m >= 6 && m <= 8;
  if (!summer || night) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 2 }]}>
      <FloatingButterfly x="30%" y="36%" size={30} hue="warm" duration={2600} delay={0} />
      <FloatingButterfly x="64%" y="46%" size={22} hue="cool" duration={3200} delay={900} />
    </View>
  );
}
