/** 감정 격자 체크인 (설계 §3) — 완료하면 홈으로 돌아가 펫이 응답한다. */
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
import { api, CheckinResponse } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

const QUADRANTS = [
  { key: "positive_high", label: "🔆 긍정 · 활기", emotions: ["신남", "설렘", "뿌듯", "자신감"] },
  { key: "negative_high", label: "⚡ 부정 · 긴장", emotions: ["불안", "짜증", "화남", "초조"] },
  { key: "positive_low", label: "🌿 긍정 · 평온", emotions: ["편안", "감사", "잔잔", "나른"] },
  { key: "negative_low", label: "🌧️ 부정 · 가라앉음", emotions: ["우울", "무기력", "외로움", "지침"] },
  { key: "neutral", label: "➖ 중립", emotions: ["그냥그럼", "무덤덤"] },
];
const CONTEXT_TAGS = ["학교/일", "관계", "나 자신", "몸/건강", "돈", "그냥/모름"];

export default function CheckinScreen({
  petName,
  onDone,
  onBack,
}: {
  petName: string;
  onDone: (res: CheckinResponse) => void;
  onBack: () => void;
}) {
  const [emotion, setEmotion] = useState<string | null>(null);
  const [intensity, setIntensity] = useState(3);
  const [contextTag, setContextTag] = useState<string | null>(null);
  const [freeText, setFreeText] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 더블탭 가드
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!emotion || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api.checkin({
        emotion,
        intensity,
        context_tag: contextTag ?? undefined,
        free_text: freeText.trim() || undefined,
      });
      onDone(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요");
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable onPress={onBack} hitSlop={12}>
        <Text style={s.back}>‹ 홈</Text>
      </Pressable>
      <Text style={s.question}>오늘 하루 어땠어?</Text>
      <Text style={s.hint}>지금 마음에 제일 가까운 걸 하나 골라줘</Text>

      {QUADRANTS.map((q) => (
        <View key={q.key} style={[s.quadrant, { backgroundColor: colors.quad[q.key] }]}>
          <Text style={s.quadrantLabel}>{q.label}</Text>
          <View style={s.chipRow}>
            {q.emotions.map((e) => (
              <Pressable
                key={e}
                style={[s.chip, emotion === e && s.chipSelected]}
                onPress={() => setEmotion(e)}
              >
                <Text style={[s.chipText, emotion === e && s.chipTextSelected]}>{e}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}

      {emotion && (
        <>
          <Text style={s.sectionLabel}>얼마나 강하게? ({intensity}/5)</Text>
          <View style={s.chipRow}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                style={[s.dot, intensity >= n && s.dotOn]}
                onPress={() => setIntensity(n)}
              >
                <Text style={{ color: intensity >= n ? colors.primaryText : colors.subtext }}>
                  {n}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={s.sectionLabel}>왜? (선택)</Text>
          <View style={s.chipRow}>
            {CONTEXT_TAGS.map((t) => (
              <Pressable
                key={t}
                style={[s.chip, s.chipOnCard, contextTag === t && s.chipSelected]}
                onPress={() => setContextTag(contextTag === t ? null : t)}
              >
                <Text style={[s.chipText, contextTag === t && s.chipTextSelected]}>{t}</Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            style={s.freeText}
            placeholder="한 줄로 말해줘 (선택)"
            placeholderTextColor={colors.subtext}
            multiline
            value={freeText}
            onChangeText={setFreeText}
          />

          <Pressable style={s.primaryBtn} onPress={submit} disabled={busy}>
            <Text style={s.primaryBtnText}>
              {busy ? `${petName}가 듣는 중...` : `${petName}에게 말하기`}
            </Text>
          </Pressable>
          {busy && <ActivityIndicator color={colors.subtext} />}
          {error && <Text style={s.error}>{error}</Text>}
        </>
      )}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, paddingTop: 62, paddingBottom: 60, gap: 10 },
  back: { fontSize: 16, color: colors.subtext, marginBottom: 6 },
  question: { fontSize: 25, fontWeight: "700", textAlign: "center", color: colors.text },
  hint: { fontSize: 13, color: colors.subtext, textAlign: "center", marginBottom: 8 },
  quadrant: { borderRadius: radius.card, padding: 13, gap: 8 },
  quadrantLabel: { fontSize: 13, fontWeight: "600", color: colors.subtext },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    backgroundColor: "#ffffffcc",
    borderRadius: radius.chip,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipOnCard: { backgroundColor: colors.chip },
  chipSelected: { backgroundColor: colors.chipSelected },
  chipText: { fontSize: 14, color: colors.text },
  chipTextSelected: { color: colors.primaryText, fontWeight: "600" },
  sectionLabel: { fontSize: 14, fontWeight: "600", marginTop: 12, color: colors.text },
  dot: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  dotOn: { backgroundColor: colors.primary },
  freeText: {
    backgroundColor: colors.card,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 13,
    minHeight: 72,
    textAlignVertical: "top",
    marginTop: 8,
    color: colors.text,
    ...shadow,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.card,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 12,
  },
  primaryBtnText: { color: colors.primaryText, fontWeight: "700", fontSize: 16 },
  error: { color: colors.danger, textAlign: "center" },
});
