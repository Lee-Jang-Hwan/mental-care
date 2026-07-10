/** 로딩·에러 공통 화면 — 펫이 함께하는 친절한 상태 뷰. */
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, shadow } from "../lib/theme";
import PetAvatar from "./PetAvatar";

export function LoadingView({
  species = "hamster",
  message = "숲으로 가는 중…",
}: {
  species?: string;
  message?: string;
}) {
  return (
    <View style={s.page}>
      <PetAvatar species={species} quadrant="neutral" size={80} />
      <Text style={s.message}>{message}</Text>
    </View>
  );
}

export function ErrorView({
  species = "hamster",
  message,
  onRetry,
  secondaryLabel,
  onSecondary,
}: {
  species?: string;
  message: string;
  onRetry: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}) {
  return (
    <View style={s.page}>
      <PetAvatar species={species} quadrant="negative_low" size={80} />
      <Text style={s.title}>앗, 연결이 살짝 끊겼어요</Text>
      <Text style={s.message}>{message}</Text>
      <Pressable style={s.retryBtn} onPress={onRetry}>
        <Text style={s.retryText}>다시 시도</Text>
      </Pressable>
      {secondaryLabel && onSecondary && (
        <Pressable onPress={onSecondary}>
          <Text style={s.secondary}>{secondaryLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 12,
  },
  title: { fontSize: 16, fontWeight: "700", color: colors.text, marginTop: 6 },
  message: { fontSize: 13.5, color: colors.subtext, textAlign: "center", lineHeight: 20 },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.card,
    paddingHorizontal: 36,
    paddingVertical: 13,
    marginTop: 10,
    ...shadow,
  },
  retryText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
  secondary: { fontSize: 13.5, color: colors.subtext, textDecorationLine: "underline", padding: 8 },
});
