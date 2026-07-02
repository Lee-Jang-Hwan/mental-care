/**
 * 위미(Wemii) — Phase 3: 핵심 루프.
 * 로그인/온보딩 → 감정 격자 체크인(설계 §3) → 펫 상태+응답 → 위기 시 안전 화면.
 */
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api, CheckinResponse, setToken } from "./lib/api";

// ── 감정 격자 데이터 (backend/app/emotions.py와 동기) ──────────
const QUADRANTS = [
  { key: "positive_high", label: "🔆 긍정 · 활기", color: "#fff3d6", emotions: ["신남", "설렘", "뿌듯", "자신감"] },
  { key: "negative_high", label: "⚡ 부정 · 긴장", color: "#f3e3f7", emotions: ["불안", "짜증", "화남", "초조"] },
  { key: "positive_low", label: "🌿 긍정 · 평온", color: "#e4f3e2", emotions: ["편안", "감사", "잔잔", "나른"] },
  { key: "negative_low", label: "🌧️ 부정 · 가라앉음", color: "#e3ebf5", emotions: ["우울", "무기력", "외로움", "지침"] },
  { key: "neutral", label: "➖ 중립", color: "#efefef", emotions: ["그냥그럼", "무덤덤"] },
];
const CONTEXT_TAGS = ["학교/일", "관계", "나 자신", "몸/건강", "돈", "그냥/모름"];

type Screen = "auth" | "checkin" | "reply";

