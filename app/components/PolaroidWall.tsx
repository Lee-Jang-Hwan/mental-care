/**
 * 숲 폴라로이드 (P2 #2) — 사용자가 직접 골라 건 기억이 나무 사이에 걸린다.
 * 사진이 있으면 사진, 없으면 감정 라벨+날짜의 일러스트 폴라로이드 (둘 다 성립).
 * 탭하면 그날의 기억 카드가 열린다 (기억 오브젝트 툴팁의 확장판).
 */
import { Pressable, StyleSheet, Text, View } from "react-native";
import { photoSource, Polaroid } from "../lib/api";
import AuthImage from "./AuthImage";
import { QUAD_COLORS } from "./EmotionSticker";

// 나무 사이 하늘 영역의 걸이 자리 (화면 %) — 해/달(좌상)·도토리(우상)·인사말 필을 피한 높이
const HANG_SPOTS = [
  { x: 27, y: 16, rot: "-6deg" },
  { x: 48, y: 20, rot: "3deg" },
  { x: 69, y: 15, rot: "-2deg" },
];

// 감정 라벨 → 파스텔 배경 (사진 없는 폴라로이드의 속지)
const EMOTION_TINT: Record<string, string> = {
  신남: QUAD_COLORS.positive_high, 설렘: QUAD_COLORS.positive_high,
  뿌듯: QUAD_COLORS.positive_high, 자신감: QUAD_COLORS.positive_high,
  편안: QUAD_COLORS.positive_low, 감사: QUAD_COLORS.positive_low,
  잔잔: QUAD_COLORS.positive_low, 나른: QUAD_COLORS.positive_low,
};

export default function PolaroidWall({
  polaroids,
  onOpen,
}: {
  polaroids: Polaroid[];
  onOpen: (p: Polaroid) => void;
}) {
  if (polaroids.length === 0) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {polaroids.slice(0, HANG_SPOTS.length).map((p, i) => {
        const spot = HANG_SPOTS[i];
        return (
          <Pressable
            key={p.id}
            onPress={() => onOpen(p)}
            style={[
              s.frame,
              { left: `${spot.x}%`, top: `${spot.y}%`, transform: [{ rotate: spot.rot }] },
            ]}
          >
            <View style={s.pin} />
            {p.photo_id ? (
              <AuthImage source={photoSource(p.photo_id)} style={s.photo} />
            ) : (
              <View style={[s.photo, s.blank, { backgroundColor: EMOTION_TINT[p.emotion ?? ""] ?? "#EFE6D2" }]}>
                <Text style={s.blankEmotion}>{p.emotion ?? "🌱"}</Text>
              </View>
            )}
            <Text style={s.date}>{p.date.slice(5, 10).replace("-", ".")}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  frame: {
    position: "absolute",
    width: 58,
    backgroundColor: "#FFFDF6",
    borderRadius: 3,
    padding: 4,
    paddingBottom: 2,
    zIndex: 2,
    shadowColor: "#3A2E1E",
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  pin: {
    position: "absolute",
    top: -4,
    alignSelf: "center",
    left: 25,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#C9A86A",
    zIndex: 1,
  },
  photo: { width: 50, height: 46, borderRadius: 2 },
  blank: { alignItems: "center", justifyContent: "center" },
  blankEmotion: { fontSize: 11, fontWeight: "700", color: "#6B5B44" },
  date: { fontSize: 8.5, color: "#9A8B72", textAlign: "center", paddingVertical: 2 },
});
