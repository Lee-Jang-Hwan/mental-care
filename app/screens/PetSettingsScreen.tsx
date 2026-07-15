/** 펫 설정 — 종류·이름·호칭·말투를 앱 안에서 변경. */
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import PetAvatar from "../components/PetAvatar";
import PetSprite from "../components/PetSprite";
import { CostumeStatus, api } from "../lib/api";
import {
  CHEER_DEFAULT_HOURS,
  cancelReminder,
  getCheerHours,
  getReminderHour,
  scheduleCheer,
  scheduleDaily,
  sendTestNotification,
} from "../lib/notifications";
import { COSTUMES, Costume, SPECIES, Species } from "../lib/pets";
import { colors, radius, shadow } from "../lib/theme";

// 알림 시간 선택지 (설계: 저녁 기본)
const REMINDER_HOURS = [
  { hour: 8, label: "아침 8시" },
  { hour: 12, label: "낮 12시" },
  { hour: 19, label: "저녁 7시" },
  { hour: 21, label: "밤 9시" },
  { hour: 22, label: "밤 10시" },
];

export interface SettingsInitial {
  species: string;
  costume: string;
  petName: string;
  nickname: string;
  speechStyle: "반말" | "존댓말";
}

export default function PetSettingsScreen({
  onDone,
  onClose,
  onLogout,
  onPlus,
  onReplayTour,
  initial,
}: {
  onDone: (petName: string) => void;
  onClose: () => void;
  onLogout: () => void;
  onPlus?: () => void; // 위미 플러스 미리보기 열기 (수익화 1단계)
  onReplayTour?: () => void; // 숲 사용법 다시 보기 — 투어를 다시 ❗ 큐로
  initial?: SettingsInitial; // 홈이 이미 가진 데이터 → 즉시 렌더 (로딩 없음)
}) {
  const [species, setSpecies] = useState<Species>((initial?.species as Species) ?? "hamster");
  const [costume, setCostume] = useState<Costume>((initial?.costume as Costume) ?? "none");
  const [petName, setPetName] = useState(initial?.petName ?? "");
  const [nickname, setNickname] = useState(initial?.nickname ?? "");
  const [speechStyle, setSpeechStyle] = useState<"반말" | "존댓말">(initial?.speechStyle ?? "반말");
  const [loaded, setLoaded] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reminderHour, setReminderHour] = useState<number | null>(null);
  const [costumeStat, setCostumeStat] = useState<CostumeStatus | null>(null);
  const [reminderMsg, setReminderMsg] = useState<string | null>(null);
  const [fbText, setFbText] = useState("");
  const [fbMsg, setFbMsg] = useState<string | null>(null);
  const [fbBusy, setFbBusy] = useState(false);
  const [cheerCount, setCheerCount] = useState<number>(0); // 마음 응원 0(끔)/1/2회
  const [cheerMsg, setCheerMsg] = useState<string | null>(null);
  const [gender, setGender] = useState<"male" | "female" | "none">("none");
  const genderTouched = useRef(false); // 사용자가 고른 뒤엔 서버 값으로 덮지 않기

  useEffect(() => {
    if (!initial) {
      // 폴백: 초기값 없이 열렸을 때만 서버에서 로드
      api
        .me()
        .then((me) => {
          setSpecies((me.pet_species as Species) ?? "hamster");
          setCostume((me.pet_costume as Costume) ?? "none");
          setPetName(me.pet_name ?? "");
          setNickname(me.nickname ?? "");
          setSpeechStyle(me.speech_style);
          setLoaded(true);
        })
        .catch((e: Error) => setError(e.message));
    }
    // 잠금 현황·알림 상태는 백그라운드 로드 (UI는 먼저 뜸)
    getReminderHour().then(setReminderHour).catch(() => {});
    getCheerHours().then((h) => setCheerCount(h.length)).catch(() => {});
    api.costumeStatus().then(setCostumeStat).catch(() => {});
    api.me().then((me) => {
      if (!genderTouched.current) setGender(me.gender ?? "none");
    }).catch(() => {});
  }, [initial]);

  const setReminder = async (hour: number | null) => {
    setReminderMsg(null);
    try {
      if (hour === null) {
        await cancelReminder();
        setReminderHour(null);
        setReminderMsg("알림을 껐어요");
        return;
      }
      const ok = await scheduleDaily(hour, petName.trim() || "펫");
      if (ok) {
        setReminderHour(hour);
        setReminderMsg(`매일 ${hour}시에 ${petName.trim() || "펫"}가 살짝 부를게요`);
      } else {
        setReminderMsg("알림 권한이 필요해요 — 폰 설정에서 허용해주세요");
      }
    } catch {
      setReminderMsg("알림 설정 중 문제가 생겼어요 — 다시 시도해주세요");
    }
  };

  const setCheer = async (count: 0 | 1 | 2) => {
    setCheerMsg(null);
    try {
      const ok = await scheduleCheer(CHEER_DEFAULT_HOURS.slice(0, count), petName.trim() || "펫");
      if (ok) {
        setCheerCount(count);
        setCheerMsg(
          count === 0
            ? "응원을 껐어요"
            : count === 1
              ? "하루 한 번, 낮 12시쯤 짧은 응원이 와요"
              : "낮 12시·저녁 6시쯤 하루 두 번 응원이 와요",
        );
      } else {
        setCheerMsg("알림 권한이 필요해요 — 폰 설정에서 허용해주세요");
      }
    } catch {
      setCheerMsg("설정 중 문제가 생겼어요 — 다시 시도해주세요");
    }
  };

  const busyRef = useRef(false); // 더블탭 가드
  // 회원 탈퇴 — 2단 확인 (되돌릴 수 없는 완전 삭제)
  const confirmDelete = () => {
    Alert.alert(
      "정말 탈퇴할까요?",
      "계정과 모든 기록(감정·대화·펫·숲)이 즉시, 완전히 삭제돼요. 되돌릴 수 없어요.",
      [
        { text: "취소", style: "cancel" },
        {
          text: "삭제할래요",
          style: "destructive",
          onPress: () =>
            Alert.alert(
              "마지막 확인이에요",
              `${petName || "펫"}와의 모든 기억이 사라져요. 그래도 진행할까요?`,
              [
                { text: "아니요", style: "cancel" },
                {
                  text: "네, 완전히 삭제해요",
                  style: "destructive",
                  onPress: async () => {
                    if (busyRef.current) return;
                    busyRef.current = true;
                    setBusy(true);
                    try {
                      await api.deleteAccount();
                      onLogout(); // 토큰 정리 + 로그인 화면으로
                    } catch {
                      setError("삭제 중 문제가 생겼어요. 다시 시도해주세요.");
                      busyRef.current = false;
                      setBusy(false);
                    }
                  },
                },
              ],
            ),
        },
      ],
    );
  };

  const save = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const me = await api.updateMe({
        pet_species: species,
        pet_costume: costume,
        pet_name: petName.trim() || undefined,
        nickname: nickname.trim() || undefined,
        speech_style: speechStyle,
        gender,
      });
      onDone(me.pet_name ?? "토리");
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장에 실패했어요");
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={s.dim}>
      <View style={s.sheet}>
        <View style={s.sheetHeader}>
          <Text style={s.title}>우리 집 🏠</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={s.close}>✕</Text>
          </Pressable>
        </View>
        {!loaded ? (
          <View style={s.center}>
            {error ? <Text style={s.error}>{error}</Text> : <ActivityIndicator />}
          </View>
        ) : (
    <>
      {/* 미리보기 — 스크롤 밖 고정 (코스튬 고를 때 항상 보이게) + 모자류 머리 위 여백 */}
      <View style={s.preview}>
        <PetAvatar species={species} quadrant="positive_low" size={72} costume={costume} />
        <Text style={s.previewName}>{petName.trim() || "이름을 지어줘"}</Text>
      </View>

    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">

      <Text style={s.label}>펫 종류</Text>
      <View style={s.speciesRow}>
        {SPECIES.map((sp) => (
          <Pressable
            key={sp.key}
            style={[s.speciesChip, species === sp.key && s.speciesChipOn]}
            onPress={() => setSpecies(sp.key)}
          >
            <PetSprite species={sp.key} quadrant="positive_low" size={38} />
            <Text style={[s.speciesName, species === sp.key && s.speciesNameOn]}>
              {sp.name}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={s.label}>
        코스튬 — 미션을 완료하면 열려요 (지금까지 {costumeStat?.done_total ?? 0}개 완료)
      </Text>
      <View style={s.speciesRow}>
        {COSTUMES.map((c) => {
          const info = costumeStat?.costumes.find((x) => x.key === c.key);
          const locked = info ? !info.unlocked : c.key !== "none";
          return (
            <Pressable
              key={c.key}
              style={[
                s.speciesChip,
                costume === c.key && s.speciesChipOn,
                locked && s.lockedChip,
              ]}
              onPress={() => !locked && setCostume(c.key)}
              disabled={locked}
            >
              <View>
                <View style={locked && s.lockedSprite}>
                  <PetSprite species={species} quadrant="positive_low" costume={c.key} size={38} />
                </View>
                {locked && (
                  <View style={s.lockBadge}>
                    <Text style={s.lockIcon}>🔒</Text>
                  </View>
                )}
              </View>
              <Text style={[s.speciesName, costume === c.key && s.speciesNameOn]}>
                {locked ? (info?.plus ? "✨ 플러스" : `미션 ${info?.required ?? "?"}개`) : c.name}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={s.label}>펫 이름</Text>
      <TextInput
        style={s.input}
        placeholder="예: 몽글"
        placeholderTextColor={colors.subtext}
        value={petName}
        onChangeText={setPetName}
        maxLength={20}
      />

      <Text style={s.label}>펫이 나를 부르는 호칭</Text>
      <TextInput
        style={s.input}
        placeholder="예: 지훈아"
        placeholderTextColor={colors.subtext}
        value={nickname}
        onChangeText={setNickname}
        maxLength={20}
      />

      <Text style={s.label}>나의 성별 — 펫이 나를 헷갈리지 않게</Text>
      <View style={s.toggleRow}>
        {([["male", "남자"], ["female", "여자"], ["none", "비공개"]] as const).map(([key, label]) => (
          <Pressable
            key={key}
            style={[s.toggle, gender === key && s.toggleOn]}
            onPress={() => {
              genderTouched.current = true;
              setGender(key);
            }}
          >
            <Text style={[s.toggleText, gender === key && s.toggleTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={s.label}>펫 말투</Text>
      <View style={s.toggleRow}>
        {(["반말", "존댓말"] as const).map((style) => (
          <Pressable
            key={style}
            style={[s.toggle, speechStyle === style && s.toggleOn]}
            onPress={() => setSpeechStyle(style)}
          >
            <Text style={[s.toggleText, speechStyle === style && s.toggleTextOn]}>
              {style}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={s.label}>마음 날씨 알림 — {petName.trim() || "펫"}가 기다리는 시간</Text>
      <View style={s.reminderRow}>
        <Pressable
          style={[s.reminderChip, reminderHour === null && s.reminderChipOn]}
          onPress={() => setReminder(null)}
        >
          <Text style={[s.reminderText, reminderHour === null && s.reminderTextOn]}>끔</Text>
        </Pressable>
        {REMINDER_HOURS.map((r) => (
          <Pressable
            key={r.hour}
            style={[s.reminderChip, reminderHour === r.hour && s.reminderChipOn]}
            onPress={() => setReminder(r.hour)}
          >
            <Text style={[s.reminderText, reminderHour === r.hour && s.reminderTextOn]}>
              {r.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {reminderMsg && <Text style={s.reminderMsg}>{reminderMsg}</Text>}

      <Text style={s.label}>마음 응원 — {petName.trim() || "펫"}가 가끔 먼저 건네는 한마디</Text>
      <View style={s.reminderRow}>
        {([0, 1, 2] as const).map((n) => (
          <Pressable
            key={n}
            style={[s.reminderChip, cheerCount === n && s.reminderChipOn]}
            onPress={() => setCheer(n)}
          >
            <Text style={[s.reminderText, cheerCount === n && s.reminderTextOn]}>
              {n === 0 ? "끔" : n === 1 ? "하루 1번" : "하루 2번"}
            </Text>
          </Pressable>
        ))}
      </View>
      {cheerMsg && <Text style={s.reminderMsg}>{cheerMsg}</Text>}

      <Pressable
        style={s.testBtn}
        onPress={async () => {
          const ok = await sendTestNotification(petName.trim() || "펫");
          setReminderMsg(
            ok ? "5초 뒤에 테스트 알림이 올 거예요 — 홈 화면으로 나가보세요!" : "알림 권한이 필요해요 — 폰 설정에서 허용해주세요",
          );
        }}
      >
        <Text style={s.testBtnText}>🔔 알림 테스트 (5초 뒤)</Text>
      </Pressable>

      <Pressable
        style={s.testBtn}
        onPress={async () => {
          try {
            await api.resetHomeLayout();
            setReminderMsg("숲의 물건들이 원래 자리로 돌아갔어요 — 홈에서 확인해보세요");
          } catch {
            setReminderMsg("초기화 중 문제가 생겼어요 — 다시 시도해주세요");
          }
        }}
      >
        <Text style={s.testBtnText}>🌲 홈 배치 초기화 (길게 눌러 옮긴 물건들)</Text>
      </Pressable>

      {onReplayTour && (
        <Pressable style={s.testBtn} onPress={onReplayTour}>
          <Text style={s.testBtnText}>📖 숲 사용법 다시 보기 (펫이 안내해줘요)</Text>
        </Pressable>
      )}

      <Pressable style={s.primaryBtn} onPress={save} disabled={busy}>
        <Text style={s.primaryBtnText}>{busy ? "저장 중..." : "저장하기"}</Text>
      </Pressable>
      {error && <Text style={s.error}>{error}</Text>}

      {/* 의견 보내기 — 베타 피드백 채널 (원문은 운영자만 열람) */}
      <Text style={s.label}>💌 의견 보내기</Text>
      <Text style={s.fbNote}>
        불편한 점, 바라는 점 무엇이든 좋아요. 보낸 내용은 위미를 만드는 사람에게만 전달돼요.
      </Text>
      <TextInput
        style={s.fbInput}
        value={fbText}
        onChangeText={setFbText}
        placeholder="이런 점이 좋았어요 / 이건 불편했어요"
        placeholderTextColor={colors.subtext}
        multiline
        maxLength={2000}
      />
      <Pressable
        style={[s.testBtn, (fbBusy || !fbText.trim()) && { opacity: 0.5 }]}
        disabled={fbBusy || !fbText.trim()}
        onPress={async () => {
          setFbBusy(true);
          try {
            await api.sendFeedback(fbText.trim());
            setFbText("");
            setFbMsg("전해졌어요! 소중히 읽을게요 💛");
          } catch (e) {
            setFbMsg(e instanceof Error ? e.message : "지금은 보낼 수 없어요 — 잠시 후 다시 시도해 주세요");
          } finally {
            setFbBusy(false);
            setTimeout(() => setFbMsg(null), 3000);
          }
        }}
      >
        <Text style={s.testBtnText}>보내기</Text>
      </Pressable>
      {fbMsg && <Text style={s.fbMsg}>{fbMsg}</Text>}

      {/* 위미 플러스 — 베타 기간 전면 무료 개방 */}
      <View style={s.plusCard}>
        <Text style={s.plusTitle}>🌟 위미 플러스</Text>
        <Text style={s.plusDesc}>
          매일 만나는 오늘의 동화 · 시즌 코스튬 · 숲 테마 · 상세 마음 리포트
        </Text>
        <Text style={s.plusBadge}>베타 기간엔 모두에게 무료로 열려 있어요 💛</Text>
        <Text style={s.plusNote}>마음 돌봄의 핵심 기능은 앞으로도 영원히 무료입니다.</Text>
        {onPlus && (
          <Pressable style={s.plusCta} onPress={onPlus}>
            <Text style={s.plusCtaText}>출시되면 알려줘 →</Text>
          </Pressable>
        )}
      </View>

      <Pressable style={s.logoutBtn} onPress={onLogout}>
        <Text style={s.logoutText}>로그아웃</Text>
      </Pressable>

      {/* 회원 탈퇴 — 인앱 계정삭제 (2단 확인, 모든 데이터 즉시 파기) */}
      <Pressable style={s.deleteBtn} onPress={confirmDelete} disabled={busy}>
        <Text style={s.deleteText}>회원 탈퇴 — 계정과 모든 기록을 완전히 삭제</Text>
      </Pressable>
    </ScrollView>
    </>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#00000055",
    justifyContent: "flex-end",
    zIndex: 60,
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    maxHeight: "88%",
    paddingBottom: 10,
    ...shadow,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 4,
  },
  close: { fontSize: 16, color: colors.subtext, fontWeight: "700", padding: 4 },
  page: { padding: 20, paddingTop: 8, paddingBottom: 40, gap: 10 },
  center: { paddingVertical: 60, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "700", color: colors.text },
  preview: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderRadius: radius.card,
    paddingTop: 34, // 고깔·천사링이 머리 위로 뻗을 여백
    paddingBottom: 16,
    gap: 8,
    marginBottom: 10,
    ...shadow,
  },
  previewName: { fontSize: 16, fontWeight: "700", color: colors.text },
  label: { fontSize: 13.5, fontWeight: "600", color: colors.subtext, marginTop: 10 },
  speciesRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  speciesChip: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderRadius: radius.input,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingVertical: 10,
    width: "31%",
    gap: 2,
  },
  speciesChipOn: { borderColor: colors.primary, backgroundColor: colors.chip },
  lockedChip: { opacity: 0.75 },
  lockedSprite: { opacity: 0.35 },
  lockBadge: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  lockIcon: { fontSize: 20 },
  speciesName: { fontSize: 12, color: colors.subtext },
  speciesNameOn: { color: colors.text, fontWeight: "700" },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 12,
    color: colors.text,
  },
  toggleRow: { flexDirection: "row", gap: 8 },
  toggle: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.input,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingVertical: 12,
    alignItems: "center",
  },
  toggleOn: { borderColor: colors.primary, backgroundColor: colors.chip },
  toggleText: { color: colors.subtext, fontSize: 13.5 },
  toggleTextOn: { color: colors.text, fontWeight: "700" },
  reminderRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reminderChip: {
    backgroundColor: colors.card,
    borderRadius: radius.chip,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  reminderChipOn: { backgroundColor: colors.chipSelected, borderColor: colors.chipSelected },
  reminderText: { fontSize: 13.5, color: colors.subtext, fontWeight: "600" },
  reminderTextOn: { color: colors.primaryText },
  reminderMsg: { fontSize: 12, color: colors.subtext, marginTop: 2 },
  testBtn: {
    backgroundColor: colors.card,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 11,
    alignItems: "center",
    marginTop: 4,
  },
  testBtnText: { fontSize: 13.5, color: colors.text, fontWeight: "600" },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
  },
  primaryBtnText: { color: colors.primaryText, fontWeight: "800", fontSize: 16 },
  error: { color: colors.danger, textAlign: "center" },
  fbNote: { fontSize: 12, color: colors.subtext, lineHeight: 17, marginTop: -6, marginBottom: 6 },
  fbInput: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#EFE6D2",
    padding: 12,
    minHeight: 84,
    textAlignVertical: "top",
    fontSize: 14,
    color: colors.text,
    marginBottom: 8,
  },
  fbMsg: { fontSize: 12.5, color: "#5F9268", textAlign: "center", marginTop: 6 },
  plusCard: {
    backgroundColor: "#FFF7E2",
    borderRadius: 14,
    padding: 14,
    marginTop: 14,
    gap: 4,
  },
  plusTitle: { fontSize: 15, fontWeight: "800", color: "#7A5A2A" },
  plusDesc: { fontSize: 12, color: "#8A7A5C", lineHeight: 18 },
  plusBadge: { fontSize: 12, fontWeight: "700", color: "#C9822F", marginTop: 2 },
  plusNote: { fontSize: 11, color: colors.subtext },
  plusCta: {
    marginTop: 10,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
  },
  plusCtaText: { color: colors.primaryText, fontSize: 13.5, fontWeight: "800" },
  logoutBtn: { alignItems: "center", paddingVertical: 14, marginTop: 8 },
  logoutText: { fontSize: 13.5, color: colors.subtext, textDecorationLine: "underline" },
  deleteBtn: { alignItems: "center", paddingVertical: 10, marginBottom: 6 },
  deleteText: { fontSize: 12, color: "#A84A3E", textDecorationLine: "underline" },
});
