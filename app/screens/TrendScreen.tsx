/**
 * 마음 기록 — 감정 추이 그래프.
 * 정서가(valence, -1 힘듦 ↔ +1 좋음) 추이 라인 + 점(색=사분면, 크기=강도),
 * 자주 느낀 감정 요약. (감정체크인_설계.md §10 좌표 데이터 활용)
 */
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";
import { api } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

interface Item {
  id: number;
  created_at: string;
  emotion: string;
  valence: number;
  arousal: number;
  intensity: number;
}

const QUAD_COLOR = (v: number, a: number) =>
  v >= 0.15 ? (a >= 0 ? "#E8B04B" : "#8FBC7F") : v <= -0.15 ? (a >= 0 ? "#C08FD6" : "#7D9AC0") : "#B9B2A6";

// 기간 탭: days=null 이면 전체
const PERIODS = [
  { key: "7d", label: "7일", days: 7 as number | null },
  { key: "14d", label: "2주", days: 14 as number | null },
  { key: "30d", label: "1달", days: 30 as number | null },
  { key: "all", label: "전체", days: null as number | null },
];

/** 점이 많으면(긴 기간) 하루 단위 평균으로 집계해 흐름을 보이게 한다. */
function aggregateByDay(items: Item[]): Item[] {
  const byDay = new Map<string, Item[]>();
  items.forEach((it) => {
    const day = it.created_at.slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), it]);
  });
  return [...byDay.entries()].map(([day, group]) => {
    const avg = (f: (i: Item) => number) =>
      group.reduce((s, i) => s + f(i), 0) / group.length;
    // 대표 감정 = 그날 가장 강했던 체크인
    const strongest = group.reduce((a, b) => (b.intensity > a.intensity ? b : a));
    return {
      id: strongest.id,
      created_at: day,
      emotion: strongest.emotion,
      valence: avg((i) => i.valence),
      arousal: avg((i) => i.arousal),
      intensity: Math.round(avg((i) => i.intensity)),
    };
  });
}

