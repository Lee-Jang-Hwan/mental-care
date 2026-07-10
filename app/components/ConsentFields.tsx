/**
 * 가입 동의 블록 — 태어난 해(만 14세 게이트) + 필수 동의 3종 + 문서 링크.
 * AuthScreen(가입)과 ConsentScreen(소셜 사후 동의)에서 공용.
 */
import * as WebBrowser from "expo-web-browser";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { colors, radius, space, type } from "../lib/theme";

export interface ConsentState {
  birthYear: string;
  terms: boolean;
  privacy: boolean;
  sensitive: boolean;
}

export const EMPTY_CONSENT: ConsentState = {
  birthYear: "",
  terms: false,
  privacy: false,
  sensitive: false,
};

export function consentValid(c: ConsentState): boolean {
  const y = parseInt(c.birthYear, 10);
  return c.terms && c.privacy && c.sensitive && y >= 1900 && y <= new Date().getFullYear();
}

export function consentBody(c: ConsentState) {
  return {
    birth_year: parseInt(c.birthYear, 10),
    agree_terms: c.terms,
    agree_privacy: c.privacy,
    agree_sensitive: c.sensitive,
  };
}

function Check({
  on,
  onToggle,
  children,
}: {
  on: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable style={s.row} onPress={onToggle} hitSlop={6}>
      <View style={[s.box, on && s.boxOn]}>{on && <Text style={s.boxCheck}>✓</Text>}</View>
      <Text style={s.rowText}>{children}</Text>
    </Pressable>
  );
}

export default function ConsentFields({
  value,
  onChange,
}: {
  value: ConsentState;
  onChange: (v: ConsentState) => void;
}) {
  const openDoc = (path: string) => WebBrowser.openBrowserAsync(`https://wemii.kr${path}`);
  const set = (patch: Partial<ConsentState>) => onChange({ ...value, ...patch });
  const allOn = value.terms && value.privacy && value.sensitive;

  return (
    <View style={{ gap: 8 }}>
      <TextInput
        style={s.input}
        placeholder="태어난 해 (예: 2005) — 만 14세 이상만 가입할 수 있어요"
        placeholderTextColor={colors.subtext}
        keyboardType="number-pad"
        maxLength={4}
        value={value.birthYear}
        onChangeText={(t) => set({ birthYear: t.replace(/[^0-9]/g, "") })}
      />
      <Check
        on={allOn}
        onToggle={() => set({ terms: !allOn, privacy: !allOn, sensitive: !allOn })}
      >
        <Text style={s.bold}>모두 동의해요</Text>
      </Check>
      <View style={s.divider} />
      <Check on={value.terms} onToggle={() => set({ terms: !value.terms })}>
        (필수) <Text style={s.link} onPress={() => openDoc("/terms")}>이용약관</Text>에 동의해요
      </Check>
      <Check on={value.privacy} onToggle={() => set({ privacy: !value.privacy })}>
        (필수) <Text style={s.link} onPress={() => openDoc("/privacy")}>개인정보 수집·이용</Text>에 동의해요
      </Check>
      <Check on={value.sensitive} onToggle={() => set({ sensitive: !value.sensitive })}>
        (필수) 감정 기록·대화 내용(민감정보) 처리에 동의해요 — 암호화되어 아무도 볼 수 없어요
      </Check>
    </View>
  );
}

const s = StyleSheet.create({
  input: {
    ...type.sub,
    backgroundColor: colors.bg,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    color: colors.text,
  },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  box: {
    width: 21,
    height: 21,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  boxOn: { backgroundColor: "#5F9268", borderColor: "#5F9268" },
  boxCheck: { color: "#fff", fontSize: 13, fontWeight: "800", lineHeight: 15 },
  rowText: { ...type.sub, flex: 1, color: colors.text },
  bold: { fontWeight: "800" },
  link: { color: "#4E7C3A", fontWeight: "700", textDecorationLine: "underline" },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 2 },
});
