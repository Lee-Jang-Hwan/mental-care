/**
 * 온보딩 슬라이드 3장 — 소셜 로그인 직후 1회 (P1 온보딩 개편).
 *   1) 필수 동의 + 생년월일 휠 (미성년 → 서버가 계정 삭제 → 안내 후 로그아웃)
 *   2) 닉네임 — 펫이 부를 이름
 *   3) 펫 종류 + 펫 이름
 * 무디 문법: 모든 질문은 캐릭터(알)의 말, 하단에 알 상주, 진행 표시.
 */
import * as WebBrowser from "expo-web-browser";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import BirthdateWheel from "../components/WheelPicker";
import PetSprite from "../components/PetSprite";
import { ApiError, api } from "../lib/api";
import { SPECIES, Species } from "../lib/pets";
import { colors, cta, radius, shadow, space, type } from "../lib/theme";

function Check({
  on,
  onToggle,
  children,
}: {
  on: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable style={s.checkRow} onPress={onToggle} hitSlop={6}>
      <View style={[s.box, on && s.boxOn]}>{on && <Text style={s.boxCheck}>✓</Text>}</View>
      <Text style={s.checkText}>{children}</Text>
    </Pressable>
  );
}

export default function OnboardingScreen({
  onDone,
  onRejected,
}: {
  onDone: () => void;
  onRejected: (message: string) => void; // 미성년 — 계정은 서버가 이미 삭제함
}) {
  const [step, setStep] = useState(0); // 0 동의 / 1 닉네임 / 2 펫
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [sensitive, setSensitive] = useState(false);
  const [birthDate, setBirthDate] = useState("2005-01-01");
  const [nickname, setNickname] = useState("");
  const [species, setSpecies] = useState<Species>("hamster");
  const [petName, setPetName] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const allOn = terms && privacy && sensitive;
  const openDoc = (path: string) => WebBrowser.openBrowserAsync(`https://wemii.kr${path}`);

  const submitConsent = async () => {
    if (busyRef.current) return;
    if (!allOn) {
      setError("필수 동의 3가지를 확인해주세요");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await api.consent({
        birth_date: birthDate,
        agree_terms: terms,
        agree_privacy: privacy,
        agree_sensitive: sensitive,
      });
      setStep(1);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        onRejected("지금은 만 14세 이상만 함께할 수 있어. 조금만 기다려줘 — 그때 꼭 다시 만나 🌱");
        return;
      }
      setError(e instanceof Error ? e.message : "오류가 발생했어요");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const finish = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await api.updateMe({
        nickname: nickname.trim() || undefined,
        pet_name: petName.trim() || undefined,
        pet_species: species,
      });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요");
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled">
      {/* 진행 표시 */}
      <View style={s.dots}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={[s.dot, i === step && s.dotOn]} />
        ))}
      </View>

      {step === 0 && (
        <View style={s.card}>
          <Text style={s.speech}>만나기 전에, 약속 몇 가지만 확인해줄래?</Text>
          <Check on={allOn} onToggle={() => { setTerms(!allOn); setPrivacy(!allOn); setSensitive(!allOn); }}>
            <Text style={s.bold}>모두 동의해요</Text>
          </Check>
          <View style={s.divider} />
          <Check on={terms} onToggle={() => setTerms(!terms)}>
            (필수) <Text style={s.link} onPress={() => openDoc("/terms")}>이용약관</Text>에 동의해요
          </Check>
          <Check on={privacy} onToggle={() => setPrivacy(!privacy)}>
            (필수) <Text style={s.link} onPress={() => openDoc("/privacy")}>개인정보 수집·이용</Text>에 동의해요
          </Check>
          <Check on={sensitive} onToggle={() => setSensitive(!sensitive)}>
            (필수) 감정 기록·대화(민감정보) 처리에 동의해요 — 암호화되어 아무도 볼 수 없어요
          </Check>
          <View style={s.divider} />
          <Text style={s.speechSub}>
            생일을 알려줘 — 만 14세 확인이 필요하고,{"\n"}그리고… 네 생일, 꼭 기억하고 싶어 🎂
          </Text>
          <BirthdateWheel value={birthDate} onChange={setBirthDate} />
          {error && <Text style={s.error}>⚠️ {error}</Text>}
          <Pressable style={s.btn} onPress={submitConsent} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.primaryText} /> :
              <Text style={s.btnText}>동의하고 계속</Text>}
          </Pressable>
        </View>
      )}

      {step === 1 && (
        <View style={s.card}>
          <Text style={s.speech}>반가워! 혹시…{"\n"}내가 너를 뭐라고 부르면 될까?</Text>
          <TextInput
            style={s.input}
            placeholder="닉네임 (예: 지훈)"
            placeholderTextColor={colors.subtext}
            maxLength={12}
            value={nickname}
            onChangeText={setNickname}
          />
          <Pressable style={s.btn} onPress={() => setStep(2)}>
            <Text style={s.btnText}>{nickname.trim() ? "이렇게 불러줘" : "나중에 정할래"}</Text>
          </Pressable>
        </View>
      )}

      {step === 2 && (
        <View style={s.card}>
          <Text style={s.speech}>함께할 친구를 골라줘!</Text>
          <View style={s.speciesRow}>
            {SPECIES.map((sp) => (
              <Pressable
                key={sp.key}
                style={[s.speciesChip, species === sp.key && s.speciesChipOn]}
                onPress={() => setSpecies(sp.key)}
              >
                <PetSprite species={sp.key} quadrant="positive_low" size={36} />
                <Text style={[s.speciesName, species === sp.key && s.speciesNameOn]}>
                  {sp.name}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={s.input}
            placeholder="이 친구의 이름은? (예: 몽글)"
            placeholderTextColor={colors.subtext}
            maxLength={12}
            value={petName}
            onChangeText={setPetName}
          />
          {error && <Text style={s.error}>⚠️ {error}</Text>}
          <Pressable style={s.btn} onPress={finish} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.primaryText} /> :
              <Text style={s.btnText}>숲으로 가기</Text>}
          </Pressable>
        </View>
      )}

      {/* 하단 상주 — 아직 알 (첫 체크인에 부화) */}
      <Text style={s.egg}>🥚</Text>
      <Text style={s.eggHint}>{step === 2 ? "곧 만나!" : "알 속에서 기다리는 중…"}</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: space.xl,
    gap: space.md,
    backgroundColor: colors.bg,
  },
  dots: { flexDirection: "row", gap: 6, marginBottom: space.xs },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.line },
  dotOn: { backgroundColor: colors.primary, width: 22 },
  card: {
    width: "100%",
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.xl,
    gap: space.md,
    ...shadow,
  },
  speech: { ...type.title, color: colors.text, textAlign: "center" },
  speechSub: { ...type.sub, color: colors.subtext, textAlign: "center" },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  box: {
    width: 21, height: 21, borderRadius: 6, borderWidth: 1.5,
    borderColor: colors.line, backgroundColor: "#fff",
    alignItems: "center", justifyContent: "center", marginTop: 1,
  },
  boxOn: { backgroundColor: "#5F9268", borderColor: "#5F9268" },
  boxCheck: { color: "#fff", fontSize: 13, fontWeight: "800", lineHeight: 15 },
  checkText: { ...type.sub, flex: 1, color: colors.text },
  bold: { fontWeight: "800" },
  link: { color: "#4E7C3A", fontWeight: "700", textDecorationLine: "underline" },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 2 },
  input: {
    ...type.body,
    backgroundColor: colors.bg,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    color: colors.text,
    textAlign: "center",
  },
  speciesRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, justifyContent: "center" },
  speciesChip: {
    alignItems: "center",
    backgroundColor: colors.bg,
    borderRadius: radius.chip,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingVertical: space.sm,
    width: "30%",
    gap: 2,
  },
  speciesChipOn: { borderColor: colors.primary, backgroundColor: colors.chip },
  speciesName: { ...type.tiny, color: colors.subtext },
  speciesNameOn: { ...type.tiny, color: colors.text, fontWeight: "700" },
  btn: { ...cta, backgroundColor: colors.primary },
  btnText: { ...type.section, fontWeight: "800", color: colors.primaryText },
  error: { ...type.sub, fontWeight: "700", color: "#A84A3E", textAlign: "center" },
  egg: { fontSize: 54, marginTop: space.sm },
  eggHint: { ...type.caption, color: colors.subtext },
});
