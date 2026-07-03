/** 로그인 / 가입 + 온보딩 (펫 이름·호칭). */
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import PetSprite from "../components/PetSprite";
import { api, setToken } from "../lib/api";
import { SPECIES, Species } from "../lib/pets";
import { colors, radius, shadow } from "../lib/theme";

export default function AuthScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [petName, setPetName] = useState("");
  const [nickname, setNickname] = useState("");
  const [species, setSpecies] = useState<Species>("hamster");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 더블탭 가드
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const { access_token } =
        mode === "signup"
          ? await api.signup({
              username,
              password,
              pet_name: petName || undefined,
              nickname: nickname || undefined,
              pet_species: species,
            })
          : await api.login({ username, password });
      setToken(access_token);
      onLoggedIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요");
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={s.page}>
      <PetSprite species="hamster" quadrant="positive_high" size={76} />
      <Text style={s.logo}>위미</Text>
      <Text style={s.tagline}>혼자였던 me가, 함께인 we로</Text>

      <View style={s.card}>
        <TextInput
          style={s.input}
          placeholder="아이디"
          placeholderTextColor={colors.subtext}
          autoCapitalize="none"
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
          </>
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
        {busy && <ActivityIndicator color={colors.subtext} />}
        {error && <Text style={s.error}>{error}</Text>}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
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
});
