/**
 * 홈 위 대화 오버레이 — 숲과 펫이 뒤로 살짝 비치는 채팅 (무디 스타일).
 * 말풍선·입력창은 '살짝 비치는 불투명'(~88%), 배경엔 옅은 스크림.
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
import { api, SafetyPayload } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";
import SafetyCard from "./SafetyCard";

interface Bubble {
  role: "user" | "pet";
  content: string;
  safety?: SafetyPayload | null;
}

export default function ChatOverlay({
  petName,
  onClose,
}: {
  petName: string;
  onClose: () => void;
}) {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 더블탭 가드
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
    } catch {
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
    <View style={StyleSheet.absoluteFill}>
      {/* 옅은 스크림 — 숲·펫이 은은하게 비치는 정도 */}
      <View style={s.scrim} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {/* 헤더 */}
        <View style={s.header}>
          <Text style={s.title}>{petName}와의 대화 🌿</Text>
          <Pressable onPress={onClose} hitSlop={12} style={s.closeBtn}>
            <Text style={s.closeText}>✕</Text>
          </Pressable>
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
                {petName}가 듣고 있어요.{"\n"}아무 말이나 편하게 걸어보세요 🌿
              </Text>
            </View>
          )}
          {bubbles.map((b, i) => (
            <View key={i} style={{ gap: 10 }}>
              <View style={[s.bubble, b.role === "user" ? s.userBubble : s.petBubble]}>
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

        {/* 입력창 — 살짝 비치는 불투명 (자판 위로 따라 올라옴) */}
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
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#FAF6EE55", // 숲이 은은하게 비침
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 58,
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
  title: {
    fontSize: 15.5,
    fontWeight: "700",
    color: colors.text,
    backgroundColor: "#FFFFFFDD",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    overflow: "hidden",
    ...shadow,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#FFFFFFDD",
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  closeText: { fontSize: 16, color: colors.subtext, fontWeight: "700" },
  list: { padding: 18, gap: 10, paddingBottom: 24 },
  emptyPill: {
    alignSelf: "center",
    backgroundColor: "#FFFFFFDD",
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
    backgroundColor: "#F2E3C2E0", // 살짝 비치는 불투명 (~88%)
    borderBottomRightRadius: 6,
  },
  petBubble: {
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFFE0", // 살짝 비치는 불투명 (~88%)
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
    backgroundColor: "#FFFFFFD9", // 살짝 비치는 불투명
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    ...shadow,
  },
  input: {
    flex: 1,
    backgroundColor: "#FAF6EEE8",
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
