/**
 * 홈 위 대화 오버레이 — 숲과 펫이 그대로 보이는 채팅 (무디 스타일).
 * 배경 막 없음. 말풍선·입력 필드는 숲이 살짝 비치는 불투명(~88%)으로 떠 있다.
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
import { colors, radius, shadow, space, type } from "../lib/theme";
import SafetyCard from "./SafetyCard";

interface Bubble {
  role: "user" | "pet";
  content: string;
  safety?: SafetyPayload | null;
  streaming?: boolean; // 스트리밍으로 채워지는 중인 펫 말풍선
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

  // 타자기 스트리밍 — 서버는 문장 단위로 보내지만(뜨문뜨문), 화면엔 글자 단위로 푼다.
  // targetRef = 지금까지 도착한 전체 텍스트, 틱마다 조금씩 따라잡는다 (밀리면 가속).
  const targetRef = useRef("");
  const shownRef = useRef("");
  const doneRef = useRef<{ reply: string; safety: SafetyPayload | null } | null>(null);
  const tickerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTicker = () => {
    if (tickerRef.current) clearInterval(tickerRef.current);
    tickerRef.current = null;
  };
  useEffect(() => stopTicker, []); // 언마운트 정리

  // 이전 대화 불러오기 — 마음 날씨·후속대화·수다가 한 흐름으로 보인다
  useEffect(() => {
    api
      .chatHistory()
      .then((h) => setBubbles(h.map((m) => ({ role: m.role, content: m.content }))))
      .catch(() => {});
  }, []);

  const setLastPetBubble = (patch: Bubble) => {
    setBubbles((b) => {
      const last = b[b.length - 1];
      if (last?.role === "pet" && last.streaming) return [...b.slice(0, -1), patch];
      return [...b, patch];
    });
  };

  const startTicker = () => {
    if (tickerRef.current) return;
    tickerRef.current = setInterval(() => {
      const target = targetRef.current;
      const shown = shownRef.current;
      if (shown.length < target.length) {
        // 기본 1자/틱(30ms), 버퍼가 밀려 있으면 남은 양에 비례해 가속
        const step = Math.max(1, Math.floor((target.length - shown.length) * 0.06));
        shownRef.current = target.slice(0, shown.length + step);
        setLastPetBubble({ role: "pet", content: shownRef.current, streaming: true });
        return;
      }
      // 목표를 다 따라잡음 — 응답이 완결됐으면 마무리
      if (doneRef.current) {
        const { reply, safety } = doneRef.current;
        doneRef.current = null;
        stopTicker();
        setLastPetBubble({ role: "pet", content: reply, safety });
      }
    }, 30);
  };

  const send = async () => {
    const text = input.trim();
    if (!text || busyRef.current) return;
    busyRef.current = true;
    setInput("");
    setBusy(true);
    setBubbles((b) => [...b, { role: "user", content: text }]);
    targetRef.current = "";
    shownRef.current = "";
    doneRef.current = null;

    const appendDelta = (sentence: string) => {
      setBusy(false); // 첫 문장이 오면 '생각 중' 내림
      targetRef.current = targetRef.current ? `${targetRef.current} ${sentence}` : sentence;
      startTicker();
    };
    const finalize = (reply: string, safety: SafetyPayload | null) => {
      targetRef.current = reply;
      doneRef.current = { reply, safety };
      startTicker(); // 남은 글자를 마저 친 뒤 티커가 스스로 마무리
    };

    let streamedAny = false;
    try {
      const res = await api.chatStream(text, (s) => {
        streamedAny = true;
        appendDelta(s);
      });
      finalize(res.reply, res.safety);
    } catch {
      if (streamedAny) {
        // 일부는 이미 보여줌 — 도착한 만큼만 마저 치고 끝냄
        doneRef.current = { reply: targetRef.current, safety: null };
        startTicker();
      } else {
        // 스트리밍 자체가 안 되는 환경/일시 오류 — 기존 방식으로 폴백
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
        }
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 60 }]}>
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

        {/* 입력창 — 필드만 불투명, 자판 위로 따라 올라옴 */}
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
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
  title: {
    ...type.section,
    color: colors.text,
    backgroundColor: "#FFFFFFDD",
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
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
  empty: { ...type.sub, textAlign: "center", color: colors.subtext },
  bubble: {
    maxWidth: "82%",
    borderRadius: radius.bubble,
    paddingHorizontal: 14,
    paddingVertical: 11,
    ...shadow,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: "#F2E3C2E0", // 숲이 살짝 비치는 불투명 (~88%)
    borderBottomRightRadius: 6,
  },
  petBubble: {
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFFE0", // 숲이 살짝 비치는 불투명 (~88%)
    borderBottomLeftRadius: 6,
  },
  bubbleText: { ...type.body, color: colors.text },
  typing: { flexDirection: "row", alignItems: "center", gap: space.sm },
  typingText: { ...type.sub, color: colors.subtext },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 26,
    // 배경 판 없음 — 숲 위에 입력 필드만 떠 있음
  },
  input: {
    ...type.body,
    flex: 1,
    backgroundColor: "#FFFFFFE0", // 숲이 살짝 비치는 불투명 (~88%)
    ...shadow,
    borderRadius: radius.card,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    maxHeight: 110,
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
