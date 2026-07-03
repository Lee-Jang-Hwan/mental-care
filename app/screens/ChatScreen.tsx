/**
 * 펫과의 대화 — 숲 속에서 나누는 말풍선 채팅.
 * 배경 = 시간대별 숲(홈과 같은 공간감), 말풍선·입력창 = 불투명(가독성).
 * 키보드: SDK 54 edge-to-edge에서는 Android도 KAV padding이 필요 (입력창 가림 방지).
 */
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import ForestScene from "../components/ForestScene";
import PetSprite from "../components/PetSprite";
import SafetyCard from "../components/SafetyCard";
import { api, SafetyPayload } from "../lib/api";
import { colors, radius, shadow, timeTheme } from "../lib/theme";

interface Bubble {
  role: "user" | "pet";
  content: string;
  safety?: SafetyPayload | null;
}

export default function ChatScreen({
  petName,
  petSpecies,
  onBack,
}: {
  petName: string;
  petSpecies: string;
  onBack: () => void;
}) {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 더블탭 가드 (state는 같은 프레임 내 stale)
  const scrollRef = useRef<ScrollView>(null);
  const t = timeTheme();

  useEffect(() => {
    api
      .chatHistory()
      .then((h) => setBubbles(h.map((m) => ({ role: m.role, content: m.content }))))
      .catch(() => {});
  }, []);

  const send = async () => {
    const text = input.trim();
    if (!text || busyRef.current) return;
    busyRef.current = true;
    setInput("");
    setBusy(true);
    setBubbles((b) => [...b, { role: "user", content: text }]);
    try {
      const res = await api.chat(text);
      setBubbles((b) => [
        ...b,
        { role: "pet", content: res.reply, safety: res.safety },
      ]);
    } catch (e) {
      setBubbles((b) => [
        ...b,
        { role: "pet", content: "앗, 잠깐 연결이 흔들렸어. 다시 말해줄래?" },
      ]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ForestScene t={t} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding" // edge-to-edge(SDK 54)에선 Android도 padding 필요
      >
        {/* 헤더 — 반투명 필 (숲 위 가독성) */}
        <View style={s.header}>
          <Pressable onPress={onBack} hitSlop={12} style={s.headerPill}>
            <Text style={s.back}>‹ 홈</Text>
          </Pressable>
          <View style={[s.headerPill, s.titleRow]}>
            <PetSprite species={petSpecies} quadrant="positive_low" size={22} />
            <Text style={s.title}>{petName}</Text>
          </View>
          <View style={{ width: 58 }} />
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={s.list}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {bubbles.length === 0 && (
            <View style={s.emptyPill}>
              <Text style={s.empty}>
                {petName}가 숲에서 기다리고 있어요.{"\n"}아무 말이나 편하게 걸어보세요 🌿
              </Text>
            </View>
          )}
          {bubbles.map((b, i) => (
            <View key={i} style={{ gap: 10 }}>
              <View
                style={[s.bubble, b.role === "user" ? s.userBubble : s.petBubble]}
              >
                <Text style={s.bubbleText}>{b.content}</Text>
              </View>
              {b.safety && <SafetyCard safety={b.safety} />}
            </View>
          ))}
          {busy && (
            <View style={[s.bubble, s.petBubble, s.typing]}>
              <ActivityIndicator size="small" color={colors.subtext} />
              <Text style={s.typingText}>{petName}가 생각 중…</Text>
            </View>
          )}
        </ScrollView>

        {/* 입력창 — 불투명 (키보드 위로 따라 올라옴) */}
        <View style={s.inputRow}>
          <TextInput
            style={s.input}
            placeholder="편하게 말해봐요"
            placeholderTextColor={colors.subtext}
            value={input}
            onChangeText={setInput}
            onSubmitEditing={send}
            multiline
          />
          <Pressable style={[s.sendBtn, busy && { opacity: 0.4 }]} onPress={send}>
            <Text style={s.sendText}>↑</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 58,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  headerPill: {
    backgroundColor: "#ffffffe6",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    ...shadow,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  back: { fontSize: 15, color: colors.text, fontWeight: "600" },
  title: { fontSize: 15.5, fontWeight: "700", color: colors.text },
  list: { padding: 18, gap: 10, paddingBottom: 24 },
  emptyPill: {
    alignSelf: "center",
    backgroundColor: "#ffffffe6",
    borderRadius: radius.card,
    paddingHorizontal: 20,
    paddingVertical: 16,
    marginTop: 40,
    ...shadow,
  },
  empty: { textAlign: "center", color: colors.subtext, lineHeight: 22, fontSize: 13.5 },
  bubble: {
    maxWidth: "82%",
    borderRadius: radius.bubble,
    paddingHorizontal: 14,
    paddingVertical: 11,
    ...shadow,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: "#F2E3C2", // 불투명
    borderBottomRightRadius: 6,
  },
  petBubble: {
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFF", // 불투명
    borderBottomLeftRadius: 6,
  },
  bubbleText: { fontSize: 15, lineHeight: 22, color: colors.text },
  typing: { flexDirection: "row", alignItems: "center", gap: 8 },
  typingText: { fontSize: 13, color: colors.subtext },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 26,
    backgroundColor: "#FFFFFF", // 불투명 바 — 숲 위에서도 또렷하게
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    ...shadow,
  },
  input: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.card,
    paddingHorizontal: 16,
    paddingVertical: 11,
    maxHeight: 110,
    fontSize: 15,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.line,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sendText: { color: colors.primaryText, fontSize: 20, fontWeight: "700" },
});
