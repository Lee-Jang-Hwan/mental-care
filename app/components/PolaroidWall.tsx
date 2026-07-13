/**
 * 숲 폴라로이드 (P2 #2) — 사용자가 직접 골라 건 기억이 하늘에 걸린다.
 * 사진이 있으면 사진, 없으면 감정 라벨+날짜의 일러스트 폴라로이드 (둘 다 성립).
 * 탭 → 그날의 기억 카드 / 길게 누르기(0.35초) → 드래그로 위치 이동 (서버 저장).
 * 기본 걸이 자리는 해(좌상)·도토리(우상) 버튼을 피한 높이 — 옮기면 그 자리를 기억한다.
 */
import { useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { photoSource, Polaroid } from "../lib/api";
import { haptic } from "../lib/haptics";
import AuthImage from "./AuthImage";
import { QUAD_COLORS } from "./EmotionSticker";

// 기본 걸이 자리 (화면 %) — 해(≈y5~24%)·도토리(우상) 아래, 나무 사이
const HANG_SPOTS = [
  { x: 26, y: 27, rot: "-6deg" },
  { x: 47, y: 22.5, rot: "3deg" },
  { x: 68, y: 26, rot: "-2deg" },
  { x: 33, y: 35, rot: "4deg" },
  { x: 54, y: 33.5, rot: "-4deg" },
  { x: 75, y: 35, rot: "2deg" },
];

// 감정 라벨 → 파스텔 배경 (사진 없는 폴라로이드의 속지)
const EMOTION_TINT: Record<string, string> = {
  신남: QUAD_COLORS.positive_high, 설렘: QUAD_COLORS.positive_high,
  뿌듯: QUAD_COLORS.positive_high, 자신감: QUAD_COLORS.positive_high,
  편안: QUAD_COLORS.positive_low, 감사: QUAD_COLORS.positive_low,
  잔잔: QUAD_COLORS.positive_low, 나른: QUAD_COLORS.positive_low,
};

const LONG_PRESS_MS = 350;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function HangingPolaroid({
  p,
  spot,
  onOpen,
  onMove,
}: {
  p: Polaroid;
  spot: { x: number; y: number; rot: string };
  onOpen: (p: Polaroid) => void;
  onMove: (id: number, x: number, y: number) => void;
}) {
  const dims = useWindowDimensions();
  // PanResponder는 1회 생성이라 최신 값은 ref로 전달 (stale closure 방지)
  const base = { x: p.x ?? spot.x, y: p.y ?? spot.y };
  const baseRef = useRef(base);
  baseRef.current = base;
  const propsRef = useRef({ p, onOpen, onMove, dims });
  propsRef.current = { p, onOpen, onMove, dims };

  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const modeRef = useRef<"idle" | "pending" | "drag">("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        modeRef.current = "pending";
        timerRef.current = setTimeout(() => {
          modeRef.current = "drag";
          haptic.light();
          dragRef.current = { ...baseRef.current };
          setDrag({ ...baseRef.current });
        }, LONG_PRESS_MS);
      },
      onPanResponderMove: (_, g) => {
        if (modeRef.current === "pending") {
          // 길게 누르기 전에 움직이면 취소 (실수 방지)
          if (Math.abs(g.dx) + Math.abs(g.dy) > 10) {
            if (timerRef.current) clearTimeout(timerRef.current);
            modeRef.current = "idle";
          }
          return;
        }
        if (modeRef.current !== "drag") return;
        const { dims: d } = propsRef.current;
        const nx = clamp(baseRef.current.x + (g.dx / d.width) * 100, 0, 85);
        const ny = clamp(baseRef.current.y + (g.dy / d.height) * 100, 5, 55);
        dragRef.current = { x: nx, y: ny };
        setDrag({ x: nx, y: ny });
      },
      onPanResponderRelease: () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        const { p: cur, onOpen: open, onMove: move } = propsRef.current;
        if (modeRef.current === "drag" && dragRef.current) {
          haptic.tick();
          move(cur.id, dragRef.current.x, dragRef.current.y);
        } else if (modeRef.current === "pending") {
          open(cur); // 짧은 탭 = 기억 카드
        }
        modeRef.current = "idle";
        dragRef.current = null;
        setDrag(null);
      },
      onPanResponderTerminate: () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        modeRef.current = "idle";
        dragRef.current = null;
        setDrag(null);
      },
    }),
  ).current;

  const pos = drag ?? base;
  const lifting = drag !== null;
  return (
    <View
      {...pan.panHandlers}
      style={[
        s.frame,
        {
          left: `${pos.x}%`,
          top: `${pos.y}%`,
          transform: [{ rotate: lifting ? "0deg" : spot.rot }, { scale: lifting ? 1.12 : 1 }],
        },
        lifting && s.lifting,
      ]}
    >
      <View style={s.pin} />
      {p.photo_id ? (
        <AuthImage source={photoSource(p.photo_id)} style={s.photo} />
      ) : (
        <View
          style={[
            s.photo,
            s.blank,
            { backgroundColor: EMOTION_TINT[p.emotion ?? ""] ?? "#EFE6D2" },
          ]}
        >
          <Text style={s.blankEmotion}>{p.emotion ?? "🌱"}</Text>
        </View>
      )}
      <Text style={s.date}>{p.date.slice(5, 10).replace("-", ".")}</Text>
    </View>
  );
}

export default function PolaroidWall({
  polaroids,
  onOpen,
  onMove,
}: {
  polaroids: Polaroid[];
  onOpen: (p: Polaroid) => void;
  onMove: (id: number, x: number, y: number) => void;
}) {
  if (polaroids.length === 0) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {polaroids.slice(0, HANG_SPOTS.length).map((p, i) => (
        <HangingPolaroid
          key={p.id}
          p={p}
          spot={HANG_SPOTS[i]}
          onOpen={onOpen}
          onMove={onMove}
        />
      ))}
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
  lifting: {
    zIndex: 12, // 드는 동안은 다른 오브젝트 위로
    shadowOpacity: 0.32,
    shadowRadius: 6,
    elevation: 8,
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
