/**
 * 위미(Wemii) — 화면 코디네이터.
 * 홈(펫 공간) ⇄ 체크인 ⇄ 채팅. 체크인 결과는 홈의 펫 말풍선으로 나타난다.
 */
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { CheckinResponse, SafetyPayload, api } from "./lib/api";
import AuthScreen from "./screens/AuthScreen";
import CheckinScreen from "./screens/CheckinScreen";
import ChatScreen from "./screens/ChatScreen";
import HomeScreen from "./screens/HomeScreen";
import PetSettingsScreen from "./screens/PetSettingsScreen";
import TrendScreen from "./screens/TrendScreen";

type Screen = "auth" | "home" | "checkin" | "chat" | "trend" | "settings";

export default function App() {
  const [screen, setScreen] = useState<Screen>("auth");
  const [petName, setPetName] = useState("토리");
  const [speech, setSpeech] = useState<{ text: string; safety: SafetyPayload | null } | null>(null);

  const handleLoggedIn = async () => {
    try {
      const me = await api.me();
      setPetName(me.pet_name ?? "토리");
    } catch {}
    setScreen("home");
  };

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
      {screen === "trend" && <TrendScreen onBack={() => setScreen("home")} />}
      {screen === "settings" && (
        <PetSettingsScreen
          onBack={() => setScreen("home")}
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
