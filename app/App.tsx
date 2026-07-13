/**
 * 위미(Wemii) — 화면 코디네이터.
 * 홈(펫 공간) ⇄ 체크인 ⇄ 채팅. 체크인 결과는 홈의 펫 말풍선으로 나타난다.
 */
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { ErrorView, LoadingView } from "./components/StatusViews";
import { ApiError, CheckinResponse, api, restoreToken, setToken } from "./lib/api";
import AuthScreen from "./screens/AuthScreen";
import OnboardingScreen from "./screens/OnboardingScreen";
import CheckinScreen from "./screens/CheckinScreen";
import HomeScreen from "./screens/HomeScreen";
import CalendarScreen from "./screens/CalendarScreen";

type Screen = "auth" | "consent" | "home" | "checkin" | "trend";

export default function App() {
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>("auth");
  const [petName, setPetName] = useState("토리");
  const [speech, setSpeech] = useState<CheckinResponse | null>(null);

  // 앱 시작 시 저장된 토큰으로 자동 로그인
  const boot = useCallback(async () => {
    setBooting(true);
    setBootError(null);
    if (await restoreToken()) {
      try {
        const me = await api.me();
        setPetName(me.pet_name ?? "토리");
        setScreen(me.consent_required ? "consent" : "home");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          // 토큰 만료 → 조용히 로그인 화면으로
          setToken(null);
        } else {
          // 서버·네트워크 문제 → 로그인 강요 대신 재시도 화면
          setBootError(e instanceof Error ? e.message : "연결에 문제가 있어요");
        }
      }
    }
    setBooting(false);
  }, []);

  useEffect(() => {
    boot();
  }, [boot]);

  const handleLoggedIn = async () => {
    try {
      const me = await api.me();
      setPetName(me.pet_name ?? "토리");
      setScreen(me.consent_required ? "consent" : "home"); // 소셜 가입 사후 동의 게이트
      return;
    } catch {}
    setScreen("home");
  };

  const handleLogout = () => {
    setToken(null);
    setSpeech(null);
    setScreen("auth");
  };

  if (booting) {
    return <LoadingView message="숲으로 가는 중…" />;
  }
  if (bootError) {
    return (
      <ErrorView
        message={bootError}
        onRetry={boot}
        secondaryLabel="다른 계정으로 로그인"
        onSecondary={() => {
          setBootError(null);
          setScreen("auth");
        }}
      />
    );
  }

  const handleCheckinDone = (res: CheckinResponse) => {
    setSpeech(res);
    setScreen("home");
  };

  return (
    <>
      {screen === "auth" && <AuthScreen onLoggedIn={handleLoggedIn} />}
      {screen === "consent" && (
        <OnboardingScreen
          onDone={handleLoggedIn}
          onRejected={(msg) => {
            // 미성년 — 서버가 계정을 이미 삭제. 부드러운 안내 후 로그인 화면으로
            setBootError(msg);
            setToken(null);
            setScreen("auth");
          }}
        />
      )}
      {screen === "home" && (
        <HomeScreen
          speech={speech}
          onCheckin={() => {
            setSpeech(null); // 이전 체크인의 말풍선 세션 종료 (스레드는 로컬이라 되살릴 수 없음)
            setScreen("checkin");
          }}
          onTrend={() => {
            setSpeech(null); // 말풍선 닫힘 상태가 홈 로컬이라, 화면 이동 시 세션 종료 (재등장 버그)
            setScreen("trend");
          }}
          onLogout={handleLogout}
          onPetName={(name) => {
            setPetName(name);
            setSpeech(null); // 이전 말풍선은 이전 펫의 것 — 새 펫으로 리셋
          }}
        />
      )}
      {screen === "trend" && <CalendarScreen onBack={() => setScreen("home")} />}
      {screen === "checkin" && (
        <CheckinScreen
          petName={petName}
          onDone={handleCheckinDone}
          onBack={() => setScreen("home")}
        />
      )}
      <StatusBar style="dark" />
    </>
  );
}
