/**
 * 마음 기록 — 월간 캘린더 + 감정 스티커 (하루콩 스타일).
 * 하루 = 스티커 1개(그날 가장 강했던 감정의 사분면 얼굴), 탭하면 그날 기록 팝업.
 */
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import EmotionSticker, { QUAD_COLORS } from "../components/EmotionSticker";
import { ErrorView } from "../components/StatusViews";
import { api, CheckinHistoryItem } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

// 감정 → 사분면 (백엔드 emotions.py와 동기)
const EMOTION_QUAD: Record<string, string> = {
  신남: "positive_high", 설렘: "positive_high", 뿌듯: "positive_high", 자신감: "positive_high",
  편안: "positive_low", 감사: "positive_low", 잔잔: "positive_low", 나른: "positive_low",
  불안: "negative_high", 짜증: "negative_high", 화남: "negative_high", 초조: "negative_high",
  우울: "negative_low", 무기력: "negative_low", 외로움: "negative_low", 지침: "negative_low",
  그냥그럼: "neutral", 무덤덤: "neutral",
};

interface DaySummary {
  quadrant: string;
  intensity: number;
  emotion: string;
  entries: CheckinHistoryItem[];
}

export default function CalendarScreen({ onBack }: { onBack: () => void }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-based
  const [history, setHistory] = useState<CheckinHistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ date: string; day: DaySummary } | null>(null);

  const load = () => {
    setError(null);
    api
      .checkinHistory(500, 92) // 최근 3개월 커버
      .then(setHistory)
      .catch((e: Error) => setError(e.message));
  };
  useEffect(load, []);

  // 날짜(YYYY-MM-DD) → 그날 요약
  const byDate = useMemo(() => {
    const map = new Map<string, DaySummary>();
    (history ?? []).forEach((item) => {
      const date = item.created_at.slice(0, 10);
      const cur = map.get(date);
      const quadrant = EMOTION_QUAD[item.emotion] ?? "neutral";
      if (!cur) {
        map.set(date, { quadrant, intensity: item.intensity, emotion: item.emotion, entries: [item] });
      } else {
        cur.entries.push(item);
        if (item.intensity > cur.intensity) {
          cur.intensity = item.intensity;
          cur.quadrant = quadrant;
          cur.emotion = item.emotion;
        }
      }
    });
    return map;
  }, [history]);

  // 이번 달 그리드 (앞 빈칸 + 날짜들)
  const cells = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const list: (number | null)[] = Array(firstDay).fill(null);
    for (let d = 1; d <= daysInMonth; d++) list.push(d);
    return list;
  }, [year, month]);

  const dateKey = (d: number) =>
    `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();
  const move = (delta: number) => {
    const m = new Date(year, month + delta, 1);
    setYear(m.getFullYear());
    setMonth(m.getMonth());
  };

  // 이번 달 요약
  const monthStats = useMemo(() => {
    const counts: Record<string, number> = {};
    let days = 0;
    byDate.forEach((v, k) => {
      if (k.startsWith(`${year}-${String(month + 1).padStart(2, "0")}`)) {
        days += 1;
        counts[v.emotion] = (counts[v.emotion] ?? 0) + 1;
      }
    });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { days, top };
  }, [byDate, year, month]);

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={s.page}>
      <Pressable onPress={onBack} hitSlop={12}>
        <Text style={s.back}>‹ 홈</Text>
      </Pressable>
      <Text style={s.title}>마음 기록 📒</Text>

      {/* 월 이동 */}
      <View style={s.monthNav}>
        <Pressable onPress={() => move(-1)} hitSlop={10}>
          <Text style={s.navArrow}>‹</Text>
        </Pressable>
        <Text style={s.monthLabel}>{year}년 {month + 1}월</Text>
        <Pressable onPress={() => move(1)} hitSlop={10} disabled={isCurrentMonth}>
          <Text style={[s.navArrow, isCurrentMonth && { opacity: 0.25 }]}>›</Text>
        </Pressable>
      </View>

      {!history && !error && <ActivityIndicator style={{ marginTop: 40 }} />}
      {error && (
        <View style={{ height: 420 }}>
          <ErrorView message={error} onRetry={load} />
        </View>
      )}

      {history && (
        <>
          {/* 캘린더 */}
          <View style={s.calendar}>
            <View style={s.weekRow}>
              {WEEKDAYS.map((w, i) => (
                <Text key={w} style={[s.weekday, i === 0 && { color: "#C97B6B" }]}>{w}</Text>
              ))}
            </View>
            <View style={s.grid}>
              {cells.map((d, i) => {
                if (d === null) return <View key={`e${i}`} style={s.cell} />;
                const day = byDate.get(dateKey(d));
                const isToday = isCurrentMonth && d === now.getDate();
                return (
                  <Pressable
                    key={d}
                    style={[s.cell, isToday && s.todayCell]}
                    onPress={() => day && setSelected({ date: dateKey(d), day })}
                  >
                    {day ? (
                      <EmotionSticker quadrant={day.quadrant} intensity={day.intensity} size={32} />
                    ) : (
                      <View style={s.emptyDot} />
                    )}
                    <Text style={[s.dayNum, isToday && { fontWeight: "800", color: colors.text }]}>
                      {d}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 이번 달 요약 */}
          <View style={s.summaryCard}>
            <Text style={s.summaryTitle}>
              이번 달 마음 스티커 {monthStats.days}개 🌱
            </Text>
            <View style={s.chipRow}>
              {monthStats.top.length > 0 ? (
                monthStats.top.map(([emo, cnt]) => (
                  <View key={emo} style={s.chip}>
                    <Text style={s.chipText}>{emo} × {cnt}</Text>
                  </View>
                ))
              ) : (
                <Text style={s.emptyText}>이번 달은 아직 기록이 없어요</Text>
              )}
            </View>
          </View>

          {/* 스티커 범례 */}
          <View style={s.legendRow}>
            {[
              ["positive_high", "활기"],
              ["positive_low", "평온"],
              ["negative_high", "긴장"],
              ["negative_low", "가라앉음"],
              ["neutral", "중립"],
            ].map(([q, label]) => (
              <View key={q} style={s.legendItem}>
                <View style={[s.legendDot, { backgroundColor: QUAD_COLORS[q] }]} />
                <Text style={s.legendText}>{label}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {/* 날짜 상세 팝업 */}
      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={s.modalDim} onPress={() => setSelected(null)}>
          <Pressable style={s.modalCard} onPress={() => {}}>
            {selected && (
              <>
                <View style={s.modalHeader}>
                  <EmotionSticker quadrant={selected.day.quadrant} size={40} />
                  <View>
                    <Text style={s.modalDate}>
                      {selected.date.slice(5).replace("-", "월 ")}일
                    </Text>
                    <Text style={s.modalSub}>
                      대표 감정: {selected.day.emotion} · 기록 {selected.day.entries.length}개
                    </Text>
                  </View>
                </View>
                <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 10 }}>
                  {selected.day.entries.map((e) => (
                    <View key={e.id} style={s.entry}>
                      <Text style={s.entryMeta}>
                        {e.created_at.slice(11, 16)} · {e.emotion} (강도 {e.intensity})
                        {e.context_tag ? ` · ${e.context_tag}` : ""}
                      </Text>
                      {e.free_text && <Text style={s.entryText}>“{e.free_text}”</Text>}
                      {e.pet_reply && <Text style={s.entryReply}>🐾 {e.pet_reply}</Text>}
                    </View>
                  ))}
                </ScrollView>
                <Pressable style={s.closeBtn} onPress={() => setSelected(null)}>
                  <Text style={s.closeBtnText}>닫기</Text>
                </Pressable>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, paddingTop: 62, paddingBottom: 50, gap: 12 },
  back: { fontSize: 16, color: colors.subtext },
  title: { fontSize: 24, fontWeight: "700", color: colors.text },
  monthNav: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 22 },
  navArrow: { fontSize: 26, color: colors.subtext, paddingHorizontal: 8 },
  monthLabel: { fontSize: 17, fontWeight: "700", color: colors.text },
  calendar: { backgroundColor: colors.card, borderRadius: radius.card, padding: 12, ...shadow },
  weekRow: { flexDirection: "row", marginBottom: 6 },
  weekday: { flex: 1, textAlign: "center", fontSize: 12, color: colors.subtext, fontWeight: "600" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 0.82,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    borderRadius: 10,
  },
  todayCell: { backgroundColor: colors.chip },
  emptyDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: colors.line,
    borderStyle: "dashed",
  },
  dayNum: { fontSize: 10.5, color: colors.subtext },
  summaryCard: { backgroundColor: colors.card, borderRadius: radius.card, padding: 16, gap: 10, ...shadow },
  summaryTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { backgroundColor: colors.chip, borderRadius: radius.chip, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 14, color: colors.text, fontWeight: "600" },
  emptyText: { fontSize: 13, color: colors.subtext },
  legendRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 4, justifyContent: "center" },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 11, color: colors.subtext },
  error: { color: colors.danger, textAlign: "center", marginTop: 30 },
  modalDim: { flex: 1, backgroundColor: "#00000055", alignItems: "center", justifyContent: "center", padding: 24 },
  modalCard: { width: "100%", backgroundColor: colors.card, borderRadius: radius.card, padding: 18, gap: 12, ...shadow },
  modalHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  modalDate: { fontSize: 17, fontWeight: "700", color: colors.text },
  modalSub: { fontSize: 12, color: colors.subtext, marginTop: 2 },
  entry: { backgroundColor: colors.bg, borderRadius: radius.input, padding: 12, gap: 5 },
  entryMeta: { fontSize: 11.5, color: colors.subtext },
  entryText: { fontSize: 14, color: colors.text, lineHeight: 20 },
  entryReply: { fontSize: 13, color: colors.subtext, lineHeight: 19 },
  closeBtn: { backgroundColor: colors.chip, borderRadius: radius.chip, paddingVertical: 11, alignItems: "center" },
  closeBtnText: { fontWeight: "700", color: colors.text },
});
