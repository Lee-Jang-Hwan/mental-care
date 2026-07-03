/**
 * 홈 — 펫이 사는 공간. 펫이 주인공, 나머지는 조용히.
 * 시간대별 배경 톤 + 마지막 체크인이 펫의 표정·활력으로 비친다 (감정 거울).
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
import { colors, radius, shadow, timeTheme } from "../lib/theme";

interface Props {
  onCheckin: () => void;
  onChat: () => void;
  onTrend: () => void;
  onSettings: () => void;
  speech?: { text: string; safety: SafetyPayload | null } | null;
}

const STATE_COMMENT: Record<string, string> = {
  positive_high: "기분 좋아서 폴짝폴짝",
  positive_low: "곁에서 편안하게 쉬는 중",
  negative_high: "안절부절… 그래도 곁을 지키는 중",
  negative_low: "당신 곁에 폭 붙어 있어요",
  neutral: "무던하게 기다리는 중",
};

export default function HomeScreen({ onCheckin, onChat, onTrend, onSettings, speech }: Props) {
  const [home, setHome] = useState<PetHome | null>(null);
  const [mission, setMission] = useState<Mission | null>(null);
  const [missionBusy, setMissionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = timeTheme();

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
      <View style={[s.center, { backgroundColor: t.bg }]}>
        {error ? <Text style={s.error}>{error}</Text> : <ActivityIndicator />}
      </View>
    );
  }

  const st = home.pet_state;
  return (
    <ScrollView
      style={{ backgroundColor: t.bg }}
      contentContainerStyle={s.page}
      showsVerticalScrollIndicator={false}
    >
      {/* 상단: 인사말 + 아이콘 바 */}
      <View style={s.topRow}>
        <View>
          <Text style={s.greeting}>
            {t.greeting} {t.emoji}
          </Text>
          {home.nickname && <Text style={s.nickname}>{home.nickname}</Text>}
        </View>
        <View style={s.iconRow}>
          <Pressable style={s.iconBtn} onPress={onTrend} hitSlop={6}>
            <Text style={s.icon}>🌤️</Text>
          </Pressable>
          <Pressable style={s.iconBtn} onPress={onChat} hitSlop={6}>
            <Text style={s.icon}>💬</Text>
          </Pressable>
          <Pressable style={s.iconBtn} onPress={onSettings} hitSlop={6}>
            <Text style={s.icon}>⚙️</Text>
          </Pressable>
        </View>
      </View>

      {/* 펫 공간 — 주인공 */}
      <View style={[s.petSpace, { backgroundColor: t.tint + "66" }]}>
        {speech && (
          <View style={s.speechBubble}>
            <Text style={s.speechText}>{speech.text}</Text>
          </View>
        )}
        <PetAvatar
          species={home.pet_species}
          quadrant={st.quadrant}
          intensity={st.intensity}
          size={84}
          bg={st.color + "3d"}
          wander
        />
        <Text style={s.petName}>{home.pet_name}</Text>
        <Text style={s.stateComment}>{STATE_COMMENT[st.quadrant]}</Text>

        {/* 요약 캡슐 — 카드 4개 대신 조용한 한 줄 */}
        <View style={s.capsule}>
          <Text style={s.capsuleText}>
            {home.emotion ? `지금 ${home.emotion}` : "오늘 기분은 아직 몰라요"}
            {"  ·  "}
            {home.checked_in_today ? "오늘 체크인 ✓" : "체크인 전"}
            {home.checkin_count > 0 ? `  ·  함께 ${home.checkin_count}번째` : ""}
          </Text>
        </View>
      </View>

      {speech?.safety && <SafetyCard safety={speech.safety} />}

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

      {/* 체크인 CTA — 유일한 큰 버튼 */}
      <Pressable style={s.primaryBtn} onPress={onCheckin}>
        <Text style={s.primaryBtnText}>
          {home.checked_in_today ? "오늘 마음 더 남기기" : "오늘 하루 어땠어?"}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, paddingTop: 68, paddingBottom: 50, gap: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  topRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  greeting: { fontSize: 21, fontWeight: "700", color: colors.text },
  nickname: { fontSize: 13, color: colors.subtext, marginTop: 2 },
  iconRow: { flexDirection: "row", gap: 8 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#ffffffbb",
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  icon: { fontSize: 18 },
  petSpace: {
    borderRadius: 28,
    alignItems: "center",
    paddingVertical: 34,
    paddingHorizontal: 18,
    gap: 8,
    minHeight: 330,
    justifyContent: "center",
  },
  speechBubble: {
    backgroundColor: colors.petBubble,
    borderRadius: radius.bubble,
    borderBottomLeftRadius: 6,
    padding: 14,
    marginBottom: 12,
    maxWidth: "94%",
    ...shadow,
  },
  speechText: { fontSize: 15, lineHeight: 22, color: colors.text },
  petName: { fontSize: 20, fontWeight: "700", color: colors.text, marginTop: 6 },
  stateComment: { fontSize: 13, color: colors.subtext },
  capsule: {
    marginTop: 12,
    backgroundColor: "#ffffffaa",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  capsuleText: { fontSize: 12.5, color: colors.subtext },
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
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.card,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 2,
    ...shadow,
  },
  primaryBtnText: { color: colors.primaryText, fontSize: 16, fontWeight: "700" },
  error: { color: colors.danger, padding: 20, textAlign: "center" },
});
