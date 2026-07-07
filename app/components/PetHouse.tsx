/** 숲 속 펫의 집 + 나무 팻말("{펫이름}네 집") — 터치하면 설정이 열린다. */
import { Animated, Pressable, StyleSheet } from "react-native";
import { useWorldTouch } from "./ForestButtons";
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from "react-native-svg";

export default function PetHouse({
  size = 120,
  petName = "토리",
  onPress,
}: {
  size?: number;
  petName?: string;
  onPress: () => void;
}) {
  const short = petName.length > 5 ? petName.slice(0, 4) + "…" : petName;
  const label = `${short}네 집`;
  // 판자(58) 안에서 좌우 여백 ~5씩 확보되도록 글자 수 기준 크기 조절
  const fontSize = label.length > 6 ? 9.5 : label.length > 5 ? 11 : 12;
  const t = useWorldTouch(true, 2200);
  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={10} style={s.wrap}>
      <Animated.View style={{ transform: [{ scale: t.scale }] }}>
      <Svg width={size} height={size * (95 / 162)} viewBox="0 0 162 95">
        {/* ── 나무 팻말 — 낮고 큼직하게, 좌우 여백 있게 ── */}
        <G>
          <Ellipse cx={29} cy={91} rx={18} ry={3.2} fill="#00000018" />
          <Rect x={26} y={74} width={6} height={17} rx={3} fill="#8A6A4E" />
          <Rect x={0} y={50} width={58} height={26} rx={6} fill="#C9A47E" stroke="#8A6A4E" strokeWidth={1.8} />
          <SvgText
            x={29}
            y={67.5}
            textAnchor="middle"
            fontSize={fontSize}
            fontWeight="bold"
            fill="#4A3A2A"
          >
            {label}
          </SvgText>
        </G>

        {/* ── 오두막 ── */}
        <G x={62}>
          <Ellipse cx={50} cy={90} rx={34} ry={5} fill="#00000022" />
          <Rect x={18} y={42} width={64} height={46} rx={9} fill="#C9A47E" />
          <Rect x={18} y={54} width={64} height={3} rx={1.5} fill="#B8926A" opacity={0.6} />
          <Rect x={18} y={66} width={64} height={3} rx={1.5} fill="#B8926A" opacity={0.6} />
          <Path d="M50,8 L90,48 Q92,52 87,52 L13,52 Q8,52 10,48 Z" fill="#E3B96A" />
          <Path d="M50,8 L90,48 Q92,52 87,52 L78,52 L50,20 Z" fill="#D9AC55" opacity={0.7} />
          <Rect x={66} y={16} width={9} height={16} rx={2} fill="#A98467" />
          <Path d="M39,88 L39,66 Q39,54 50,54 Q61,54 61,66 L61,88 Z" fill="#7A5A42" />
          <Circle cx={56} cy={72} r={1.8} fill="#E3B96A" />
          <Circle cx={28} cy={62} r={5.5} fill="#FBF3DC" stroke="#A98467" strokeWidth={1.5} />
          <Path d="M22.5,62 L33.5,62 M28,56.5 L28,67.5" stroke="#A98467" strokeWidth={1.2} />
        </G>
      </Svg>
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center" },
});
