/**
 * 커스텀 휠 피커 — ScrollView 스냅 (네이티브 의존 없음, 웹 프리뷰에서도 동작).
 * ⚠️ FlatList(VirtualizedList) 대신 ScrollView를 쓴다: 온보딩 페이지의 세로
 * ScrollView 안에 중첩되므로 — VirtualizedList 중첩은 콘솔 에러를 낸다.
 * 항목이 유한(연 ~127·월 12·일 31)이라 ScrollView 전체 렌더로 충분.
 * MOODA·무디의 생년월일 다이얼 문법. 3열 조합은 BirthdateWheel 참고.
 */
import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, type } from "../lib/theme";

const ITEM_H = 40;
const VISIBLE = 3; // 홀수 — 가운데가 선택

export function Wheel({
  items,
  value,
  onChange,
  width = 90,
}: {
  items: (string | number)[];
  value: string | number;
  onChange: (v: string | number) => void;
  width?: number;
}) {
  const ref = useRef<ScrollView>(null);
  const index = Math.max(0, items.indexOf(value));

  useEffect(() => {
    // 초기 위치로 (레이아웃 후)
    const t = setTimeout(
      () => ref.current?.scrollTo({ y: index * ITEM_H, animated: false }),
      50,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  return (
    <View style={[s.wheel, { width, height: ITEM_H * VISIBLE }]}>
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_H}
        decelerationRate="fast"
        nestedScrollEnabled
        contentContainerStyle={{ paddingVertical: ITEM_H }}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.y / ITEM_H);
          const v = items[Math.min(items.length - 1, Math.max(0, i))];
          if (v !== undefined && v !== value) onChange(v);
        }}
      >
        {items.map((it) => (
          <View key={String(it)} style={s.itemBox}>
            <Text style={[s.item, it === value && s.itemOn]}>{it}</Text>
          </View>
        ))}
      </ScrollView>
      {/* 가운데 선택 밴드 */}
      <View pointerEvents="none" style={s.band} />
    </View>
  );
}

/** 생년월일 3열 휠 — value: "YYYY-MM-DD" */
export default function BirthdateWheel({
  value,
  onChange,
}: {
  value: string; // YYYY-MM-DD
  onChange: (v: string) => void;
}) {
  const now = new Date().getFullYear();
  const [y, m, d] = value.split("-").map((v) => parseInt(v, 10));
  const years = Array.from({ length: now - 1900 + 1 }, (_, i) => now - i);
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const daysIn = new Date(y, m, 0).getDate();
  const days = Array.from({ length: daysIn }, (_, i) => i + 1);

  const set = (ny: number, nm: number, nd: number) => {
    const cap = new Date(ny, nm, 0).getDate();
    onChange(
      `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(nd, cap)).padStart(2, "0")}`,
    );
  };

  return (
    <View>
      <View style={s.row}>
        <Text style={[s.unit, { width: 104 }]}>년</Text>
        <Text style={[s.unit, { width: 72 }]}>월</Text>
        <Text style={[s.unit, { width: 72 }]}>일</Text>
      </View>
      <View style={s.row}>
        <Wheel items={years} value={y} onChange={(v) => set(v as number, m, d)} width={104} />
        <Wheel items={months} value={m} onChange={(v) => set(y, v as number, d)} width={72} />
        <Wheel items={days} value={d} onChange={(v) => set(y, m, v as number)} width={72} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center", gap: 8 },
  wheel: { overflow: "hidden" },
  itemBox: { height: ITEM_H, alignItems: "center", justifyContent: "center" },
  item: { ...type.body, color: colors.subtext },
  itemOn: { ...type.section, color: colors.text },
  band: {
    position: "absolute",
    top: ITEM_H,
    left: 0,
    right: 0,
    height: ITEM_H,
    borderRadius: 12,
    backgroundColor: "#4A423810",
  },
  unit: { ...type.caption, color: colors.subtext, textAlign: "center" },
});
