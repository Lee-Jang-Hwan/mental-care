/**
 * 살아있는 펫 아바타 — 감정 사분면에 따라 행동이 달라진다.
 *  bounce(통통) / sway(살랑) / tremble(파르르) / droop(축 처짐+느린 숨) / breathe(숨쉬기)
 * 강도(1~5)가 클수록 움직임이 커진다.
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { QUADRANT_BEHAVIOR, speciesEmoji } from "../lib/pets";

interface Props {
  species: string;
  quadrant: string;
  intensity?: number;
  size?: number;      // 이모지 폰트 크기
  bg?: string;        // 원형 배경색
}

export default function PetAvatar({
  species,
  quadrant,
  intensity = 3,
  size = 72,
  bg = "#f0e8d8",
}: Props) {
  const behavior = QUADRANT_BEHAVIOR[quadrant] ?? QUADRANT_BEHAVIOR.neutral;
  const translateY = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const k = 0.6 + intensity * 0.2; // 강도 → 움직임 크기 배율
    translateY.setValue(0);
    translateX.setValue(0);
    rotate.setValue(0);
    scale.setValue(1);

    let anim: Animated.CompositeAnimation;
    switch (behavior.motion) {
      case "bounce":
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(translateY, {
              toValue: -10 * k, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true,
            }),
            Animated.timing(translateY, {
              toValue: 0, duration: 280, easing: Easing.bounce, useNativeDriver: true,
            }),
            Animated.delay(350),
          ]),
        );
        break;
      case "sway":
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(rotate, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(rotate, { toValue: -1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        break;
      case "tremble":
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(translateX, { toValue: 2.5 * k, duration: 60, useNativeDriver: true }),
            Animated.timing(translateX, { toValue: -2.5 * k, duration: 60, useNativeDriver: true }),
            Animated.timing(translateX, { toValue: 0, duration: 60, useNativeDriver: true }),
            Animated.delay(500),
          ]),
        );
        break;
      case "droop":
        translateY.setValue(6); // 살짝 가라앉은 자세
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(scale, { toValue: 0.97, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(scale, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        break;
      default: // breathe
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(scale, { toValue: 1.03, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(scale, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
    }
    anim.start();
    return () => anim.stop();
  }, [behavior.motion, intensity, rotate, scale, translateX, translateY]);

  const spin = rotate.interpolate({
    inputRange: [-1, 1],
    outputRange: ["-5deg", "5deg"],
  });
  const circle = size * 2.1;

  return (
    <View style={[s.wrap, { width: circle, height: circle, borderRadius: circle / 2, backgroundColor: bg }]}>
      <Animated.Text
        style={{
          fontSize: size,
          transform: [{ translateY }, { translateX }, { rotate: spin }, { scale }],
        }}
      >
        {speciesEmoji(species)}
      </Animated.Text>
      <Text style={[s.accessory, { fontSize: size * 0.34 }]}>{behavior.accessory}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center" },
  accessory: { position: "absolute", top: "16%", right: "14%" },
});
