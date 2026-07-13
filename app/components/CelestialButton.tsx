/**
 * 하늘의 해/달 — 체크인 버튼 (집=설정과 같은 문법: 세계의 일부가 UI).
 * 아침·낮 = 해 ☀️ / 저녁·밤 = 달 🌙. 은은하게 숨쉬며 "눌러줘"를 암시.
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path } from "react-native-svg";
import { useWorldTouch } from "./ForestButtons";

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
  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={12} style={s.wrap}>
      <Animated.View
        style={{
          transform: [
            { scale: Animated.multiply(t.scale, glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] })) },
          ],
        }}
      >
        <Svg width={size} height={size} viewBox="0 0 64 64">
          {night ? (
            <G>
              {/* 달 — 크레이터 있는 보름달 */}
              <Circle cx={32} cy={32} r={17} fill="#F3EBC9" opacity={0.35} />
              <Circle cx={32} cy={32} r={14} fill="#F3EBC9" />
              <Circle cx={27} cy={28} r={2.6} fill="#E3D9AC" opacity={0.8} />
              <Circle cx={37} cy={35} r={1.8} fill="#E3D9AC" opacity={0.8} />
              <Circle cx={33} cy={24} r={1.2} fill="#E3D9AC" opacity={0.7} />
            </G>
          ) : (
            <G transform="translate(3.84, 3.84) scale(0.88)">
              {/* 해 — 광선 달린 태양 (광선 때문에 달보다 커 보여 12% 축소, 터치 영역은 그대로) */}
              <Circle cx={32} cy={32} r={17} fill="#FFD66B" opacity={0.3} />
              <Circle cx={32} cy={32} r={12} fill="#FFD66B" stroke="#F0B429" strokeWidth={1.5} />
              <G stroke="#F0B429" strokeWidth={2.4} strokeLinecap="round">
                <Line x1={32} y1={9} x2={32} y2={14} />
                <Line x1={32} y1={50} x2={32} y2={55} />
                <Line x1={9} y1={32} x2={14} y2={32} />
                <Line x1={50} y1={32} x2={55} y2={32} />
                <Line x1={15.7} y1={15.7} x2={19.2} y2={19.2} />
                <Line x1={44.8} y1={44.8} x2={48.3} y2={48.3} />
                <Line x1={15.7} y1={48.3} x2={19.2} y2={44.8} />
                <Line x1={44.8} y1={19.2} x2={48.3} y2={15.7} />
              </G>
              {/* 웃는 눈 */}
              <Path d="M27,31 Q28.5,29.5 30,31" stroke="#C98A1F" strokeWidth={1.4} fill="none" strokeLinecap="round" />
              <Path d="M34,31 Q35.5,29.5 37,31" stroke="#C98A1F" strokeWidth={1.4} fill="none" strokeLinecap="round" />
            </G>
          )}
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center" },
  labelPill: {
    backgroundColor: "#ffffffd8",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginTop: -4,
  },
  label: { fontSize: 12.5, fontWeight: "700", color: "#6b6259" },
});
