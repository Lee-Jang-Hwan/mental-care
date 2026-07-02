/**
 * 위미(Wemii) — Phase 1: 서버 연결 확인 + 가입/로그인 동작 검증 화면.
 * (본 UI는 Phase 3에서 감정 격자 체크인/펫 화면으로 대체된다)
 */
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api, BASE_URL, HealthResponse, Profile, setToken } from "./lib/api";

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch((e: Error) => setHealthError(e.message));
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "오류가 발생했어요");
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = () =>
    run(async () => {
      const { access_token } = await api.signup({ username, password });
      setToken(access_token);
      setProfile(await api.me());
      setMessage("가입 완료! 🎉");
    });

  const handleLogin = () =>
    run(async () => {
      const { access_token } = await api.login({ username, password });
      setToken(access_token);
      setProfile(await api.me());
      setMessage("로그인 성공! 🎉");
    });

  const llmLabel = {
    ready: "✅ 준비됨",
    model_missing: "⚠️ 모델 없음",
    unreachable: "❌ 연결 안 됨",
  } as const;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>위미 Wemii</Text>
      <Text style={styles.subtitle}>Phase 1 — 연결 확인</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>서버 상태</Text>
        <Text style={styles.mono}>{BASE_URL}</Text>
        {health ? (
          <>
            <Text>API: ✅ {health.status}</Text>
            <Text>LLM(EXAONE): {llmLabel[health.llm]}</Text>
          </>
        ) : healthError ? (
          <Text style={styles.error}>❌ {healthError}</Text>
        ) : (
          <ActivityIndicator />
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>계정 테스트</Text>
        <TextInput
          style={styles.input}
          placeholder="아이디 (영문/숫자 3자+)"
          autoCapitalize="none"
          value={username}
          onChangeText={setUsername}
        />
        <TextInput
          style={styles.input}
          placeholder="비밀번호 (8자+)"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        <View style={styles.row}>
          <Pressable style={styles.button} onPress={handleSignup} disabled={busy}>
            <Text style={styles.buttonText}>가입</Text>
          </Pressable>
          <Pressable style={styles.button} onPress={handleLogin} disabled={busy}>
            <Text style={styles.buttonText}>로그인</Text>
          </Pressable>
        </View>
        {busy && <ActivityIndicator />}
        {message && <Text>{message}</Text>}
        {profile && (
          <Text style={styles.mono}>
            #{profile.id} {profile.username} · 펫: {profile.pet_name ?? "미설정"}
          </Text>
        )}
      </View>

      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f2ec",
    alignItems: "center",
    paddingTop: 90,
    gap: 16,
  },
  title: { fontSize: 32, fontWeight: "700" },
  subtitle: { fontSize: 14, color: "#777" },
  card: {
    width: "88%",
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    gap: 8,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardTitle: { fontSize: 16, fontWeight: "600" },
  mono: { fontFamily: "Courier", fontSize: 12, color: "#888" },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  row: { flexDirection: "row", gap: 8 },
  button: {
    flex: 1,
    backgroundColor: "#7c6ff0",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontWeight: "600" },
  error: { color: "#c0392b" },
});
