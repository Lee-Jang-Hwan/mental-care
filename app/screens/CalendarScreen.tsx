/**
 * 마음 기록 — 월간 캘린더 + 감정 스티커 (하루콩 스타일).
 * 하루 = 스티커 1개(그날 가장 강했던 감정의 사분면 얼굴), 탭하면 그날 기록 팝업.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import AuthImage from "../components/AuthImage";
import ReportOverlay from "../components/ReportOverlay";

// 공유 캡처 — 네이티브 모듈이라 새 개발 빌드에만 존재.
// 구 빌드에서는 require가 던지므로 가드: 없으면 공유 버튼을 숨기고 앱은 정상 동작.
let ViewShotLib: any = null;
let SharingLib: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  ViewShotLib = require("react-native-view-shot").default;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  SharingLib = require("expo-sharing");
} catch {
  ViewShotLib = null;
  SharingLib = null;
}
const CaptureView: any = ViewShotLib ?? View;
import EmotionSticker, { QUAD_COLORS } from "../components/EmotionSticker";
import { ErrorView } from "../components/StatusViews";
import { api, CheckinHistoryItem, photoSource, RetroHistoryItem } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function petHint(wb: { score: number }[]): string {
  if (wb.length < 2) return "2주마다 한 번씩, 마음의 흐름이 여기 쌓여요.";
  const d = wb[wb.length - 1].score - wb[wb.length - 2].score;
  if (d > 4) return "지난번보다 올라왔어요 🌱";
  if (d < -4) return "조금 내려간 시기예요 — 그럴 수 있어요. 곁에 있을게요.";
  return "잔잔하게 유지되고 있어요.";
}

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
  const [retros, setRetros] = useState<RetroHistoryItem[]>([]);
  const [insights, setInsights] = useState<{ icon: string; text: string }[]>([]);
  const [wellbeing, setWellbeing] = useState<{ score: number; created_at: string }[]>([]);
  const [openRetro, setOpenRetro] = useState<string | null>(null); // week_key
  const [reportOpen, setReportOpen] = useState(false); // 월간 마음 리포트 (플러스)
  // P2 폴라로이드 — 사진 체크인을 숲에 걸기 (엔트리별 결과 문구)
  const [pinMsg, setPinMsg] = useState<Record<number, string>>({});

  const pinToForest = async (checkinId: number) => {
    try {
      await api.pinPolaroid({ checkin_id: checkinId });
      setPinMsg((m) => ({ ...m, [checkinId]: "숲에 걸었어 🌲 홈에서 길게 누르면 옮길 수 있어요" }));
    } catch (e) {
      setPinMsg((m) => ({
        ...m,
        [checkinId]: e instanceof Error ? e.message : "지금은 걸 수 없어요",
      }));
    }
  };

  const load = () => {
    setError(null);
    api
      .checkinHistory(500, 92) // 최근 3개월 커버
      .then(setHistory)
      .catch((e: Error) => setError(e.message));
    api.retroHistory().then(setRetros).catch(() => {});
    api.insights().then(setInsights).catch(() => {});
    api.wellbeingHistory().then(setWellbeing).catch(() => {});
  };
  useEffect(load, []);

  // 날짜(YYYY-MM-DD) → 그날 요약
  const byDate = useMemo(() => {
    const map = new Map<string, DaySummary>();
    (history ?? []).forEach((item) => {
      const date = item.created_at.slice(0, 10);
      const cur = map.get(date);
      const quadrant = item.quadrant ?? "neutral"; // 매핑의 진실의 원천 = 서버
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

  const shotRef = useRef<any>(null);
  const [sharing, setSharing] = useState(false);
  const canShare = ViewShotLib !== null && SharingLib !== null;

  const shareMonth = async () => {
    if (sharing || !canShare) return;
    setSharing(true);
    try {
      const uri = await shotRef.current?.capture?.();
      if (uri && (await SharingLib.isAvailableAsync())) {
        await SharingLib.shareAsync(uri, { mimeType: "image/png", dialogTitle: "이 달의 내 마음" });
      }
    } catch {}
    setSharing(false);
  };

  const monthRetros = retros.filter((r) =>
    r.created_at.startsWith(`${year}-${String(month + 1).padStart(2, "0")}`),
  );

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
          {/* 캘린더 (공유 캡처 대상 — 모듈 없으면 일반 View로 폴백) */}
          <CaptureView
            ref={shotRef}
            {...(canShare ? { options: { format: "png", quality: 1 } } : {})}
            style={s.shotWrap}
          >
          <Text style={s.shotTitle}>{year}년 {month + 1}월의 내 마음</Text>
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

          <Text style={s.watermark}>위미 🌱 나를 닮은 숲속 친구</Text>
          </CaptureView>

          {/* 공유 — 새 빌드에서만 노출 (구 빌드엔 캡처 모듈 없음) */}
          {canShare && (
            <Pressable style={s.shareBtn} onPress={shareMonth} disabled={sharing}>
              <Text style={s.shareBtnText}>{sharing ? "만드는 중…" : "📤 이 달의 마음 공유하기"}</Text>
            </Pressable>
          )}

          {/* 월간 마음 리포트 (플러스) — 보고 있는 달 기준 */}
          <Pressable style={s.reportCard} onPress={() => setReportOpen(true)}>
            <Text style={s.reportTitle}>📊 {month + 1}월의 마음 리포트 ✨</Text>
            <Text style={s.reportSub}>한 달의 돌봄을 돌아봐요 (위미 플러스)</Text>
          </Pressable>

          {/* 펫이 알아챈 것 — 패턴 노티싱 (케어의 가시화) */}
          {insights.length > 0 && (
            <View style={s.insightCard}>
              <Text style={s.insightTitle}>🐾 알아챈 것들</Text>
              {insights.map((it, i) => (
                <Text key={i} style={s.insightText}>{it.icon} {it.text}</Text>
              ))}
            </View>
          )}

          {/* 마음 웰빙 추이 (2주마다의 체크) */}
          {wellbeing.length > 0 && (
            <View style={s.insightCard}>
              <Text style={s.insightTitle}>🌤️ 마음 웰빙 추이</Text>
              <View style={s.wbRow}>
                {wellbeing.map((w, i) => (
                  <View key={i} style={s.wbItem}>
                    <Text style={s.wbScore}>{w.score}</Text>
                    <View style={[s.wbBar, { height: 8 + (w.score / 100) * 52 }]} />
                    <Text style={s.wbDate}>{w.created_at.slice(5, 10).replace("-", "/")}</Text>
                  </View>
                ))}
              </View>
              <Text style={s.wbHint}>{petHint(wellbeing)}</Text>
            </View>
          )}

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

          {/* 주간 회고 */}
          {monthRetros.length > 0 && (
            <View style={s.retroSection}>
              <Text style={s.retroTitle}>🌙 이달의 회고</Text>
              {monthRetros.map((r) => {
                const opened = openRetro === r.week_key;
                return (
                  <Pressable
                    key={r.week_key}
                    style={s.retroCard}
                    onPress={() => setOpenRetro(opened ? null : r.week_key)}
                  >
                    <View style={s.retroHead}>
                      <Text style={s.retroWeek}>
                        {r.created_at.slice(5, 10).replace("-", "/")} 주
                      </Text>
                      <Text style={s.retroArrow}>{opened ? "▾" : "▸"}</Text>
                    </View>
                    <Text style={s.retroQuestion}>{r.question}</Text>
                    {opened && (
                      <View style={s.retroBody}>
                        {r.answer && <Text style={s.retroAnswer}>“{r.answer}”</Text>}
                        {r.pet_reply && (
                          <Text style={s.retroReply}>🐾 {r.pet_reply}</Text>
                        )}
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}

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

      {reportOpen && (
        <ReportOverlay
          petName="펫"
          month={`${year}-${String(month + 1).padStart(2, "0")}`}
          onClose={() => setReportOpen(false)}
        />
      )}

      {/* 날짜 상세 팝업 */}
      <Modal statusBarTranslucent visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={s.modalDim}>
          {/* 배경 탭 캐처는 형제로 — 카드 터치가 애초에 딤에 닿지 않아 스크롤이 즉시 반응 */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelected(null)} />
          <View style={s.modalCard}>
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
                <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 10 }} nestedScrollEnabled showsVerticalScrollIndicator>
                  {selected.day.entries.map((e) => (
                    <View key={e.id} style={s.entry}>
                      <Text style={s.entryMeta}>
                        {e.created_at.slice(11, 16)} · {e.emotion} (강도 {e.intensity})
                        {e.context_tag ? ` · ${e.context_tag}` : ""}
                      </Text>
                      {e.photo_id && (
                        <AuthImage source={photoSource(e.photo_id)} style={s.entryPhoto} />
                      )}
                      {e.free_text && <Text style={s.entryText}>“{e.free_text}”</Text>}
                      {e.pet_reply && <Text style={s.entryReply}>🐾 {e.pet_reply}</Text>}
                      {e.photo_id &&
                        e.can_pin && // 위기 기록은 걸기 제안 자체를 안 띄운다 (제안→거절 상처 경로 차단)
                        (pinMsg[e.id] ? (
                          <Text style={s.pinMsg}>{pinMsg[e.id]}</Text>
                        ) : (
                          <Pressable style={s.pinBtn} onPress={() => pinToForest(e.id)}>
                            <Text style={s.pinBtnText}>🖼️ 이 기억을 숲에 걸어둘래?</Text>
                          </Pressable>
                        ))}
                    </View>
                  ))}
                </ScrollView>
                <Pressable style={s.closeBtn} onPress={() => setSelected(null)}>
                  <Text style={s.closeBtnText}>닫기</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  shotWrap: { backgroundColor: colors.bg, borderRadius: 16, paddingBottom: 6 },
  shotTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
    textAlign: "center",
    marginBottom: 6,
  },
  watermark: { fontSize: 11, color: colors.subtext, textAlign: "center", marginTop: 4 },
  reportCard: {
    backgroundColor: "#F2E8F7",
    borderRadius: 14,
    padding: 16,
    marginTop: 12,
    gap: 4,
    borderWidth: 1,
    borderColor: "#E2D3EC",
  },
  reportTitle: { fontSize: 14, fontWeight: "800", color: "#5A4670" },
  reportSub: { fontSize: 12, color: "#8A7A9A" },
  insightCard: {
    backgroundColor: "#FFFDF6",
    borderRadius: 14,
    padding: 16,
    marginTop: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: "#EFE6D2",
  },
  insightTitle: { fontSize: 13.5, fontWeight: "800", color: colors.text },
  insightText: { fontSize: 13.5, color: colors.text, lineHeight: 20 },
  wbRow: { flexDirection: "row", alignItems: "flex-end", gap: 14, paddingTop: 4 },
  wbItem: { alignItems: "center", gap: 3 },
  wbScore: { fontSize: 12, fontWeight: "700", color: colors.subtext },
  wbBar: { width: 22, borderRadius: 7, backgroundColor: "#A8D8B9" },
  wbDate: { fontSize: 11, color: colors.subtext },
  wbHint: { fontSize: 12, color: colors.subtext, marginTop: 2 },
  shareBtn: {
    backgroundColor: "#F7E7C8",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
    marginTop: 10,
  },
  shareBtnText: { fontSize: 13.5, fontWeight: "700", color: "#7A5A2A" },
  page: { padding: 20, paddingTop: 62, paddingBottom: 50, gap: 12 },
  back: { fontSize: 16, color: colors.subtext },
  title: { fontSize: 26, fontWeight: "700", color: colors.text },
  monthNav: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 22 },
  navArrow: { fontSize: 26, color: colors.subtext, paddingHorizontal: 8 },
  monthLabel: { fontSize: 16, fontWeight: "700", color: colors.text },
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
  dayNum: { fontSize: 11, color: colors.subtext },
  summaryCard: { backgroundColor: colors.card, borderRadius: radius.card, padding: 16, gap: 10, ...shadow },
  summaryTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { backgroundColor: colors.chip, borderRadius: radius.chip, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 13.5, color: colors.text, fontWeight: "600" },
  emptyText: { fontSize: 13.5, color: colors.subtext },
  legendRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 4, justifyContent: "center" },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 11, color: colors.subtext },
  error: { color: colors.danger, textAlign: "center", marginTop: 30 },
  retroSection: { gap: 8 },
  retroTitle: { fontSize: 15, fontWeight: "700", color: colors.text, marginLeft: 4 },
  retroCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 14,
    gap: 6,
    ...shadow,
  },
  retroHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  retroWeek: { fontSize: 12, color: colors.subtext, fontWeight: "600" },
  retroArrow: { fontSize: 13.5, color: colors.subtext },
  retroQuestion: { fontSize: 15, fontWeight: "600", color: colors.text, lineHeight: 21 },
  retroBody: { gap: 8, marginTop: 4, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 },
  retroAnswer: { fontSize: 13.5, color: colors.text, lineHeight: 21 },
  retroReply: { fontSize: 13.5, color: colors.subtext, lineHeight: 20 },
  modalDim: { flex: 1, backgroundColor: "#00000055", alignItems: "center", justifyContent: "center", padding: 24 },
  modalCard: { width: "100%", backgroundColor: colors.card, borderRadius: radius.card, padding: 18, gap: 12, ...shadow },
  modalHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  modalDate: { fontSize: 16, fontWeight: "700", color: colors.text },
  modalSub: { fontSize: 12, color: colors.subtext, marginTop: 2 },
  entry: { backgroundColor: colors.bg, borderRadius: radius.input, padding: 12, gap: 5 },
  entryMeta: { fontSize: 12, color: colors.subtext },
  entryPhoto: { width: "100%", aspectRatio: 4 / 3, borderRadius: 10, marginVertical: 3 },
  pinBtn: { alignSelf: "flex-start", paddingVertical: 4 },
  pinBtnText: { fontSize: 12.5, color: "#7A5A2A", fontWeight: "700" },
  pinMsg: { fontSize: 12, color: colors.subtext },
  entryText: { fontSize: 13.5, color: colors.text, lineHeight: 20 },
  entryReply: { fontSize: 13.5, color: colors.subtext, lineHeight: 19 },
  closeBtn: { backgroundColor: colors.chip, borderRadius: radius.chip, paddingVertical: 11, alignItems: "center" },
  closeBtnText: { fontWeight: "700", color: colors.text },
});
