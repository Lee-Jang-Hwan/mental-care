/**
 * 하늘의 해/달 — 체크인 버튼 (집=설정과 같은 문법: 세계의 일부가 UI).
 * 아침·낮 = 해 ☀️ / 저녁·밤 = 달 🌙. 은은하게 숨쉬며 "눌러줘"를 암시.
 * 2026-07-14부터 수채 일러스트 PNG (AI 시안 컷팅).
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, Image, Pressable, StyleSheet } from "react-native";
import { useWorldTouch } from "./ForestButtons";

const SUN = require("../assets/forest/obj/sun.png");   // 535×511
const MOON = require("../assets/forest/obj/moon.png"); // 414×477

export default function CelestialButton({
  night,
  checkedIn,
  onPress,
  size = 64,
}: {
  night: boolean;
  checkedIn: boolean;
  onPress: () => void;
  size?: number;
}) {
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [glow]);

  const t = useWorldTouch(false);
  // 해는 광선 포함이라 원반이 작아 보이고, 달은 꽉 찬 원반 — 달을 25% 줄여 균형
  const dims = night
    ? { width: size * 0.6, height: size * 0.7 }
    : { width: size * 0.92, height: size * 0.88 };
  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={12} style={s.wrap}>
      <Animated.View
        style={{
          transform: [
            { scale: Animated.multiply(t.scale, glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] })) },
          ],
        }}
      >
        <Image source={night ? MOON : SUN} style={dims} resizeMode="contain" />
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center" },
});
