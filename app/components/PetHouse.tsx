/** 숲 속 펫의 집 — 터치하면 설정이 열린다 (⚙️ 아이콘 대체). */
import { Pressable, StyleSheet, Text } from "react-native";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";

export default function PetHouse({
  size = 86,
  onPress,
}: {
  size?: number;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={s.wrap}>
      <Svg width={size} height={size * 0.95} viewBox="0 0 100 95">
        {/* 바닥 그림자 */}
        <Ellipse cx={50} cy={90} rx={34} ry={5} fill="#00000022" />
        {/* 몸체 — 통나무 오두막 */}
        <Rect x={18} y={42} width={64} height={46} rx={9} fill="#C9A47E" />
        <Rect x={18} y={54} width={64} height={3} rx={1.5} fill="#B8926A" opacity={0.6} />
        <Rect x={18} y={66} width={64} height={3} rx={1.5} fill="#B8926A" opacity={0.6} />
        {/* 지붕 — 밀짚 느낌 */}
        <Path d="M50,8 L90,48 Q92,52 87,52 L13,52 Q8,52 10,48 Z" fill="#E3B96A" />
        <Path d="M50,8 L90,48 Q92,52 87,52 L78,52 L50,20 Z" fill="#D9AC55" opacity={0.7} />
        {/* 굴뚝 */}
        <Rect x={66} y={16} width={9} height={16} rx={2} fill="#A98467" />
        {/* 문 — 둥근 아치 */}
        <Path d="M39,88 L39,66 Q39,54 50,54 Q61,54 61,66 L61,88 Z" fill="#7A5A42" />
        <Circle cx={56} cy={72} r={1.8} fill="#E3B96A" />
        {/* 창문 */}
        <Circle cx={28} cy={62} r={5.5} fill="#FBF3DC" stroke="#A98467" strokeWidth={1.5} />
        <Path d="M22.5,62 L33.5,62 M28,56.5 L28,67.5" stroke="#A98467" strokeWidth={1.2} />
        {/* 문패 */}
        <Rect x={44} y={44} width={12} height={6} rx={3} fill="#FBF3DC" opacity={0.9} />
      </Svg>
      <Text style={s.hint}>우리 집</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center" },
  hint: {
    fontSize: 10.5,
    color: "#ffffffd9",
    textShadowColor: "#00000044",
    textShadowRadius: 3,
    marginTop: -2,
  },
});
