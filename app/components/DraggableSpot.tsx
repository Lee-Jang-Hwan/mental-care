/**
 * 길게 눌러 옮기는 자리 — 세계 오브젝트·장식 공용 (폴라로이드와 같은 문법).
 *
 * 제스처 규칙: 짧은 탭 = 자식 버튼의 원래 동작 / 0.4초 길게 누르면 햅틱과 함께
 * 들려서 드래그, 놓으면 onMove로 저장. 캡처 단계에서 타이머만 걸고 터치는 자식에게
 * 넘긴 뒤, 길게 누른 상태에서 움직임이 시작될 때만 responder를 가로챈다 —
 * 자식 Pressable의 탭·눌림 애니메이션이 그대로 살아 있다.
 */
import { ReactNode, useRef, useState } from "react";
import { PanResponder, useWindowDimensions, View, ViewStyle } from "react-native";
import { haptic } from "../lib/haptics";

const LONG_PRESS_MS = 400;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export default function DraggableSpot({
  id,
  x,
  y,
  onMove,
  bounds = { minX: 0, maxX: 88, minY: 2, maxY: 90 },
  style,
  children,
}: {
  id: string;
  x: number; // 화면 % (좌상단 기준)
  y: number;
  onMove: (id: string, x: number, y: number) => void;
  bounds?: { minX: number; maxX: number; minY: number; maxY: number };
  style?: ViewStyle;
  children: ReactNode;
}) {
  const dims = useWindowDimensions();
  // PanResponder는 1회 생성 — 최신 값은 ref로 (stale closure 방지)
  const ref = useRef({ x, y, dims, onMove, bounds });
  ref.current = { x, y, dims, onMove, bounds };

  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const armedRef = useRef(false); // 길게 눌러 드래그 대기 상태
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pan = useRef(
    PanResponder.create({
      // 캡처 단계 — 터치는 자식에게 넘기되 길게 누르기 타이머만 시작
      onStartShouldSetPanResponderCapture: () => {
        armedRef.current = false;
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          armedRef.current = true;
          haptic.light();
        }, LONG_PRESS_MS);
        return false;
      },
      // 길게 누른 뒤 움직이기 시작하면 자식에게서 responder를 가로챈다
      onMoveShouldSetPanResponderCapture: () => armedRef.current,
      onPanResponderGrant: () => {
        dragRef.current = { x: ref.current.x, y: ref.current.y };
        setDrag(dragRef.current);
      },
      onPanResponderMove: (_, g) => {
        const { dims: d, bounds: b } = ref.current;
        const base = { x: ref.current.x, y: ref.current.y };
        const nx = clamp(base.x + (g.dx / d.width) * 100, b.minX, b.maxX);
        const ny = clamp(base.y + (g.dy / d.height) * 100, b.minY, b.maxY);
        dragRef.current = { x: nx, y: ny };
        setDrag({ x: nx, y: ny });
      },
      onPanResponderRelease: () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        if (dragRef.current) {
          haptic.tick();
          ref.current.onMove(id, dragRef.current.x, dragRef.current.y);
        }
        armedRef.current = false;
        dragRef.current = null;
        setDrag(null);
      },
      onPanResponderTerminate: () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        armedRef.current = false;
        dragRef.current = null;
        setDrag(null);
      },
    }),
  ).current;

  // 드래그 중이 아닐 때도 타이머 정리를 위해 터치 종료 캡처
  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  };

  const pos = drag ?? { x, y };
  return (
    <View
      {...pan.panHandlers}
      onTouchEnd={clearTimer}
      onTouchCancel={clearTimer}
      style={[
        {
          position: "absolute",
          left: `${pos.x}%`,
          top: `${pos.y}%`,
          zIndex: drag ? 12 : 3,
        },
        drag && { transform: [{ scale: 1.08 }] },
        style,
      ]}
    >
      {children}
    </View>
  );
}
