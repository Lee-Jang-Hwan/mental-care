/** 위기 시 핫라인 카드 — 원탭 전화 연결. */
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { SafetyPayload } from "../lib/api";
import { colors, radius, shadow } from "../lib/theme";

export default function SafetyCard({ safety }: { safety: SafetyPayload }) {
  return (
    <View style={s.card}>
      <Text style={s.title}>🫂 지금 기댈 수 있는 곳</Text>
      {safety.hotlines.map((h) => (
        <Pressable
          key={h.number}
          style={s.hotline}
          onPress={() => Linking.openURL(`tel:${h.number.replace(/-/g, "")}`)}
        >
          <Text style={s.name}>{h.name} · {h.note}</Text>
          <Text style={s.number}>📞 {h.number}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.safetyBg,
    borderRadius: radius.card,
    padding: 16,
    gap: 10,
    ...shadow,
  },
  title: { fontSize: 15, fontWeight: "700", color: colors.text },
  hotline: {
    backgroundColor: colors.card,
    borderRadius: radius.input,
    padding: 12,
    gap: 2,
  },
  name: { fontSize: 12, color: colors.subtext },
  number: { fontSize: 16, fontWeight: "700", color: colors.danger },
});
