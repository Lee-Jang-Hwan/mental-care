/**
 * 홈 — 펫이 사는 공간. 마지막 체크인이 펫의 표정·활력으로 비친다 (감정 거울).
 */
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import PetAvatar from "../components/PetAvatar";
import SafetyCard from "../components/SafetyCard";
import { api, Mission, PetHome, SafetyPayload } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

interface Props {
  onCheckin: () => void;
  onChat: () => void;
  onTrend: () => void;
  onSettings: () => void;
  speech?: { text: string; safety: SafetyPayload | null } | null;
}

const STATE_COMMENT: Record<string, string> = {
  positive_high: "기분 좋아서 폴짝폴짝 뛰고 있어요",
  positive_low: "곁에서 편안하게 쉬고 있어요",
  negative_high: "안절부절… 그래도 곁을 지키고 있어요",
  negative_low: "당신 곁에 폭 붙어 있어요",
  neutral: "무던하게 당신을 기다리고 있어요",
};

export default function HomeScreen({ onCheckin, onChat, onTrend, onSettings, speech }: Props) {
  const [home, setHome] = useState<PetHome | null>(null);
  const [mission, setMission] = useState<Mission | null>(null);
  const [missionBusy, setMissionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    api.petHome().then(setHome).catch((e: Error) => setError(e.message));
    api.missionToday().then(setMission).catch(() => {});
  }, []);

  useEffect(refresh, [refresh, speech]);

  const completeMission = async () => {
    if (missionBusy || mission?.status === "done") return;
    setMissionBusy(true);
    try {
      setMission(await api.missionComplete());
    } catch {}
    setMissionBusy(false);
  };

  if (!home) {
    return (
      <View style={s.center}>
        {error ? <Text style={s.error}>{error}</Text> : <ActivityIndicator />}
      </View>
    );
  }

  const st = home.pet_state;
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={s.page}>
      <View style={s.topRow}>
        <Text style={s.greeting}>
          {home.nickname ? `${home.nickname}, 안녕` : "안녕"} 🌿
        </Text>
        <Pressable onPress={onSettings} hitSlop={10} style={s.gearBtn}>
          <Text style={{ fontSize: 20 }}>⚙️</Text>
        </Pressable>
      </View>

      {/* 펫 공간 */}
      <View style={[s.petSpace, { backgroundColor: st.color + "26" }]}>
        {speech && (
          <View style={s.speechBubble}>
            <Text style={s.speechText}>{speech.text}</Text>
          </View>
        )}
        <PetAvatar
          species={home.pet_species}
          quadrant={st.quadrant}
          intensity={st.intensity}
          size={72}
          bg={st.color + "44"}
        />
        <Text style={s.petName}>{home.pet_name}</Text>
        <Text style={s.stateComment}>{STATE_COMMENT[st.quadrant]}</Text>
      </View>

      {speech?.safety && <SafetyCard safety={speech.safety} />}

      {/* 상태 카드 */}
      <View style={s.statRow}>
        <View style={s.statCard}>
          <Text style={s.statLabel}>지금 기분</Text>
          <Text style={s.statValue}>{home.emotion ?? "아직 몰라요"}</Text>
        </View>
        <View style={s.statCard}>
          <Text style={s.statLabel}>표정 · 활력</Text>
          <Text style={s.statValue}>{st.expression} · {st.energy}</Text>
        </View>
      </View>
      <View style={s.statRow}>
        <View style={s.statCard}>
          <Text style={s.statLabel}>오늘 체크인</Text>
          <Text style={s.statValue}>{home.checked_in_today ? "완료 ✓" : "아직"}</Text>
        </View>
        <View style={s.statCard}>
          <Text style={s.statLabel}>함께한 기록</Text>
          <Text style={s.statValue}>{home.checkin_count}번</Text>
        </View>
      </View>

      {/* 오늘의 미션 */}
      {mission && (
        <View style={s.missionCard}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={s.missionLabel}>오늘의 미션 🌱</Text>
            <Text style={[s.missionTitle, mission.status === "done" && s.missionDone]}>
              {mission.title}
            </Text>
            {mission.status === "done" && mission.celebration ? (
              <Text style={s.missionWhy}>{home.pet_name}: “{mission.celebration}”</Text>
            ) : (
              mission.why && <Text style={s.missionWhy}>{mission.why}</Text>
            )}
          </View>
          <Pressable
            style={[s.missionBtn, mission.status === "done" && s.missionBtnDone]}
            onPress={completeMission}
            disabled={missionBusy || mission.status === "done"}
          >
            <Text style={s.missionBtnText}>
              {mission.status === "done" ? "✓" : "했어요!"}
            </Text>
          </Pressable>
        </View>
      )}

      {/* 액션 */}
      <Pressable style={s.primaryBtn} onPress={onCheckin}>
        <Text style={s.primaryBtnText}>
          {home.checked_in_today ? "오늘 마음 더 남기기" : "오늘 하루 어땠어?"}
        </Text>
      </Pressable>
      <Pressable style={s.secondaryBtn} onPress={onChat}>
        <Text style={s.secondaryBtnText}>💬 {home.pet_name}에게 말 걸기</Text>
      </Pressable>
      <Pressable style={s.secondaryBtn} onPress={onTrend}>
        <Text style={s.secondaryBtnText}>🌤️ 마음 기록 보기</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, paddingTop: 70, paddingBottom: 50, gap: 14 },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  greeting: { fontSize: 22, fontWeight: "700", color: colors.text },
  gearBtn: { padding: 4 },
  petSpace: {
    borderRadius: radius.card,
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 8,
  },
  speechBubble: {
    backgroundColor: colors.petBubble,
    borderRadius: radius.bubble,
    borderBottomLeftRadius: 6,
    padding: 14,
    marginBottom: 10,
    maxWidth: "94%",
    ...shadow,
  },
  speechText: { fontSize: 15, lineHeight: 22, color: colors.text },
  petName: { fontSize: 19, fontWeight: "700", color: colors.text, marginTop: 4 },
  stateComment: { fontSize: 13, color: colors.subtext },
  statRow: { flexDirection: "row", gap: 12 },
  statCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 16,
    gap: 4,
    ...shadow,
  },
  statLabel: { fontSize: 12, color: colors.subtext },
  statValue: { fontSize: 15, fontWeight: "600", color: colors.text },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.card,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 6,
  },
  primaryBtnText: { color: colors.primaryText, fontSize: 16, fontWeight: "700" },
  secondaryBtn: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    paddingVertical: 15,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
  },
  secondaryBtnText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  error: { color: colors.danger, padding: 20, textAlign: "center" },
  missionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 16,
    borderWidth: 1.5,
    borderColor: colors.accent + "55",
    ...shadow,
  },
  missionLabel: { fontSize: 12, color: colors.subtext, fontWeight: "600" },
  missionTitle: { fontSize: 15, fontWeight: "700", color: colors.text, lineHeight: 21 },
  missionDone: { textDecorationLine: "line-through", color: colors.subtext },
  missionWhy: { fontSize: 12, color: colors.subtext, lineHeight: 17 },
  missionBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.chip,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  missionBtnDone: { backgroundColor: colors.chip },
  missionBtnText: { fontWeight: "700", color: colors.text },
});
