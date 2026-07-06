/**
 * 주간 회고 오버레이 — 주 1회, 펫과 함께 한 주를 돌아보는 시간.
 * 숲이 비치는 팝업 (채팅 오버레이와 같은 결).
 */
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { RetroStatus, SafetyPayload, api } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";
import SafetyCard from "./SafetyCard";

export default function RetroOverlay({
  petName,
  status,
  onClose,
  onDone,
}: {
  petName: string;
  status: RetroStatus;
  onClose: () => void;
  onDone: () => void; // 제출 완료 후 홈 상태 갱신
}) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [reply, setReply] = useState<string | null>(null);
  const [safety, setSafety] = useState<SafetyPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const text = answer.trim();
    if (!text || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api.retroSubmit(text);
      setReply(res.reply);
      setSafety(res.safety);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "잠시 후 다시 시도해주세요");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const w = status.week;
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 60, elevation: 60 }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
          <View style={s.card}>
            <View style={s.headerRow}>
              <Text style={s.title}>🌙 이번 주 마음 돌아보기</Text>
              <Pressable onPress={onClose} hitSlop={12}>
                <Text style={s.close}>✕</Text>
              </Pressable>
            </View>

            {/* 한 주 요약 */}
            <View style={s.summaryRow}>
              <View style={s.summaryChip}>
                <Text style={s.summaryNum}>{w.checkin_days}</Text>
                <Text style={s.summaryLabel}>체크인한 날</Text>
              </View>
              <View style={s.summaryChip}>
                <Text style={s.summaryNum}>
                  {w.top_emotions[0]?.emotion ?? "—"}
                </Text>
                <Text style={s.summaryLabel}>자주 느낀 감정</Text>
              </View>
              <View style={s.summaryChip}>
                <Text style={s.summaryNum}>{w.missions_done}</Text>
                <Text style={s.summaryLabel}>해낸 미션</Text>
              </View>
            </View>

            {/* 펫의 질문 */}
            <View style={s.questionBubble}>
              <Text style={s.questionText}>{status.question}</Text>
              <Text style={s.questionBy}>— {petName}</Text>
            </View>

            {reply === null ? (
              <>
                <TextInput
                  style={s.input}
                  placeholder="천천히, 떠오르는 대로 적어봐요"
                  placeholderTextColor={colors.subtext}
                  multiline
                  value={answer}
                  onChangeText={setAnswer}
                  maxLength={1000}
                />
                <Pressable
                  style={[s.submitBtn, (!answer.trim() || busy) && { opacity: 0.5 }]}
                  onPress={submit}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.primaryText} />
                  ) : (
                    <Text style={s.submitText}>{petName}에게 들려주기</Text>
                  )}
                </Pressable>
                {error && <Text style={s.error}>{error}</Text>}
              </>
            ) : (
              <>
                {/* 펫의 반응 */}
                <View style={s.replyBubble}>
                  <Text style={s.replyText}>{reply}</Text>
                </View>
                {safety && <SafetyCard safety={safety} />}
                <Pressable style={s.submitBtn} onPress={onClose}>
                  <Text style={s.submitText}>이번 주도 수고했어요 🌿</Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: "center", padding: 22, paddingTop: 70 },
  card: {
    backgroundColor: "#FFFFFFF2",
    borderRadius: radius.card,
    padding: 20,
    gap: 14,
    ...shadow,
  },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 17, fontWeight: "700", color: colors.text },
  close: { fontSize: 17, color: colors.subtext, fontWeight: "700", padding: 4 },
  summaryRow: { flexDirection: "row", gap: 8 },
  summaryChip: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.input,
    paddingVertical: 10,
    alignItems: "center",
    gap: 2,
  },
  summaryNum: { fontSize: 15, fontWeight: "800", color: colors.text },
  summaryLabel: { fontSize: 10.5, color: colors.subtext },
  questionBubble: {
    backgroundColor: colors.chip,
    borderRadius: radius.bubble,
    borderTopLeftRadius: 6,
    padding: 14,
    gap: 4,
  },
  questionText: { fontSize: 15.5, lineHeight: 23, color: colors.text, fontWeight: "600" },
  questionBy: { fontSize: 11.5, color: colors.subtext, alignSelf: "flex-end" },
  input: {
    backgroundColor: colors.bg,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    minHeight: 110,
    textAlignVertical: "top",
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.card,
    paddingVertical: 14,
    alignItems: "center",
  },
  submitText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  replyBubble: {
    backgroundColor: "#F2E3C2",
    borderRadius: radius.bubble,
    borderTopLeftRadius: 6,
    padding: 14,
  },
  replyText: { fontSize: 15, lineHeight: 23, color: colors.text },
  error: { color: colors.danger, textAlign: "center", fontSize: 13 },
});
