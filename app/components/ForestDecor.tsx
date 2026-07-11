/**
 * 숲 장식 스프라이트 — 기억 오브젝트 (해자 A).
 * 도토리로 사거나(bought) 의미 있는 날에 받은(earned) 들꽃·버섯·랜턴·연못.
 * 탭하면 그 장식이 온 날의 기억(note)이 잠깐 떠오른다.
 * 배경 SVG(stretch) 밖의 독립 스프라이트라 비율이 찌그러지지 않는다.
 */
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import type { DecorItem } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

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

function Flower() {
  return (
    <Svg width={30} height={38} viewBox="0 0 30 38">
      {/* 줄기 + 잎 */}
      <Path d="M15,36 Q15,24 15,16" stroke="#5E8C4A" strokeWidth={2} fill="none" strokeLinecap="round" />
      <Path d="M15,27 Q9,25 7,20 Q13,20 15,24 Z" fill="#6FA05A" />
      {/* 꽃잎 5장 */}
      <G>
        <Circle cx={15} cy={7} r={4.2} fill="#F2A9B8" />
        <Circle cx={21.5} cy={11.5} r={4.2} fill="#F2A9B8" />
        <Circle cx={19} cy={19} r={4.2} fill="#F2A9B8" />
        <Circle cx={11} cy={19} r={4.2} fill="#F2A9B8" />
        <Circle cx={8.5} cy={11.5} r={4.2} fill="#F2A9B8" />
      </G>
      {/* 꽃술 */}
      <Circle cx={15} cy={13} r={3.4} fill="#F5D76E" />
      <Circle cx={15} cy={13} r={1.4} fill="#E8913F" opacity={0.8} />
    </Svg>
  );
}