export default function TrendScreen({ onBack }: { onBack: () => void }) {
  const [period, setPeriod] = useState("7d");
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = PERIODS.find((x) => x.key === period)!;
    setItems(null);
    setError(null);
    api
      .checkinHistory(500, p.days ?? undefined)
      .then((h) => {
        const chrono = [...h].reverse(); // 과거 → 최근
        setItems(chrono.length > 20 ? aggregateByDay(chrono) : chrono);
      })
      .catch((e: Error) => setError(e.message));
  }, [period]);

  const W = Dimensions.get("window").width - 40;
  const H = 220;
  const PAD = { l: 30, r: 14, t: 16, b: 26 };

  const renderChart = (data: Item[]) => {
    const n = data.length;
    const x = (i: number) => PAD.l + ((W - PAD.l - PAD.r) * i) / Math.max(n - 1, 1);
    const y = (v: number) => PAD.t + ((1 - v) / 2) * (H - PAD.t - PAD.b);
    const pts = data.map((d, i) => `${x(i)},${y(d.valence)}`).join(" ");
    return (
      <Svg width={W} height={H}>
        {/* 기준선 */}
        <Line x1={PAD.l} y1={y(0)} x2={W - PAD.r} y2={y(0)} stroke={colors.line} strokeWidth={1.5} strokeDasharray="4 5" />
        <SvgText x={4} y={y(1) + 4} fontSize="10" fill={colors.subtext}>좋음</SvgText>
        <SvgText x={4} y={y(0) + 4} fontSize="10" fill={colors.subtext}>보통</SvgText>
        <SvgText x={4} y={y(-1) + 4} fontSize="10" fill={colors.subtext}>힘듦</SvgText>
        {/* 추이 라인 */}
        {n >= 2 && (
          <Polyline points={pts} fill="none" stroke="#D8C49A" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        )}
        {/* 점: 색=사분면, 크기=강도 */}
        {data.map((d, i) => (
          <Circle
            key={d.id}
            cx={x(i)}
            cy={y(d.valence)}
            r={3 + (d.intensity || 3)}
            fill={QUAD_COLOR(d.valence, d.arousal)}
            opacity={0.92}
          />
        ))}
        {/* 날짜 라벨 (처음·중간·끝) */}
        {[0, Math.floor((n - 1) / 2), n - 1]
          .filter((v, i, arr) => n > 0 && v >= 0 && arr.indexOf(v) === i)
          .map((i) => (
            <SvgText key={i} x={x(i)} y={H - 8} fontSize="10" fill={colors.subtext} textAnchor="middle">
              {data[i].created_at.slice(5, 10).replace("-", "/")}
            </SvgText>
          ))}
      </Svg>
    );
  };

  const summary = (data: Item[]) => {
    const counts: Record<string, number> = {};
    data.forEach((d) => (counts[d.emotion] = (counts[d.emotion] ?? 0) + 1));
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3);
  };

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={s.page}>
      <Pressable onPress={onBack} hitSlop={12}>
        <Text style={s.back}>‹ 홈</Text>
      </Pressable>
      <Text style={s.title}>마음 기록 🌤️</Text>

      {/* 기간 선택 */}
      <View style={s.periodRow}>
        {PERIODS.map((p) => (
          <Pressable
            key={p.key}
            style={[s.periodTab, period === p.key && s.periodTabOn]}
            onPress={() => setPeriod(p.key)}
          >
            <Text style={[s.periodText, period === p.key && s.periodTextOn]}>
              {p.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.hint}>
        {items ? `${items.length}개의 ${items.length > 0 && items[0].created_at.length === 10 ? "하루 평균 " : ""}기록` : "불러오는 중"}
        {" · 점이 클수록 강한 감정"}
      </Text>

      {!items && !error && <ActivityIndicator style={{ marginTop: 40 }} />}
      {error && <Text style={s.error}>{error}</Text>}

      {items && items.length < 2 ? (
        <View style={s.card}>
          <Text style={s.empty}>
            아직 기록이 부족해요.{"\n"}체크인이 2개 이상 쌓이면 흐름이 보여요 🌱
          </Text>
        </View>
      ) : (
        items && (
          <>
            <View style={s.card}>{renderChart(items)}</View>
            <View style={s.legendRow}>
              {[
                ["#E8B04B", "긍정·활기"],
                ["#8FBC7F", "긍정·평온"],
                ["#C08FD6", "부정·긴장"],
                ["#7D9AC0", "부정·가라앉음"],
              ].map(([c, label]) => (
                <View key={label} style={s.legendItem}>
                  <View style={[s.legendDot, { backgroundColor: c }]} />
                  <Text style={s.legendText}>{label}</Text>
                </View>
              ))}
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>자주 느낀 감정</Text>
              <View style={s.chipRow}>
                {summary(items).map(([emo, cnt]) => (
                  <View key={emo} style={s.chip}>
                    <Text style={s.chipText}>{emo} × {cnt}</Text>
                  </View>
                ))}
              </View>
            </View>
          </>
        )
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, paddingTop: 62, paddingBottom: 50, gap: 12 },
  back: { fontSize: 16, color: colors.subtext },
  title: { fontSize: 24, fontWeight: "700", color: colors.text },
  hint: { fontSize: 12, color: colors.subtext, marginBottom: 4 },
  periodRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  periodTab: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.chip,
    paddingVertical: 9,
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  periodTabOn: { backgroundColor: colors.chipSelected, borderColor: colors.chipSelected },
  periodText: { fontSize: 13, color: colors.subtext, fontWeight: "600" },
  periodTextOn: { color: colors.primaryText },
  card: { backgroundColor: colors.card, borderRadius: radius.card, padding: 12, ...shadow },
  cardTitle: { fontSize: 15, fontWeight: "700", color: colors.text, marginBottom: 10, marginLeft: 4 },
  empty: { textAlign: "center", color: colors.subtext, lineHeight: 22, paddingVertical: 30 },
  legendRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 11, color: colors.subtext },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { backgroundColor: colors.chip, borderRadius: radius.chip, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 14, color: colors.text, fontWeight: "600" },
  error: { color: colors.danger, textAlign: "center", marginTop: 30 },
});
