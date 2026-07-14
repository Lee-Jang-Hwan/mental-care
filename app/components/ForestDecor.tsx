/**
 * 숲 장식 스프라이트 — 기억 오브젝트 (해자 A).
 * 도토리로 사거나(bought) 의미 있는 날에 받은(earned) 들꽃·버섯·랜턴·연못.
 * 탭하면 그 장식이 온 날의 기억(note)이 잠깐 떠오른다.
 * 2026-07-14부터 수채 일러스트 PNG (AI 시안 컷팅) — 꽃은 4가지 변형 로테이션.
 */
import { useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { DecorItem } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";
import DraggableSpot from "./DraggableSpot";

// 바닥 기준점 (화면 %) — 텃밭(좌하)·모닥불(중하)·책장(우하)·집·게시판을 피한 자리
const SLOTS: Record<string, { x: number; y: number }[]> = {
  flower: [
    { x: 30, y: 88 }, { x: 76, y: 85 }, { x: 42, y: 95 }, { x: 24, y: 79 },
  ],
  mushroom: [{ x: 35, y: 91 }, { x: 70, y: 95 }, { x: 80, y: 90 }],
  lantern: [{ x: 22, y: 74 }, { x: 78, y: 76 }],
  pond: [{ x: 63, y: 90 }],
  cake: [{ x: 52, y: 84 }, { x: 16, y: 93 }, { x: 86, y: 95 }, { x: 30, y: 75 }, { x: 68, y: 79 }],
};

const FLOWERS = [
  require("../assets/forest/obj/flower1.png"),
  require("../assets/forest/obj/flower2.png"),
  require("../assets/forest/obj/flower3.png"),
  require("../assets/forest/obj/flower4.png"),
];
const IMGS: Record<string, ReturnType<typeof require>> = {
  mushroom: require("../assets/forest/obj/mushroom.png"),
  lantern: require("../assets/forest/obj/lantern.png"),
  pond: require("../assets/forest/obj/pond.png"),
  cake: require("../assets/forest/obj/cake.png"),
};
const SIZE: Record<string, { w: number; h: number }> = {
  flower: { w: 30, h: 40 },
  mushroom: { w: 36, h: 40 },
  lantern: { w: 32, h: 45 },
  pond: { w: 76, h: 37 },
  cake: { w: 36, h: 37 },
};

function spriteFor(type: string, idx: number) {
  const size = SIZE[type];
  if (!size) return null;
  const img = type === "flower" ? FLOWERS[idx % FLOWERS.length] : IMGS[type];
  return img ? { img, ...size } : null;
}

function memoryText(it: DecorItem): string {
  const day = it.created_at?.slice(0, 10) ?? "";
  const base = it.note ?? (it.source === "earned" ? "그날의 기억" : "네가 놓은 장식");
  return day ? `${base}\n${day}` : base;
}

const MEMORY_W = 150; // 말풍선 고정 폭 (슬롯 중심에 정렬하기 위해)

export default function DecorField({
  items,
  night,
  onMove,
}: {
  items: DecorItem[];
  night: boolean;
  onMove: (id: string, x: number, y: number) => void;
}) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = (i: number) => {
    setOpenIdx(i);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpenIdx(null), 2800);
  };

  // 각 아이템의 위치(옮긴 자리 ?? 기본 슬롯)·스프라이트를 한 번 계산
  const counts: Record<string, number> = {};
  const placed = items
    .map((it, i) => {
      const idx = counts[it.type] ?? 0;
      counts[it.type] = idx + 1;
      const slot = SLOTS[it.type]?.[idx];
      return {
        it,
        i,
        pos: slot ? { x: it.x ?? slot.x, y: it.y ?? slot.y } : null,
        sprite: spriteFor(it.type, idx),
      };
    })
    .filter((p) => p.pos && p.sprite);

  const open = openIdx != null ? placed.find((p) => p.i === openIdx) : null;

  return (
    <>
      {/* 스프라이트 레이어 — 탭=기억, 길게 눌러 이동 (잔디 영역으로 클램프) */}
      <View style={[StyleSheet.absoluteFill, { zIndex: 2 }]} pointerEvents="box-none">
        {placed.map(({ it, i, pos, sprite }) => (
          <DraggableSpot
            key={`${it.type}-${it.id}`}
            id={String(it.id)}
            x={pos!.x}
            y={pos!.y}
            onMove={onMove}
            bounds={{ minX: 4, maxX: 96, minY: 56, maxY: 97 }}
          >
            <Pressable
              onPress={() => show(i)}
              style={{ marginLeft: -sprite!.w / 2, marginTop: -sprite!.h }} // 바닥 기준점
            >
              <Image source={sprite!.img} style={{ width: sprite!.w, height: sprite!.h }} resizeMode="contain" />
            </Pressable>
          </DraggableSpot>
        ))}
      </View>

      {/* 기억 말풍선 — 별도 상위 레이어(zIndex 8): 오브젝트·펫(3~4)보다 앞,
          대화 UI(10)보다 뒤. 자식 zIndex로는 부모 레이어를 못 넘으므로 분리한다. */}
      {open && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 8 }]} pointerEvents="none">
          <View style={{ position: "absolute", left: `${open.pos!.x}%`, top: `${open.pos!.y}%` }}>
            <View style={[s.memory, { bottom: open.sprite!.h + 4 }]}>
              <Text style={s.memoryText}>{memoryText(open.it)}</Text>
            </View>
          </View>
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  memory: {
    position: "absolute",
    left: 0,
    width: MEMORY_W,
    transform: [{ translateX: -MEMORY_W / 2 }], // 슬롯 중심(스프라이트 가로 중앙)에 정렬
    backgroundColor: "#FFFFFFF7",
    borderRadius: radius.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
    ...shadow,
    elevation: 0, // 팝업(zIndex 60) 아래 유지 — Android elevation이 zIndex를 이기지 않게
  },
  memoryText: { fontSize: 12, lineHeight: 17, color: colors.text, textAlign: "center" },
});
