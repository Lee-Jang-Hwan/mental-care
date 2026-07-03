/**
 * 위미(Wemii) — 화면 코디네이터.
 * 홈(펫 공간) ⇄ 체크인 ⇄ 채팅. 체크인 결과는 홈의 펫 말풍선으로 나타난다.
 */
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { CheckinResponse, SafetyPayload, api, restoreToken, setToken } from "./lib/api";
import { colors } from "./lib/theme";
import AuthScreen from "./screens/AuthScreen";
import CheckinScreen from "./screens/CheckinScreen";
import ChatScreen from "./screens/ChatScreen";
import HomeScreen from "./screens/HomeScreen";
import PetSettingsScreen from "./screens/PetSettingsScreen";
import CalendarScreen from "./screens/CalendarScreen";

type Screen = "auth" | "home" | "checkin" | "chat" | "trend" | "settings";

export default function App() {
  const [booting, setBooting] = useState(true);
  const [screen, setScreen] = useState<Screen>("auth");
  const [petName, setPetName] = useState("토리");
  const [speech, setSpeech] = useState<{ text: string; safety: SafetyPayload | null } | null>(null);

  // 앱 시작 시 저장된 토큰으로 자동 로그인
  useEffect(() => {
    (async () => {
      if (await restoreToken()) {
        try {
          const me = await api.me();
          setPetName(me.pet_name ?? "토리");
          setScreen("home");
        } catch {
          // 토큰 만료/서버 문제 → 로그인 화면으로 (토큰은 재로그인 시 갱신됨)
        }
      }
      setBooting(false);
    })();
  }, []);

  const handleLoggedIn = async () => {
    try {
      const me = await api.me();
      setPetName(me.pet_name ?? "토리");
    } catch {}
    setScreen("home");
  };

  const handleLogout = () => {
    setToken(null);
    setSpeech(null);
    setScreen("auth");
  };

  if (booting) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", gap: 12 }}>
        <Text style={{ fontSize: 44 }}>🐹</Text>
        <ActivityIndicator color={colors.subtext} />
      </View>
    );
  }

  const handleCheckinDone = (res: CheckinResponse) => {
    setSpeech({ text: res.pet_reply, safety: res.safety });
    setScreen("home");
  };

  return (
    <>
      {screen === "auth" && <AuthScreen onLoggedIn={handleLoggedIn} />}
      {screen === "home" && (
        <HomeScreen
          speech={speech}
          onCheckin={() => setScreen("checkin")}
          onChat={() => setScreen("chat")}
          onTrend={() => setScreen("trend")}
          onSettings={() => setScreen("settings")}
        />
      )}
      {screen === "trend" && <CalendarScreen onBack={() => setScreen("home")} />}
      {screen === "settings" && (
        <PetSettingsScreen
          onBack={() => setScreen("home")}
          onLogout={handleLogout}
          onDone={(name) => {
            setPetName(name);
            setSpeech(null); // 이전 말풍선은 이전 펫의 것 — 새 펫으로 리셋
            setScreen("home");
          }}
        />
      )}
      {screen === "checkin" && (
        <CheckinScreen
          petName={petName}
          onDone={handleCheckinDone}
          onBack={() => setScreen("home")}
        />
      )}
      {screen === "chat" && (
        <ChatScreen petName={petName} onBack={() => setScreen("home")} />
      )}
      <StatusBar style="dark" />
    </>
  );
}
