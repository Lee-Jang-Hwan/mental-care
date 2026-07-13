/**
 * 여름 나비 — 수채 일러스트 스프라이트 + 부드럽게 떠다니는 애니메이션.
 * 네이티브 드라이버 transform 루프 — 부하 없음. 여름 낮에만.
 */
import { useEffect, useRef } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";

const SPRITES = {
  pink: require("../assets/forest/obj/butterfly-pink.png"),     // 199×192
  yellow: require("../assets/forest/obj/butterfly-yellow.png"), // 201×220
  green: require("../assets/forest/obj/butterfly-green.png"),   // 194×200
};

function FloatingButterfly({
  x,
  y,
  size,
  kind,
  duration,
  delay,
}: {
  x: string;
  y: string;
  size: number;
  kind: keyof typeof SPRITES;
  duration: number;
  delay: number;
}) {
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(drift, { toValue: 1, duration, easing: undefined, useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration, useNativeDriver: true }),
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
      <Image source={SPRITES[kind]} style={{ width: size, height: size }} resizeMode="contain" />
    </Animated.View>
  );
}

export default function Butterflies({ night }: { night: boolean }) {
  const m = new Date().getMonth() + 1;
  const summer = m >= 6 && m <= 8;
  if (!summer || night) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 2 }]}>
      <FloatingButterfly x="30%" y="36%" size={30} kind="yellow" duration={2600} delay={0} />
      <FloatingButterfly x="64%" y="46%" size={23} kind="pink" duration={3200} delay={900} />
      <FloatingButterfly x="46%" y="30%" size={18} kind="green" duration={3600} delay={1700} />
    </View>
  );
}
