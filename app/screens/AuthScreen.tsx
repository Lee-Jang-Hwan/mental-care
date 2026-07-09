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
import { colors, radius, shadow } from "../lib/theme";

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
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignSelf: "stretch",
  },
  errorBoxText: { color: "#A84A3E", fontSize: 13.5, fontWeight: "700", textAlign: "center" },
  page: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: 22,
    gap: 6,
  },
  logo: { fontSize: 40, fontWeight: "800", color: colors.text },
  tagline: { fontSize: 14, color: colors.subtext, marginBottom: 14 },
  card: {
    width: "100%",
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 18,
    gap: 10,
    ...shadow,
  },
  input: {
    backgroundColor: colors.bg,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: colors.text,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.input,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  primaryBtnText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  link: { color: colors.subtext, textAlign: "center", paddingVertical: 6 },
  error: { color: colors.danger, textAlign: "center" },
  label: { fontSize: 13, color: colors.subtext, marginTop: 2 },
  speciesRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  speciesChip: {
    alignItems: "center",
    backgroundColor: colors.bg,
    borderRadius: radius.input,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingVertical: 8,
    width: "30.5%",
    gap: 2,
  },
  speciesChipOn: { borderColor: colors.primary, backgroundColor: colors.chip },
  speciesName: { fontSize: 11, color: colors.subtext },
  speciesNameOn: { color: colors.text, fontWeight: "700" },
  socialDividerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 4 },
  socialDivider: { flex: 1, height: 1, backgroundColor: colors.line },
  socialDividerText: { fontSize: 11, color: colors.subtext },
  kakaoBtn: {
    backgroundColor: "#FEE500",
    borderRadius: radius.input,
    paddingVertical: 13,
    alignItems: "center",
  },
  kakaoText: { color: "#191919", fontWeight: "700", fontSize: 14.5 },
  googleBtn: {
    backgroundColor: "#FFFFFF",
    borderRadius: radius.input,
    paddingVertical: 13,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#DADCE0",
  },
  googleText: { color: "#3C4043", fontWeight: "700", fontSize: 14.5 },
});
