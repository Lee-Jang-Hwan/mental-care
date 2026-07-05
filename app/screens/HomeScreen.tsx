/**
 * 홈 — 숲에 사는 펫 (무디 레퍼런스: 고정 단일 화면, 팝업 구조).
 *  풀스크린 숲 씬 / 왼쪽 세로 아이콘 / 미션·안전은 팝업 / 하단 체크인 CTA
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import BreathingOverlay from "../components/BreathingOverlay";
import ChatOverlay from "../components/ChatOverlay";
import RetroOverlay from "../components/RetroOverlay";
import ForestScene from "../components/ForestScene";
import PetAvatar from "../components/PetAvatar";
import PetHouse from "../components/PetHouse";
import SafetyCard from "../components/SafetyCard";
import { ErrorView, LoadingView } from "../components/StatusViews";
import { api, CheckinResponse, Mission, PetHome, RetroStatus } from "../lib/api";
import { colors, radius, shadow, timeTheme } from "../lib/theme";
import PetSettingsScreen from "./PetSettingsScreen";

interface Props {
  onCheckin: () => void;
  onTrend: () => void;
  onLogout: () => void;
  onPetName: (name: string) => void;
  speech?: CheckinResponse | null;
}

const STATE_COMMENT: Record<string, string> = {
  positive_high: "기분 좋아서 폴짝폴짝",
  positive_low: "숲에서 편안하게 쉬는 중",
  negative_high: "안절부절… 그래도 곁을 지키는 중",
  negative_low: "당신 곁에 폭 붙어 있어요",
  neutral: "무던하게 숲을 거니는 중",
};

export default function HomeScreen({ onCheckin, onTrend, onLogout, onPetName, speech }: Props) {
  const [home, setHome] = useState<PetHome | null>(null);
  const [mission, setMission] = useState<Mission | null>(null);
  const [missionOpen, setMissionOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [retro, setRetro] = useState<RetroStatus | null>(null);
  const [retroOpen, setRetroOpen] = useState(false);
  const [missionBusy, setMissionBusy] = useState(false);
  const [speechVisible, setSpeechVisible] = useState(true);
  const [followupInput, setFollowupInput] = useState("");
  const [followupThread, setFollowupThread] = useState<{ user: string; pet: string }[]>([]);
  const [followupBusy, setFollowupBusy] = useState(false);
  const followupBusyRef = useRef(false);
  const [breathingOpen, setBreathingOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = timeTheme();

  const refresh = useCallback(() => {
    api.petHome().then(setHome).catch((e: Error) => setError(e.message));
    api.missionToday().then(setMission).catch(() => {});
    api.retroStatus().then(setRetro).catch(() => {});
  }, []);

  useEffect(refresh, [refresh, speech]);
  useEffect(() => {
    setSpeechVisible(true);
    setFollowupInput("");
    setFollowupThread([]);
  }, [speech]);

  const sendFollowup = async () => {
    const text = followupInput.trim();
    if (!text || followupBusyRef.current || !speech) return;
    followupBusyRef.current = true;
    setFollowupBusy(true);
    setFollowupInput("");
    try {
      const res = await api.checkinFollowup(speech.checkin_id, text);
      setFollowupThread((prev) => [...prev, { user: text, pet: res.reply }]);
    } catch {
      setFollowupThread((prev) => [
        ...prev,
        { user: text, pet: "앗, 잠깐 연결이 흔들렸어. 다시 한 번 말해줄래?" },
      ]);
    } finally {
      followupBusyRef.current = false;
      setFollowupBusy(false);
    }
  };

  const missionBusyRef = useRef(false); // 더블탭 가드
  const nextMission = async () => {
    if (missionBusyRef.current) return;
    missionBusyRef.current = true;
    setMissionBusy(true);
    try {
      setMission(await api.missionNext());
    } catch {}
    missionBusyRef.current = false;
    setMissionBusy(false);
  };
  const completeMission = async () => {
    if (missionBusyRef.current || mission?.status === "done") return;
    missionBusyRef.current = true;
    setMissionBusy(true);
    try {
      setMission(await api.missionComplete());
    } catch {}
    missionBusyRef.current = false;
    setMissionBusy(false);
  };

  if (!home) {
    if (error) {
      return (
        <ErrorView
          message={error}
          onRetry={() => {
            setError(null);
            refresh();
          }}
        />
      );
    }
    return <LoadingView message="숲으로 가는 중…" />;
  }

  const st = home.pet_state;
  return (
    <View style={{ flex: 1 }}>
      <ForestScene t={t} />

      {/* 상단: 인사말 필 (하늘 위 가독성용 반투명) — 채팅 중엔 숨김 */}
      {!chatOpen && (
      <View style={s.greetingWrap}>
        <View style={s.greetingPill}>
          <Text style={s.greeting}>
            {t.greeting}{home.nickname ? `, ${home.nickname}` : ""} {t.emoji}
          </Text>
          <Text style={s.capsuleText}>
            {home.emotion ? `지금 ${home.emotion}` : "오늘 기분은 아직 몰라요"}
            {" · "}
            {home.checked_in_today ? "체크인 ✓" : "체크인 전"}
          </Text>
        </View>
      </View>
      )}

      {/* 왼쪽 세로 아이콘 — 채팅 중엔 숨김 */}
      {!chatOpen && (
      <View style={s.leftRail}>
        <Pressable style={s.iconBtn} onPress={onTrend} hitSlop={6}>
          <Text style={s.icon}>🌤️</Text>
        </Pressable>
        <Pressable style={s.iconBtn} onPress={() => setChatOpen(true)} hitSlop={6}>
          <Text style={s.icon}>💬</Text>
        </Pressable>
        <Pressable style={s.iconBtn} onPress={() => setMissionOpen(true)} hitSlop={6}>
          <Text style={s.icon}>🌱</Text>
          {mission?.status === "pending" && <View style={s.badge} />}
        </Pressable>
      </View>
      )}

      {/* 펫의 집 — 터치하면 설정 (⚙️ 대체) */}
      {!chatOpen && !settingsOpen && (
        <View style={s.houseWrap}>
          <PetHouse size={142} petName={home.pet_name} onPress={() => setSettingsOpen(true)} />
        </View>
      )}

      {/* 펫 말풍선 (체크인 응답) — A1 후속 대화가 이 안에서 일어난다 */}
      {!chatOpen && speech && speechVisible && (
        <View style={s.speechWrap}>
          <View style={s.speechBubble}>
            <View style={s.speechHeader}>
              <Text style={s.speechText}>{speech.pet_reply}</Text>
              <Pressable onPress={() => setSpeechVisible(false)} hitSlop={10}>
                <Text style={s.speechClose}>✕</Text>
              </Pressable>
            </View>

            {/* 함께 숨쉬기 제안 (긴장 4+) */}
            {speech.suggest_breathing && followupThread.length === 0 && (
              <Pressable style={s.breathBtn} onPress={() => setBreathingOpen(true)}>
                <Text style={s.breathBtnText}>🫁 {home.pet_name}랑 같이 숨쉬기 (1분)</Text>
              </Pressable>
            )}

            {/* 후속 질문 + 미니 대화 스레드 — 입력창은 닫기 전까지 유지 */}
            {speech.followup_question && (
              <>
                <Text style={s.followupQ}>{speech.followup_question}</Text>
                {followupThread.length > 0 && (
                  <ScrollView style={s.threadScroll} nestedScrollEnabled>
                    {followupThread.map((turn, i) => (
                      <View key={i}>
                        <View style={s.threadUser}>
                          <Text style={s.threadUserText}>{turn.user}</Text>
                        </View>
                        <View style={s.followupReplyBox}>
                          <Text style={s.speechText}>{turn.pet}</Text>
                        </View>
                      </View>
                    ))}
                  </ScrollView>
                )}
                <View style={s.followupRow}>
                  <TextInput
                    style={s.followupInput}
                    placeholder={
                      followupThread.length === 0 ? "편하게 답해봐요 (선택)" : "더 얘기해도 돼요"
                    }
                    placeholderTextColor={colors.subtext}
                    value={followupInput}
                    onChangeText={setFollowupInput}
                    multiline
                    editable={!followupBusy}
                  />
                  <Pressable
                    style={[s.followupSend, (followupBusy || !followupInput.trim()) && { opacity: 0.4 }]}
                    onPress={sendFollowup}
                    disabled={followupBusy}
                  >
                    {followupBusy ? (
                      <ActivityIndicator size="small" color={colors.primaryText} />
                    ) : (
                      <Text style={s.followupSendText}>↑</Text>
                    )}
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      )}

      {/* 펫 — 잔디 위에서 산책 */}
      <View style={s.petArea} pointerEvents="none">
        <PetAvatar
          species={home.pet_species}
          quadrant={st.quadrant}
          intensity={st.intensity}
          costume={home.pet_costume}
          size={92}
          wander
        />
        <View style={s.nameTag}>
          <Text style={s.petName}>{home.pet_name}</Text>
          <Text style={s.stateComment}>{STATE_COMMENT[st.quadrant]}</Text>
        </View>
      </View>

      {/* 주간 회고 초대 — 주 1회, 기록 있는 주에만 */}
      {!chatOpen && retro?.available && (
        <Pressable style={s.retroCard} onPress={() => setRetroOpen(true)}>
          <Text style={s.retroText}>🌙 이번 주 마음 돌아보기</Text>
          <Text style={s.retroSub}>{home.pet_name}가 한 주를 같이 정리하고 싶어해요</Text>
        </Pressable>
      )}

      {/* 하단 CTA — 채팅 중엔 숨김 */}
      {!chatOpen && (
      <Pressable style={s.cta} onPress={onCheckin}>
        <Text style={s.ctaText}>
          {home.checked_in_today ? "오늘 마음 더 남기기" : "오늘 하루 어땠어?"}
        </Text>
      </Pressable>
      )}

      {/* 대화 오버레이 — 숲과 펫이 뒤로 비침 */}
      {chatOpen && (
        <ChatOverlay petName={home.pet_name} onClose={() => setChatOpen(false)} />
      )}

      {/* 주간 회고 오버레이 */}
      {retroOpen && retro && (
        <RetroOverlay
          petName={home.pet_name}
          status={retro}
          onClose={() => setRetroOpen(false)}
          onDone={refresh}
        />
      )}

      {/* 함께 숨쉬기 (A2) */}
      {breathingOpen && (
        <BreathingOverlay
          petName={home.pet_name}
          petSpecies={home.pet_species}
          onClose={() => setBreathingOpen(false)}
        />
      )}

      {/* 설정 시트 — 집을 두드리면 열림 (홈 데이터로 즉시 렌더) */}
      {settingsOpen && (
        <PetSettingsScreen
          initial={{
            species: home.pet_species,
            costume: home.pet_costume,
            petName: home.pet_name,
            nickname: home.nickname ?? "",
            speechStyle: home.speech_style,
          }}
          onClose={() => setSettingsOpen(false)}
          onLogout={onLogout}
          onDone={(name) => {
            onPetName(name);
            setSettingsOpen(false);
            refresh();
          }}
        />
      )}

      {/* 미션 팝업 */}
      <Modal visible={missionOpen} transparent animationType="fade" onRequestClose={() => setMissionOpen(false)}>
        <Pressable style={s.modalDim} onPress={() => setMissionOpen(false)}>
          <Pressable style={s.modalCard} onPress={() => {}}>
            <Text style={s.missionLabel}>오늘의 미션 🌱</Text>
            {mission ? (
              <>
                <Text style={[s.missionTitle, mission.status === "done" && s.missionDone]}>
                  {mission.title}
                </Text>
                {mission.status === "done" && mission.celebration ? (
                  <>
                    <Text style={s.missionWhy}>
                      {home.pet_name}: “{mission.celebration}”
                    </Text>
                    {mission.unlocked_costume && (
                      <Text style={s.unlockText}>
                        🎉 새 코스튬이 열렸어요! ⚙️ 설정에서 입혀보세요
                      </Text>
                    )}
                  </>
                ) : (
                  mission.why && <Text style={s.missionWhy}>{mission.why}</Text>
                )}
                <Pressable
                  style={[s.missionBtn, mission.status === "done" && s.missionBtnDone]}
                  onPress={completeMission}
                  disabled={missionBusy || mission.status === "done"}
                >
                  <Text style={s.missionBtnText}>
                    {mission.status === "done" ? "완료했어요 ✓" : "했어요!"}
                  </Text>
                </Pressable>
                {mission.status === "done" && mission.can_more && (
                  <Pressable style={s.moreBtn} onPress={nextMission} disabled={missionBusy}>
                    <Text style={s.moreBtnText}>🌱 하나 더 받기</Text>
                  </Pressable>
                )}
              </>
            ) : (
              <ActivityIndicator />
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* 안전 팝업 (L2/L3 체크인 후) */}
      <Modal
        visible={!!speech?.safety && speechVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSpeechVisible(false)}
      >
        <View style={s.modalDim}>
          <View style={[s.modalCard, { gap: 10 }]}>
            {speech?.safety && <SafetyCard safety={speech.safety} />}
            <Pressable style={s.missionBtn} onPress={() => setSpeechVisible(false)}>
              <Text style={s.missionBtnText}>닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  greetingWrap: { position: "absolute", top: 62, left: 0, right: 0, alignItems: "center" },
  greetingPill: {
    backgroundColor: "#ffffffcc",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 9,
    alignItems: "center",
    gap: 2,
    ...shadow,
  },
  greeting: { fontSize: 15, fontWeight: "700", color: colors.text },
  capsuleText: { fontSize: 11.5, color: colors.subtext },
  leftRail: { position: "absolute", left: 14, top: "26%", gap: 12 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#ffffffc9",
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  icon: { fontSize: 19 },
  badge: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#E8875C",
  },
  speechWrap: { position: "absolute", top: "11%", left: 24, right: 24, alignItems: "center" },
  speechBubble: {
    backgroundColor: "#ffffffee",
    borderRadius: radius.bubble,
    borderBottomLeftRadius: 6,
    padding: 15,
    maxWidth: "100%",
    gap: 6,
    ...shadow,
  },
  speechText: { fontSize: 15, lineHeight: 22, color: colors.text, flex: 1 },
  speechHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  speechClose: { fontSize: 14, color: colors.subtext, fontWeight: "700", padding: 2 },
  followupQ: {
    fontSize: 14.5,
    lineHeight: 21,
    color: colors.text,
    fontWeight: "600",
    marginTop: 10,
    backgroundColor: colors.chip,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  followupRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 8 },
  followupInput: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 9,
    maxHeight: 90,
    fontSize: 14.5,
    color: colors.text,
  },
  followupSend: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  followupSendText: { color: colors.primaryText, fontSize: 17, fontWeight: "700" },
  threadScroll: { maxHeight: 190, marginTop: 4 },
  threadUser: {
    alignSelf: "flex-end",
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 8,
    maxWidth: "85%",
  },
  threadUserText: { color: colors.primaryText, fontSize: 14, lineHeight: 20 },
  followupReplyBox: {
    marginTop: 10,
    backgroundColor: "#F2E3C2",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  breathBtn: {
    marginTop: 10,
    backgroundColor: "#DCE9F5",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  breathBtnText: { fontSize: 14, fontWeight: "700", color: "#3A5A7A" },
  petArea: {
    position: "absolute",
    bottom: "17%",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  nameTag: { alignItems: "center", marginTop: 6, gap: 1 },
  petName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#fff",
    textShadowColor: "#00000055",
    textShadowRadius: 4,
  },
  stateComment: {
    fontSize: 11.5,
    color: "#ffffffdd",
    textShadowColor: "#00000044",
    textShadowRadius: 3,
  },
  houseWrap: {
    position: "absolute",
    right: 14,
    bottom: "27%",
  },
  retroCard: {
    position: "absolute",
    bottom: 96,
    left: 22,
    right: 22,
    backgroundColor: "#4A4238E6",
    borderRadius: radius.card,
    paddingVertical: 12,
    alignItems: "center",
    gap: 2,
    ...shadow,
  },
  retroText: { color: "#FBF7F0", fontSize: 14.5, fontWeight: "700" },
  retroSub: { color: "#FBF7F0AA", fontSize: 11.5 },
  cta: {
    position: "absolute",
    bottom: 34,
    left: 22,
    right: 22,
    backgroundColor: "#ffffffe3",
    borderRadius: 999,
    paddingVertical: 15,
    alignItems: "center",
    ...shadow,
  },
  ctaText: { color: colors.text, fontSize: 15.5, fontWeight: "700" },
  modalDim: {
    flex: 1,
    backgroundColor: "#00000055",
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
  },
  modalCard: {
    width: "100%",
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 20,
    gap: 8,
    ...shadow,
  },
  missionLabel: { fontSize: 13, color: colors.subtext, fontWeight: "600" },
  missionTitle: { fontSize: 17, fontWeight: "700", color: colors.text, lineHeight: 24 },
  missionDone: { textDecorationLine: "line-through", color: colors.subtext },
  missionWhy: { fontSize: 13, color: colors.subtext, lineHeight: 19 },
  unlockText: { fontSize: 13, color: "#B8860B", fontWeight: "700", marginTop: 4 },
  moreBtn: {
    backgroundColor: colors.chip,
    borderRadius: radius.chip,
    paddingVertical: 9,
    alignItems: "center",
    marginTop: 8,
  },
  moreBtnText: { fontSize: 13, fontWeight: "700", color: colors.text },
  missionBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.chip,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 8,
  },
  missionBtnDone: { backgroundColor: colors.chip },
  missionBtnText: { fontWeight: "700", color: colors.text },
  error: { color: colors.danger, padding: 20, textAlign: "center" },
});
