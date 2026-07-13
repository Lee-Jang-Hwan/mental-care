/**
 * 마음 웰빙 체크 (K-WHO-5) — 2주에 한 번, 펫이 다정하게 묻는 5문항.
 * 근거: 멘탈케어_프로토콜.md §2 (측정 없이는 "케어가 됐는가"에 답할 수 없다)
 * ⚠️ 비임상: 점수는 진단이 아니다 — 펫의 따뜻한 반영 + 추이만.
 */
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { api, WellbeingStatus } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

interface Result {
  score: number;
  delta: number | null;
  pet_comment: string;
}

export default function WellbeingOverlay({
  petName,
  status,
  onClose,
}: {
  petName: string;
  status: WellbeingStatus;
  onClose: () => void;
}) {
  const [step, setStep] = useState(-1); // -1 = 인트로
  const [answers, setAnswers] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const pick = async (choiceIdx: number) => {
    const score = 5 - choiceIdx; // 선택지 순서(항상→전혀)를 점수(5→0)로
    const next = [...answers, score];
    if (next.length < status.questions.length) {
      setAnswers(next);
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      setResult(await api.wellbeingSubmit(next));
    } catch {
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.dim}>
      <View style={s.card}>
        {busy ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: 40 }} />
        ) : result ? (
          <>
            <Text style={s.scoreLabel}>지난 2주의 마음 웰빙</Text>
            <Text style={s.score}>{result.score}</Text>
            {result.delta !== null && (
              <Text style={s.delta}>
                지난번보다 {result.delta > 0 ? `+${result.delta} 🌱` : result.delta < 0 ? `${result.delta}` : "그대로"}
              </Text>
            )}
            <Text style={s.comment}>{result.pet_comment}</Text>
            <Pressable style={s.btn} onPress={onClose}>
              <Text style={s.btnText}>고마워</Text>
            </Pressable>
          </>
        ) : step === -1 ? (
          <>
            <Text style={s.title}>🌤️ 마음 날씨 체크</Text>
            <Text style={s.intro}>
              {petName}가 2주에 한 번, 네 마음이 어떻게 지내는지 궁금해해요.{"\n"}
              지난 2주를 떠올리며 가볍게 답해주세요. (1분)
            </Text>
            <Pressable style={s.btn} onPress={() => setStep(0)}>
              <Text style={s.btnText}>시작하기</Text>
            </Pressable>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={s.skip}>다음에 할래요</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={s.progress}>{step + 1} / {status.questions.length}</Text>
            <Text style={s.question}>지난 2주 동안…{"\n"}"{status.questions[step]}"</Text>
            <View style={s.choices}>
              {status.choices.map((c, i) => (
                <Pressable key={c} style={s.choice} onPress={() => pick(i)}>
                  <Text style={s.choiceText}>{c}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#00000066",
    alignItems: "center",
    justifyContent: "center",
    padding: 26,
    zIndex: 60,
    elevation: 30,
  },
  card: {
    width: "100%",
    backgroundColor: colors.bg,
    borderRadius: radius.card,
    padding: 24,
    alignItems: "center",
    gap: 10,
    ...shadow,
  },
  title: { fontSize: 20, fontWeight: "800", color: colors.text },
  intro: { fontSize: 13.5, color: colors.subtext, textAlign: "center", lineHeight: 21 },
  progress: { fontSize: 12, color: colors.subtext },
  question: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
    lineHeight: 24,
    marginVertical: 6,
  },
  choices: { width: "100%", gap: 7 },
  choice: {
    backgroundColor: colors.chip,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  choiceText: { fontSize: 15, color: colors.text, fontWeight: "600" },
  scoreLabel: { fontSize: 13.5, color: colors.subtext },
  score: { fontSize: 44, fontWeight: "800", color: colors.text },
  delta: { fontSize: 13.5, color: colors.subtext },
  comment: { fontSize: 15, color: colors.text, textAlign: "center", lineHeight: 22, marginTop: 4 },
  btn: {
    backgroundColor: colors.primary,
    borderRadius: radius.card,
    paddingHorizontal: 44,
    paddingVertical: 13,
    marginTop: 8,
  },
  btnText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  skip: { fontSize: 12, color: colors.subtext, textDecorationLine: "underline", padding: 4 },
});
