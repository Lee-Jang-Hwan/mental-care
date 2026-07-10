/**
 * 동의 게이트 — 소셜 가입 등 동의 없이 만들어진 계정의 1회 사후 동의.
 * App.tsx가 me().consent_required를 보고 홈 진입 전에 띄운다.
 */
import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import ConsentFields, {
  ConsentState,
  EMPTY_CONSENT,
  consentBody,
  consentValid,
} from "../components/ConsentFields";
import PetSprite from "../components/PetSprite";
import { api } from "../lib/api";
import { colors, cta, radius, shadow, space, type } from "../lib/theme";

export default function ConsentScreen({ onDone }: { onDone: () => void }) {
  const [consent, setConsent] = useState<ConsentState>(EMPTY_CONSENT);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busyRef.current || !consentValid(consent)) {
      if (!consentValid(consent)) setError("태어난 해와 필수 동의 3가지를 확인해주세요");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await api.consent(consentBody(consent));
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "오류가 발생했어요");
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={s.page}>
      <PetSprite species="hamster" quadrant="positive_low" size={70} />
      <Text style={s.title}>시작 전에 확인해줘</Text>
      <Text style={s.sub}>함께하려면 아래 동의가 필요해요 (1분이면 돼요)</Text>
      <View style={s.card}>
        <ConsentFields value={consent} onChange={setConsent} />
        {error && <Text style={s.error}>⚠️ {error}</Text>}
        <Pressable style={s.btn} onPress={submit} disabled={busy}>
          {busy ? (
            <ActivityIndicator color={colors.primaryText} />
          ) : (
            <Text style={s.btnText}>동의하고 시작하기</Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 22,
    gap: 6,
    backgroundColor: colors.bg,
  },
  title: { ...type.display, color: colors.text },
  sub: { ...type.sub, color: colors.subtext, marginBottom: space.md },
  card: {
    width: "100%",
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.xl,
    gap: space.md,
    ...shadow,
  },
  error: { ...type.sub, fontWeight: "700", color: "#A84A3E", textAlign: "center" },
  btn: { ...cta, backgroundColor: colors.primary },
  btnText: { ...type.section, fontWeight: "800", color: colors.primaryText },
});
