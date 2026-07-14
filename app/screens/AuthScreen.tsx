/** 시작 화면 — 소셜 로그인 온리 (P1 온보딩 개편).
 *
 * 이메일 가입·로그인은 사용자에게 노출하지 않는다. 단 __DEV__(Metro 개발 번들)
 * 에서만 '개발자 로그인'을 열 수 있다 — 웹샷 하네스·테스트 계정용.
 * 프로덕션 빌드(__DEV__=false)에선 렌더되지 않는다.
 */
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as WebBrowser from "expo-web-browser";
import PetSprite from "../components/PetSprite";
import { BASE_URL, api, setToken } from "../lib/api";
import { colors, cta, radius, shadow, space, type } from "../lib/theme";
import { FacebookLogo, GoogleLogo, KakaoLogo, NaverLogo } from "../components/SocialLogos";

export default function AuthScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 더블탭 가드
  const [error, setError] = useState<string | null>(null);
  const [socialAvail, setSocialAvail] = useState<{
    kakao: boolean;
    google: boolean;
    naver: boolean;
    facebook: boolean;
  }>({ kakao: false, google: false, naver: false, facebook: false });
  // __DEV__ 전용 개발자 로그인
  const [devOpen, setDevOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    fetch(`${BASE_URL}/auth/social/status`)
      .then((r) => r.json())
      .then(setSocialAvail)
      .catch(() => {});
  }, []);

  const socialLogin = async (provider: "kakao" | "google" | "naver" | "facebook") => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await WebBrowser.openAuthSessionAsync(
        `${BASE_URL}/auth/${provider}/start`,
        "wemii://auth",
      );
      if (result.type === "success" && result.url.includes("token=")) {
        const token = result.url.split("token=")[1].split(/[&#]/)[0];
        setToken(token);
        onLoggedIn();
        return;
      }
      if (result.type !== "cancel" && result.type !== "dismiss") {
        setError("로그인이 완료되지 않았어요. 다시 시도해주세요.");
      }
    } catch {
      setError("소셜 로그인 중 문제가 생겼어요.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const devLogin = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const { access_token } = await api.login({ username, password });
      setToken(access_token);
      onLoggedIn();
    } catch (e) {
      Keyboard.dismiss();
      setError(e instanceof Error ? e.message : "오류가 발생했어요");
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView
        style={{ backgroundColor: colors.bg }}
        contentContainerStyle={s.page}
        keyboardShouldPersistTaps="handled"
      >
        <PetSprite species="hamster" quadrant="positive_high" size={84} />
        <Text style={s.logo}>위미</Text>
        <Text style={s.tagline}>혼자였던 me가, 함께인 we로</Text>
        <Text style={s.sub}>나를 닮아가는 펫과 함께, 마음을 돌보는 시간</Text>

        <View style={s.btns}>
          {socialAvail.kakao && (
            <Pressable style={s.kakaoBtn} onPress={() => socialLogin("kakao")} disabled={busy}>
              <View style={s.socialRow}>
                <KakaoLogo />
                <Text style={s.kakaoText}>카카오로 시작하기</Text>
              </View>
            </Pressable>
          )}
          {socialAvail.naver && (
            <Pressable style={s.naverBtn} onPress={() => socialLogin("naver")} disabled={busy}>
              <View style={s.socialRow}>
                <NaverLogo />
                <Text style={s.naverText}>네이버로 시작하기</Text>
              </View>
            </Pressable>
          )}
          {socialAvail.google && (
            <Pressable style={s.googleBtn} onPress={() => socialLogin("google")} disabled={busy}>
              <View style={s.socialRow}>
                <GoogleLogo />
                <Text style={s.googleText}>Google로 시작하기</Text>
              </View>
            </Pressable>
          )}
          {socialAvail.facebook && (
            <Pressable style={s.facebookBtn} onPress={() => socialLogin("facebook")} disabled={busy}>
              <View style={s.socialRow}>
                <FacebookLogo />
                <Text style={s.facebookText}>Facebook으로 시작하기</Text>
              </View>
            </Pressable>
          )}
          {error && (
            <View style={s.errorBox}>
              <Text style={s.errorBoxText}>⚠️ {error}</Text>
            </View>
          )}
          {busy && <ActivityIndicator color={colors.subtext} />}
        </View>

        <Text style={s.legal}>
          시작하면 <Text style={s.legalLink} onPress={() => WebBrowser.openBrowserAsync("https://wemii.kr/terms")}>이용약관</Text>과{" "}
          <Text style={s.legalLink} onPress={() => WebBrowser.openBrowserAsync("https://wemii.kr/privacy")}>개인정보처리방침</Text>을 확인한 것으로 볼게요{"\n"}
          (자세한 동의는 다음 화면에서 받아요)
        </Text>

        {/* __DEV__ 전용 — 프로덕션 빌드에선 존재하지 않음 */}
        {__DEV__ && !devOpen && (
          <Pressable onPress={() => setDevOpen(true)}>
            <Text style={s.devLink}>개발자 로그인</Text>
          </Pressable>
        )}
        {__DEV__ && devOpen && (
          <View style={s.devCard}>
            <TextInput
              style={s.input}
              placeholder="아이디 (이메일)"
              placeholderTextColor={colors.subtext}
              autoCapitalize="none"
              keyboardType="email-address"
              value={username}
              onChangeText={setUsername}
            />
            <TextInput
              style={s.input}
              placeholder="비밀번호 (8자 이상)"
              placeholderTextColor={colors.subtext}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <Pressable style={s.devBtn} onPress={devLogin} disabled={busy}>
              <Text style={s.devBtnText}>로그인</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: space.xl,
    gap: space.xs,
  },
  logo: { fontSize: 40, fontWeight: "800", color: colors.text },
  tagline: { ...type.sub, color: colors.subtext },
  sub: { ...type.caption, fontWeight: "400", color: colors.subtext, marginBottom: space.xxl },
  btns: { width: "100%", gap: space.md },
  socialRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  kakaoBtn: { ...cta, backgroundColor: "#FEE500", ...shadow },
  kakaoText: { ...type.section, fontWeight: "800", color: "#191919" },
  googleBtn: {
    ...cta,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DADCE0",
    ...shadow,
  },
  googleText: { ...type.section, fontWeight: "800", color: "#3C4043" },
  naverBtn: { ...cta, backgroundColor: "#03C75A", ...shadow },
  naverText: { ...type.section, fontWeight: "800", color: "#FFFFFF" },
  facebookBtn: { ...cta, backgroundColor: "#1877F2", ...shadow },
  facebookText: { ...type.section, fontWeight: "800", color: "#FFFFFF" },
  errorBox: {
    backgroundColor: "#FBEAE5",
    borderWidth: 1,
    borderColor: "#E8B4A0",
    borderRadius: radius.chip,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  errorBoxText: { ...type.sub, fontWeight: "700", color: "#A84A3E", textAlign: "center" },
  legal: { ...type.tiny, fontWeight: "400", color: colors.subtext, textAlign: "center", marginTop: space.xl, lineHeight: 16 },
  legalLink: { textDecorationLine: "underline", fontWeight: "700" },
  devLink: { ...type.tiny, color: colors.line, padding: space.md, marginTop: space.xl },
  devCard: {
    width: "100%",
    gap: space.sm,
    marginTop: space.md,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.lg,
    ...shadow,
  },
  input: {
    ...type.body,
    backgroundColor: colors.bg,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    color: colors.text,
  },
  devBtn: { ...cta, height: 44, backgroundColor: colors.primary },
  devBtnText: { ...type.sub, fontWeight: "800", color: colors.primaryText },
});
