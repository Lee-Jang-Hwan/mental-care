/**
 * 월간 마음 리포트 (플러스) — 한 달의 돌봄을 '해낸 것' 중심으로 돌아본다.
 * 케어 안전: 감정 팔레트는 중립 데이터(해석 없음), 펫 코멘트는 서버 고정 템플릿,
 * 위기 달엔 회복 섹션이 서버에서 억제되어 내려온다.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, ApiError, MonthlyReport } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";
import { QUAD_COLORS } from "./EmotionSticker";

// 감정 → 사분면 색 (팔레트 도트용) — 서버 EMOTIONS와 동기
const EMOTION_QUAD: Record<string, string> = {
  신남: "positive_high", 설렘: "positive_high", 뿌듯: "positive_high", 자신감: "positive_high",
  불안: "negative_high", 짜증: "negative_high", 화남: "negative_high", 초조: "negative_high",
  편안: "positive_low", 감사: "positive_low", 잔잔: "positive_low", 나른: "positive_low",
  우울: "negative_low", 무기력: "negative_low", 외로움: "negative_low", 지침: "negative_low",
};

export default function ReportOverlay({
  petName,
  month,
  onClose,
}: {
  petName: string;
  month: string; // YYYY-MM (캘린더가 보고 있는 달)
  onClose: () => void;
}) {
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .monthlyReport(month)
      .then(setReport)
      .catch((e: ApiError) => setError(e.message));
  }, [month]);

  const label = `${parseInt(month.slice(5), 10)}월`;

  return (
    <Modal statusBarTranslucent visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.dim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={s.card}>
          <Text style={s.title}>📊 {label}의 마음 리포트</Text>
          {!report && !error && <ActivityIndicator color={colors.primary} style={{ marginVertical: 40 }} />}
          {error && <Text style={s.error}>{error}</Text>}
          {report && (
            <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 14 }} showsVerticalScrollIndicator>
              {/* 함께한 기록 — 해낸 것만 센다 */}
              <View style={s.statRow}>
                {[
                  ["🌤️", "마음 날씨", report.counts.checkins],
                  ["💬", "나눈 말", report.counts.chats],
                  ["🌱", "미션", report.counts.missions],
                  ["📮", "아침 편지", report.counts.tales],
                ].map(([ic, name, n]) => (
                  <View key={String(name)} style={s.statBox}>
                    <Text style={s.statIcon}>{ic}</Text>
                    <Text style={s.statNum}>{n}</Text>
                    <Text style={s.statName}>{name}</Text>
                  </View>
                ))}
              </View>
              <Text style={s.daysLine}>
                {label}에 함께 마음을 살핀 날 — <Text style={s.daysNum}>{report.days_together}일</Text>
              </Text>

              {/* 감정 팔레트 — 중립 데이터 (도트 그리드) */}
              {report.emotions.length > 0 && (
                <View style={s.section}>
                  <Text style={s.secTitle}>이달의 감정 팔레트</Text>
                  <View style={s.palette}>
                    {report.emotions.map((e) => (
                      <View key={e.emotion} style={s.palItem}>
                        <View
                          style={[
                            s.palDot,
                            { backgroundColor: QUAD_COLORS[EMOTION_QUAD[e.emotion] ?? "neutral"] },
                          ]}
                        />
                        <Text style={s.palText}>
                          {e.emotion} ×{e.count}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* 회복의 순간 (위기 달엔 서버가 0으로 억제) */}
              {report.recovery_count > 0 && (
                <View style={s.section}>
                  <Text style={s.secTitle}>다시 맑아진 날</Text>
                  <Text style={s.secBody}>
                    무거운 날 뒤에 다시 맑아진 날이 {report.recovery_count}번 있었어요 🌱
                  </Text>
                </View>
              )}

              {/* 좋은 순간 다시 보기 (음미) */}
              {report.good_moments.length > 0 && (
                <View style={s.section}>
                  <Text style={s.secTitle}>다시 꺼내 보는 좋은 순간</Text>
                  {report.good_moments.map((m, i) => (
                    <Text key={i} style={s.moment}>
                      “{m.text}” <Text style={s.momentDate}>{m.date.slice(5).replace("-", "/")}</Text>
                    </Text>
                  ))}
                </View>
              )}

              {/* 마음 온도 (수치만) */}
              {report.wellbeing.length > 0 && (
                <View style={s.section}>
                  <Text style={s.secTitle}>마음 돌아보기 점수</Text>
                  <Text style={s.secBody}>
                    {report.wellbeing.map((w) => `${w.date.slice(5).replace("-", "/")} · ${w.score}점`).join("  /  ")}
                  </Text>
                </View>
              )}

              {/* 펫의 한마디 — 서버 고정 템플릿 */}
              <View style={s.petBox}>
                <Text style={s.petComment}>🐾 {report.pet_comment}</Text>
              </View>
            </ScrollView>
          )}
          <Pressable style={s.closeBtn} onPress={onClose}>
            <Text style={s.closeText}>닫기</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  dim: { flex: 1, backgroundColor: "#00000066", alignItems: "center", justifyContent: "center", padding: 22 },
  card: {
    width: "100%",
    backgroundColor: "#FFFDF6",
    borderRadius: radius.card,
    padding: 20,
    gap: 12,
    ...shadow,
  },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  error: { fontSize: 13.5, color: colors.subtext, textAlign: "center", marginVertical: 24, lineHeight: 20 },
  statRow: { flexDirection: "row", gap: 8 },
  statBox: {
    flex: 1,
    backgroundColor: "#F7F0DF",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    gap: 2,
  },
  statIcon: { fontSize: 15 },
  statNum: { fontSize: 17, fontWeight: "800", color: colors.text },
  statName: { fontSize: 10.5, color: colors.subtext },
  daysLine: { fontSize: 13.5, color: colors.text, textAlign: "center" },
  daysNum: { fontWeight: "800", color: "#5F9268" },
  section: { gap: 6 },
  secTitle: { fontSize: 13.5, fontWeight: "800", color: colors.text },
  secBody: { fontSize: 13, color: colors.text, lineHeight: 19 },
  palette: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  palItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  palDot: { width: 10, height: 10, borderRadius: 5 },
  palText: { fontSize: 12, color: colors.text },
  moment: { fontSize: 13, color: colors.text, lineHeight: 20 },
  momentDate: { fontSize: 11, color: colors.subtext },
  petBox: { backgroundColor: "#F2E3C2", borderRadius: 12, padding: 12 },
  petComment: { fontSize: 13.5, color: "#5A4A32", lineHeight: 20, fontWeight: "600" },
  closeBtn: { backgroundColor: colors.chip, borderRadius: radius.pill, paddingVertical: 11, alignItems: "center" },
  closeText: { fontWeight: "700", color: colors.text },
});
