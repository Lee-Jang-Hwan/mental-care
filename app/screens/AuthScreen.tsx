/** 로그인 / 가입 + 온보딩 (펫 이름·호칭). */
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import ConsentFields, {
  ConsentState,
  EMPTY_CONSENT,
  consentBody,
  consentValid,
} from "../components/ConsentFields";
import PetSprite from "../components/PetSprite";
import { BASE_URL, api, setToken } from "../lib/api";
import { SPECIES, Species } from "../lib/pets";
import { colors, cta, radius, shadow, space, type } from "../lib/theme";

export default function AuthScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [petName, setPetName] = useState("");
  const [nickname, setNickname] = useState("");
  const [species, setSpecies] = useState<Species>("hamster");
  const [consent, setConsent] = useState<ConsentState>(EMPTY_CONSENT);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 더블탭 가드
  const [error, setError] = useState<string | null>(null);
  const [socialAvail, setSocialAvail] = useState<{ kakao: boolean; google: boolean }>({
    kakao: false,
    google: false,
  });

  useEffect(() => {
    // 서버에 키가 설정된 제공자만 버튼 노출
    fetch(`${BASE_URL}/auth/social/status`)
      .then((r) => r.json())
      .then(setSocialAvail)
      .catch(() => {});
  }, []);

  const socialLogin = async (provider: "kakao" | "google") => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await WebBrowser.openAuthSessionAsync(
        `${BASE_URL}/auth/${provider}/start`,
        "wemii://auth",
      );
      if (result.type === "success" && result.url.includes("token=")) {
        const token = result.url.split("token=")[1].split(/[&#]/)[0];
        setToken(token);
        onLoggedIn();
        return;
      }
      if (result.type !== "cancel" && result.type !== "dismiss") {
        setError("로그인이 완료되지 않았어요. 다시 시도해주세요.");
      }
    } catch {
      setError("소셜 로그인 중 문제가 생겼어요.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const submit = async () => {
    if (busyRef.current) return;
    if (mode === "signup" && !consentValid(consent)) {
      Keyboard.dismiss();
      setError("태어난 해와 필수 동의 3가지를 확인해주세요");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const { access_token } =
        mode === "signup"
          ? await api.signup({
              username,
              password,
              ...consentBody(consent),
              pet_name: petName || undefined,
              nickname: nickname || undefined,
              pet_species: species,
            })
          : await api.login({ username, password });
      setToken(access_token);
      onLoggedIn();
    } catch (e) {
      Keyboard.dismiss(); // 에러 박스가 키보드에 가리지 않게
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
      <PetSprite species="hamster" quadrant="positive_high" size={76} />
      <Text style={s.logo}>위미</Text>
      <Text style={s.tagline}>혼자였던 me가, 함께인 we로</Text>

      <View style={s.card}>
        <TextInput
          style={s.input}
          placeholder={mode === "signup" ? "이메일 주소 (아이디로 사용돼요)" : "아이디 (이메일)"}
          placeholderTextColor={colors.subtext}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          value={username}
          onChangeText={setUsername}
        />
        <TextInput
          style={s.input}
          placeholder="비밀번호 (8자 이상)"
          placeholderTextColor={colors.subtext}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        {mode === "signup" && (
          <>
            <Text style={s.label}>함께할 펫을 골라줘</Text>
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
              placeholder="펫 이름 (예: 몽글)"
              placeholderTextColor={colors.subtext}
              value={petName}
              onChangeText={setPetName}
            />
            <TextInput
              style={s.input}
              placeholder="펫이 나를 부를 호칭 (예: 지훈아)"
              placeholderTextColor={colors.subtext}
              value={nickname}
              onChangeText={setNickname}
            />
            <ConsentFields value={consent} onChange={setConsent} />
          </>
        )}
        {error && (
          <View style={s.errorBox}>
            <Text style={s.errorBoxText}>⚠️ {error}</Text>
          </View>
        )}
        <Pressable style={s.primaryBtn} onPress={submit} disabled={busy}>
          <Text style={s.primaryBtnText}>
            {mode === "login" ? "로그인" : "가입하고 시작하기"}
          </Text>
        </Pressable>
        <Pressable onPress={() => setMode(mode === "login" ? "signup" : "login")}>
          <Text style={s.link}>
            {mode === "login" ? "처음이야? 가입하기" : "계정 있어? 로그인"}
          </Text>
        </Pressable>

        {(socialAvail.kakao || socialAvail.google) && (
          <View style={s.socialDividerRow}>
            <View style={s.socialDivider} />
            <Text style={s.socialDividerText}>또는</Text>
            <View style={s.socialDivider} />
          </View>
        )}
        {socialAvail.kakao && (
          <Pressable style={s.kakaoBtn} onPress={() => socialLogin("kakao")} disabled={busy}>
            <Text style={s.kakaoText}>💬 카카오로 시작하기</Text>
          </Pressable>
        )}
        {socialAvail.google && (
          <Pressable style={s.googleBtn} onPress={() => socialLogin("google")} disabled={busy}>
            <Text style={s.googleText}>G  Google로 시작하기</Text>
          </Pressable>
        )}
        {busy && <ActivityIndicator color={colors.subtext} />}
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  errorBox: {
    backgroundColor: "#FBEAE5",
    borderWidth: 1,
    borderColor: "#E8B4A0",
    borderRadius: radius.chip,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    alignSelf: "stretch",
  },
  errorBoxText: { ...type.sub, fontWeight: "700", color: "#A84A3E", textAlign: "center" },
  page: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: space.xl,
    gap: space.xs,
  },
  logo: { fontSize: 40, fontWeight: "800", color: colors.text },
  tagline: { ...type.sub, color: colors.subtext, marginBottom: space.lg },
  card: {
    width: "100%",
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.xl,
    gap: space.md,
    ...shadow,
  },
  input: {
    ...type.body,
    backgroundColor: colors.bg,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    color: colors.text,
  },
  primaryBtn: {
    ...cta,
    backgroundColor: colors.primary,
    marginTop: space.xs,
  },
  primaryBtnText: { ...type.section, fontWeight: "800", color: colors.primaryText },
  link: { ...type.sub, color: colors.subtext, textAlign: "center", paddingVertical: space.sm },
  error: { color: colors.danger, textAlign: "center" },
  label: { ...type.caption, color: colors.subtext, marginTop: 2 },
  speciesRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  speciesChip: {
    alignItems: "center",
    backgroundColor: colors.bg,
    borderRadius: radius.chip,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingVertical: space.sm,
    width: "30.5%",
    gap: 2,
  },
  speciesChipOn: { borderColor: colors.primary, backgroundColor: colors.chip },
  speciesName: { ...type.tiny, color: colors.subtext },
  speciesNameOn: { ...type.tiny, color: colors.text, fontWeight: "700" },
  socialDividerRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginVertical: space.xs },
  socialDivider: { flex: 1, height: 1, backgroundColor: colors.line },
  socialDividerText: { ...type.tiny, color: colors.subtext },
  kakaoBtn: { ...cta, backgroundColor: "#FEE500" },
  kakaoText: { ...type.section, fontWeight: "800", color: "#191919" },
  googleBtn: {
    ...cta,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DADCE0",
  },
  googleText: { ...type.section, fontWeight: "800", color: "#3C4043" },
});