function Mushroom() {
  return (
    <Svg width={34} height={34} viewBox="0 0 34 34">
      {/* 기둥 */}
      <Path d="M13,18 L13,29 Q13,31 17,31 Q21,31 21,29 L21,18 Z" fill="#F3E4C8" stroke="#D9C9A8" strokeWidth={0.8} />
      {/* 갓 */}
      <Path d="M4,18 Q4,6 17,6 Q30,6 30,18 Q24,20 17,20 Q10,20 4,18 Z" fill="#D96A5B" />
      <Path d="M4,18 Q4,6 17,6 L17,20 Q10,20 4,18 Z" fill="#C55A4C" opacity={0.5} />
      {/* 흰 점 */}
      <Circle cx={11} cy={12} r={2.2} fill="#FFF6E8" />
      <Circle cx={20} cy={9.5} r={1.7} fill="#FFF6E8" />
      <Circle cx={24} cy={14} r={1.9} fill="#FFF6E8" />
      {/* 풀 포기 */}
      <Path d="M6,31 Q7,27 9,26 M9,31 Q10,28 12,27" stroke="#5E8C4A" strokeWidth={1.4} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

function Lantern({ night }: { night: boolean }) {
  return (
    <Svg width={36} height={58} viewBox="0 0 36 58">
      {night && <Circle cx={18} cy={16} r={15} fill="#FFD98A" opacity={0.22} />}
      {/* 기둥 */}
      <Rect x={16.5} y={26} width={3} height={29} rx={1.5} fill="#8A6A4E" />
      <Ellipse cx={18} cy={55.5} rx={7} ry={1.8} fill="#00000015" />
      {/* 등 지붕 */}
      <Path d="M8,10 L18,3 L28,10 Z" fill="#6B5138" />
      {/* 유리 등 */}
      <Rect x={10} y={10} width={16} height={17} rx={2.5} fill={night ? "#FFD98A" : "#F3E4C8"} stroke="#8A6A4E" strokeWidth={1.6} />
      {night && <Circle cx={18} cy={18.5} r={3.4} fill="#FFF3C9" />}
      <Rect x={17} y={10} width={2} height={17} fill="#8A6A4E" opacity={0.4} />
    </Svg>
  );
}

function Pond() {
  return (
    <Svg width={78} height={34} viewBox="0 0 78 34">
      {/* 물 */}
      <Ellipse cx={39} cy={20} rx={36} ry={12} fill="#9DC6DE" />
      <Ellipse cx={39} cy={20} rx={36} ry={12} fill="none" stroke="#7FA8C4" strokeWidth={1.4} />
      <Ellipse cx={28} cy={17} rx={12} ry={3.4} fill="#ffffff" opacity={0.45} />
      {/* 수련 잎 + 꽃 */}
      <Path d="M52,22 A6,4 0 1,1 58,17 L52,21 Z" fill="#6FA05A" />
      <Circle cx={58} cy={15} r={3.2} fill="#F2A9B8" />
      <Circle cx={58} cy={15} r={1.2} fill="#F5D76E" />
      {/* 물결 */}
      <Path d="M16,25 Q20,23.5 24,25 M46,27 Q50,25.5 54,27" stroke="#7FA8C4" strokeWidth={1} fill="none" opacity={0.7} strokeLinecap="round" />
    </Svg>
  );
}

function Cake() {
  return (
    <Svg width={30} height={30} viewBox="0 0 30 30">
      {/* 접시 */}
      <Ellipse cx={15} cy={26.5} rx={12} ry={2.6} fill="#F3E4C8" />
      {/* 케이크 본체 (딸기 크림) */}
      <Path d="M5.5,17 L24.5,17 L24.5,25 Q24.5,26.5 22.5,26.5 L7.5,26.5 Q5.5,26.5 5.5,25 Z" fill="#F7D9DE" />
      <Path d="M5.5,17 Q8,19.6 10.5,17.6 Q13,19.9 15,17.6 Q17,19.9 19.5,17.6 Q22,19.6 24.5,17 L24.5,20 L5.5,20 Z" fill="#FFF6F0" />
      {/* 초 + 불꽃 */}
      <Rect x={14} y={8.5} width={2} height={8} rx={1} fill="#F2A9B8" />
      <Ellipse cx={15} cy={6.6} rx={1.7} ry={2.4} fill="#F5D76E" />
      <Ellipse cx={15} cy={7.2} rx={0.8} ry={1.2} fill="#FFF3C9" />
      {/* 딸기 */}
      <Circle cx={10} cy={22.6} r={1.5} fill="#D96A5B" />
      <Circle cx={20} cy={22.6} r={1.5} fill="#D96A5B" />
    </Svg>
  );
}

const SPRITES: Record<string, { render: (night: boolean) => React.ReactElement; w: number; h: number }> = {
  flower: { render: () => <Flower />, w: 30, h: 38 },
  mushroom: { render: () => <Mushroom />, w: 34, h: 34 },
  lantern: { render: (night) => <Lantern night={night} />, w: 36, h: 58 },
  pond: { render: () => <Pond />, w: 78, h: 34 },
  cake: { render: () => <Cake />, w: 30, h: 30 },
};

function memoryText(it: DecorItem): string {
  const day = it.created_at?.slice(0, 10) ?? "";
  const base = it.note ?? (it.source === "earned" ? "그날의 기억" : "네가 놓은 장식");
  return day ? `${base}\n${day}` : base;
}

const MEMORY_W = 150; // 말풍선 고정 폭 (슬롯 중심에 정렬하기 위해)

export default function DecorField({ items, night }: { items: DecorItem[]; night: boolean }) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = (i: number) => {
    setOpenIdx(i);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpenIdx(null), 2800);
  };

  // 각 아이템의 슬롯·스프라이트를 한 번 계산 (스프라이트 레이어와 말풍선 오버레이가 공유)
  const counts: Record<string, number> = {};
  const placed = items
    .map((it, i) => {
      const idx = counts[it.type] ?? 0;
      counts[it.type] = idx + 1;
      return { it, i, slot: SLOTS[it.type]?.[idx], sprite: SPRITES[it.type] };
    })
    .filter((p) => p.slot && p.sprite);

  const open = openIdx != null ? placed.find((p) => p.i === openIdx) : null;

  return (
    <>
      {/* 스프라이트 레이어 — 세계 오브젝트(zIndex 3) 사이에 발을 딛는다 */}
      <View style={[StyleSheet.absoluteFill, { zIndex: 2 }]} pointerEvents="box-none">
        {placed.map(({ it, i, slot, sprite }) => (
          <Pressable
            key={`${it.type}-${i}`}
            onPress={() => show(i)}
            style={{
              position: "absolute",
              left: `${slot!.x}%`,
              top: `${slot!.y}%`,
              marginLeft: -sprite!.w / 2,
              marginTop: -sprite!.h, // 바닥 기준점에 발을 딛게
            }}
          >
            {sprite!.render(night)}
          </Pressable>
        ))}
      </View>

      {/* 기억 말풍선 — 별도 상위 레이어(zIndex 8): 오브젝트·펫(3~4)보다 앞,
          대화 UI(10)보다 뒤. 자식 zIndex로는 부모 레이어를 못 넘으므로 분리한다. */}
      {open && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 8 }]} pointerEvents="none">
          <View style={{ position: "absolute", left: `${open.slot!.x}%`, top: `${open.slot!.y}%` }}>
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
  },
  memoryText: { fontSize: 12, lineHeight: 17, color: colors.text, textAlign: "center" },
});
