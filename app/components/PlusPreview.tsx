/**
 * 위미 플러스 미리보기 + 사전등록 (수익화 1단계 — 결제 없이 지불의향 측정).
 *
 * 원칙: 사용자가 스스로 연 곳(상점·설정)에서만 뜬다. 케어 기능은 계속 무료라는
 * 신뢰 문구를 항상 함께 보여준다. 등록은 1인 1회(멱등).
 */
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

export default function PlusPreview({
  visible,
  source,
  onClose,
}: {
  visible: boolean;
  source: string; // 진입 맥락 ('shop' | 'settings') — 의향 측정용
  onClose: () => void;
}) {
  const [joined, setJoined] = useState(false);
  const [benefits, setBenefits] = useState<{ icon: string; text: string }[]>([]);
  const [prices, setPrices] = useState<number[]>([]);
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    api
      .plusStatus()
      .then((st) => {
        setJoined(st.joined);
        setBenefits(st.benefits);
        setPrices(st.price_options);
      })
      .catch(() => {});
  }, [visible]);

  const join = async () => {
    if (busy || joined) return;
    setBusy(true);
    try {
      await api.plusJoin(source, pick ?? undefined);
      setJoined(true);
    } catch {
      // 네트워크 오류 — 조용히 (다음에 다시)
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.dim} onPress={onClose}>
        <Pressable style={s.card} onPress={() => {}}>
          <Text style={s.title}>✨ 위미 플러스</Text>
          <Text style={s.sub}>준비하고 있어요 — 숲이 더 예뻐지고 풍성해져요</Text>

          <View style={{ gap: 9, marginTop: 4 }}>
            {benefits.map((b, i) => (
              <View key={i} style={s.benefitRow}>
                <Text style={s.benefitIcon}>{b.icon}</Text>
                <Text style={s.benefitText}>{b.text}</Text>
              </View>
            ))}
          </View>

          <View style={s.freeNote}>
            <Text style={s.freeNoteText}>
              🌿 체크인·대화 같은 마음 돌봄 기능은{"\n"}지금처럼 계속 무료예요
            </Text>
          </View>

          {joined ? (
            <View style={s.doneBox}>
              <Text style={s.doneText}>🌱 등록됐어요! 출시되면 가장 먼저 알려드릴게요</Text>
            </View>
          ) : (
            <>
              <Text style={s.priceQ}>한 달에 이 정도면 함께할래요 (선택)</Text>
              <View style={s.priceRow}>
                {prices.map((p) => (
                  <Pressable
                    key={p}
                    style={[s.priceChip, pick === p && s.priceChipOn]}
                    onPress={() => setPick(pick === p ? null : p)}
                  >
                    <Text style={[s.priceChipText, pick === p && s.priceChipTextOn]}>
                      ₩{p.toLocaleString()}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable style={[s.joinBtn, busy && { opacity: 0.5 }]} onPress={join} disabled={busy}>
                <Text style={s.joinText}>출시되면 알려줘</Text>
              </Pressable>
            </>
          )}

          <Pressable onPress={onClose} hitSlop={10} style={{ alignSelf: "center", marginTop: 4 }}>
            <Text style={s.close}>닫기</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  dim: {
    flex: 1,
    backgroundColor: "#00000055",
    alignItems: "center",
    justifyContent: "center",
    padding: 26,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.bg,
    borderRadius: radius.card,
    padding: 22,
    gap: 12,
    ...shadow,
  },
  title: { fontSize: 19, fontWeight: "800", color: colors.text },
  sub: { fontSize: 13, color: colors.subtext, marginTop: -6 },
  benefitRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  benefitIcon: { fontSize: 17 },
  benefitText: { fontSize: 14, color: colors.text, flex: 1 },
  freeNote: {
    backgroundColor: "#EAF3E6",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  freeNoteText: { fontSize: 12.5, color: "#4E7C3A", fontWeight: "600", textAlign: "center", lineHeight: 18 },
  priceQ: { fontSize: 12.5, color: colors.subtext },
  priceRow: { flexDirection: "row", gap: 8 },
  priceChip: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 999,
    paddingVertical: 9,
    alignItems: "center",
    backgroundColor: "#fff",
  },
  priceChipOn: { borderColor: colors.primary, backgroundColor: "#EAF3E6" },
  priceChipText: { fontSize: 13.5, fontWeight: "700", color: colors.subtext },
  priceChipTextOn: { color: "#4E7C3A" },
  joinBtn: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: "center",
  },
  joinText: { color: colors.primaryText, fontSize: 15.5, fontWeight: "800" },
  doneBox: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  doneText: { fontSize: 13.5, color: colors.text, textAlign: "center", fontWeight: "600" },
  close: { fontSize: 13, color: colors.subtext, padding: 6 },
});
