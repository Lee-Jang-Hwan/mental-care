/** 펫과의 대화 — 말풍선 채팅. 위기 시 안전 카드가 대화에 삽입된다. */
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import SafetyCard from "../components/SafetyCard";
import { api, SafetyPayload } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

interface Bubble {
  role: "user" | "pet";
  content: string;
  safety?: SafetyPayload | null;
}

export default function ChatScreen({
  petName,
  onBack,
}: {
  petName: string;
  onBack: () => void;
}) {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 더블탭 가드 (state는 같은 프레임 내 stale)
  const scrollRef = useRef<ScrollView>(null);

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
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={s.header}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Text style={s.back}>‹ 홈</Text>
        </Pressable>
        <Text style={s.title}>{petName}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={s.list}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        {bubbles.length === 0 && (
          <Text style={s.empty}>
            {petName}가 기다리고 있어요. 아무 말이나 편하게 걸어보세요 🌿
          </Text>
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
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 62,
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: colors.bg,
  },
  back: { fontSize: 16, color: colors.subtext, width: 40 },
  title: { fontSize: 17, fontWeight: "700", color: colors.text },
  list: { padding: 20, gap: 10, paddingBottom: 30 },
  empty: { textAlign: "center", color: colors.subtext, marginTop: 40, lineHeight: 22 },
  bubble: {
    maxWidth: "82%",
    borderRadius: radius.bubble,
    paddingHorizontal: 14,
    paddingVertical: 11,
    ...shadow,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: colors.userBubble,
    borderBottomRightRadius: 6,
  },
  petBubble: {
    alignSelf: "flex-start",
    backgroundColor: colors.petBubble,
    borderBottomLeftRadius: 6,
  },
  bubbleText: { fontSize: 15, lineHeight: 22, color: colors.text },
  typing: { flexDirection: "row", alignItems: "center", gap: 8 },
  typingText: { fontSize: 13, color: colors.subtext },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    padding: 14,
    paddingBottom: 28,
    backgroundColor: colors.bg,
  },
  input: {
    flex: 1,
    backgroundColor: colors.card,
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