export default function App() {
  const [screen, setScreen] = useState<Screen>("auth");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // auth + 온보딩
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [petName, setPetName] = useState("");
  const [nickname, setNickname] = useState("");
  const [myPetName, setMyPetName] = useState("토리");

  // 체크인 입력
  const [emotion, setEmotion] = useState<string | null>(null);
  const [intensity, setIntensity] = useState(3);
  const [contextTag, setContextTag] = useState<string | null>(null);
  const [freeText, setFreeText] = useState("");

  // 결과
  const [result, setResult] = useState<CheckinResponse | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요");
    } finally {
      setBusy(false);
    }
  };

  const handleAuth = () =>
    run(async () => {
      const { access_token } =
        mode === "signup"
          ? await api.signup({
              username,
              password,
              nickname: nickname || undefined,
              pet_name: petName || undefined,
            })
          : await api.login({ username, password });
      setToken(access_token);
      const me = await api.me();
      setMyPetName(me.pet_name ?? "토리");
      setScreen("checkin");
    });

  const handleCheckin = () =>
    run(async () => {
      if (!emotion) return;
      const res = await api.checkin({
        emotion,
        intensity,
        context_tag: contextTag ?? undefined,
        free_text: freeText.trim() || undefined,
      });
      setResult(res);
      setScreen("reply");
    });

  const resetCheckin = () => {
    setEmotion(null);
    setIntensity(3);
    setContextTag(null);
    setFreeText("");
    setResult(null);
    setScreen("checkin");
  };

  // ── 화면: 로그인/가입 ─────────────────────────────────
  if (screen === "auth") {
    return (
      <View style={s.page}>
        <Text style={s.logo}>위미</Text>
        <Text style={s.tagline}>혼자였던 me가, 함께인 we로</Text>
        <View style={s.card}>
          <TextInput style={s.input} placeholder="아이디" autoCapitalize="none" value={username} onChangeText={setUsername} />
          <TextInput style={s.input} placeholder="비밀번호 (8자 이상)" secureTextEntry value={password} onChangeText={setPassword} />
          {mode === "signup" && (
            <>
              <TextInput style={s.input} placeholder="펫 이름 (예: 몽글)" value={petName} onChangeText={setPetName} />
              <TextInput style={s.input} placeholder="펫이 나를 부를 호칭 (예: 지훈아)" value={nickname} onChangeText={setNickname} />
            </>
          )}
          <Pressable style={s.primaryBtn} onPress={handleAuth} disabled={busy}>
            <Text style={s.primaryBtnText}>{mode === "login" ? "로그인" : "가입하고 시작하기"}</Text>
          </Pressable>
          <Pressable onPress={() => setMode(mode === "login" ? "signup" : "login")}>
            <Text style={s.link}>{mode === "login" ? "처음이야? 가입하기" : "계정 있어? 로그인"}</Text>
          </Pressable>
          {busy && <ActivityIndicator />}
          {error && <Text style={s.error}>{error}</Text>}
        </View>
        <StatusBar style="auto" />
      </View>
    );
  }

  // ── 화면: 안전 (crisis_l3 전면 노출) ───────────────────
  if (screen === "reply" && result?.safety?.show_safety_screen) {
    const safety = result.safety;
    return (
      <View style={[s.page, { backgroundColor: "#fdf6f0" }]}>
        <Text style={{ fontSize: 56, marginBottom: 8 }}>🫂</Text>
        <View style={[s.card, { gap: 12 }]}>
          <Text style={s.safetyMessage}>{safety.message}</Text>
          {safety.hotlines.map((h) => (
            <Pressable
              key={h.number}
              style={s.hotlineBtn}
              onPress={() => Linking.openURL(`tel:${h.number.replace(/-/g, "")}`)}
            >
              <Text style={s.hotlineName}>{h.name} ({h.note})</Text>
              <Text style={s.hotlineNumber}>📞 {h.number}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable style={s.ghostBtn} onPress={resetCheckin}>
          <Text style={s.ghostBtnText}>{myPetName}에게 돌아가기</Text>
        </Pressable>
        <StatusBar style="auto" />
      </View>
    );
  }

  // ── 화면: 펫 응답 ─────────────────────────────────────
  if (screen === "reply" && result) {
    const st = result.pet_state;
    return (
      <View style={[s.page, { backgroundColor: st.color + "33" }]}>
        <View style={[s.petCircle, { backgroundColor: st.color + "55" }]}>
          <Text style={{ fontSize: 64 }}>{st.emoji}</Text>
        </View>
        <Text style={s.petStateLabel}>{myPetName} — {st.expression} · 활력 {st.energy}</Text>
        <View style={s.bubble}>
          <Text style={s.bubbleText}>{result.pet_reply}</Text>
        </View>
        {result.safety && !result.safety.show_safety_screen && (
          <Pressable style={s.hotlineBtn} onPress={() => Linking.openURL("tel:109")}>
            <Text style={s.hotlineNumber}>📞 109 — 24시간 이야기 들어줘요</Text>
          </Pressable>
        )}
        <Pressable style={s.primaryBtn} onPress={resetCheckin}>
          <Text style={s.primaryBtnText}>또 얘기하기</Text>
        </Pressable>
        <StatusBar style="auto" />
      </View>
    );
  }

  // ── 화면: 감정 격자 체크인 ─────────────────────────────
  return (
    <ScrollView style={{ backgroundColor: "#f5f2ec" }} contentContainerStyle={s.scrollPage}>
      <Text style={s.question}>오늘 하루 어땠어?</Text>
      <Text style={s.hint}>지금 마음에 제일 가까운 걸 하나 골라줘</Text>

      {QUADRANTS.map((q) => (
        <View key={q.key} style={[s.quadrant, { backgroundColor: q.color }]}>
          <Text style={s.quadrantLabel}>{q.label}</Text>
          <View style={s.chipRow}>
            {q.emotions.map((e) => (
              <Pressable
                key={e}
                style={[s.chip, emotion === e && s.chipSelected]}
                onPress={() => setEmotion(e)}
              >
                <Text style={[s.chipText, emotion === e && s.chipTextSelected]}>{e}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}

      {emotion && (
        <>
          <Text style={s.sectionLabel}>얼마나 강하게? ({intensity}/5)</Text>
          <View style={s.chipRow}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                style={[s.intensityDot, intensity >= n && s.intensityDotOn]}
                onPress={() => setIntensity(n)}
              >
                <Text style={{ color: intensity >= n ? "#fff" : "#999" }}>{n}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={s.sectionLabel}>왜? (선택)</Text>
          <View style={s.chipRow}>
            {CONTEXT_TAGS.map((t) => (
              <Pressable
                key={t}
                style={[s.chip, contextTag === t && s.chipSelected]}
                onPress={() => setContextTag(contextTag === t ? null : t)}
              >
                <Text style={[s.chipText, contextTag === t && s.chipTextSelected]}>{t}</Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            style={[s.input, s.freeText]}
            placeholder="한 줄로 말해줘 (선택)"
            multiline
            value={freeText}
            onChangeText={setFreeText}
          />

          <Pressable style={s.primaryBtn} onPress={handleCheckin} disabled={busy}>
            <Text style={s.primaryBtnText}>{busy ? `${myPetName}가 듣는 중...` : `${myPetName}에게 말하기`}</Text>
          </Pressable>
          {busy && <ActivityIndicator />}
          {error && <Text style={s.error}>{error}</Text>}
        </>
      )}
      <StatusBar style="auto" />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f5f2ec", alignItems: "center", justifyContent: "center", padding: 20, gap: 12 },
  scrollPage: { padding: 20, paddingTop: 80, paddingBottom: 60, gap: 10 },
  logo: { fontSize: 44, fontWeight: "800", color: "#5a4fcf" },
  tagline: { fontSize: 14, color: "#888", marginBottom: 12 },
  card: { width: "100%", backgroundColor: "#fff", borderRadius: 18, padding: 18, gap: 10, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 10, elevation: 2 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff" },
  freeText: { minHeight: 70, textAlignVertical: "top", marginTop: 8 },
  primaryBtn: { backgroundColor: "#7c6ff0", borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 10 },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  ghostBtn: { paddingVertical: 12 },
  ghostBtnText: { color: "#7c6ff0", fontWeight: "600" },
  link: { color: "#7c6ff0", textAlign: "center", paddingVertical: 6 },
  error: { color: "#c0392b", textAlign: "center" },
  question: { fontSize: 26, fontWeight: "700", textAlign: "center" },
  hint: { fontSize: 13, color: "#888", textAlign: "center", marginBottom: 8 },
  quadrant: { borderRadius: 14, padding: 12, gap: 8 },
  quadrantLabel: { fontSize: 13, fontWeight: "600", color: "#555" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { backgroundColor: "#ffffffcc", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: "transparent" },
  chipSelected: { backgroundColor: "#7c6ff0", borderColor: "#5a4fcf" },
  chipText: { fontSize: 14, color: "#444" },
  chipTextSelected: { color: "#fff", fontWeight: "600" },
  sectionLabel: { fontSize: 14, fontWeight: "600", marginTop: 12, color: "#555" },
  intensityDot: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#eee", alignItems: "center", justifyContent: "center" },
  intensityDotOn: { backgroundColor: "#7c6ff0" },
  petCircle: { width: 160, height: 160, borderRadius: 80, alignItems: "center", justifyContent: "center" },
  petStateLabel: { fontSize: 13, color: "#777" },
  bubble: { backgroundColor: "#fff", borderRadius: 18, borderTopLeftRadius: 4, padding: 18, marginHorizontal: 10, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 8, elevation: 2 },
  bubbleText: { fontSize: 16, lineHeight: 24 },
  safetyMessage: { fontSize: 15, lineHeight: 23 },
  hotlineBtn: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#f0c9a8", gap: 2 },
  hotlineName: { fontSize: 13, color: "#777" },
  hotlineNumber: { fontSize: 17, fontWeight: "700", color: "#d35400" },
});
