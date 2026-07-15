/**
 * 홈 — 숲에 사는 펫 (무디 레퍼런스: 고정 단일 화면, 팝업 구조).
 *  풀스크린 숲 씬 / 왼쪽 세로 아이콘 / 미션·안전은 팝업 / 하단 체크인 CTA
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import AuthImage from "../components/AuthImage";
import BreathingOverlay from "../components/BreathingOverlay";
import CelestialButton from "../components/CelestialButton";
import { AcornButton, BirdNest, Campfire, NoticeBoard, SproutPatch, StoryShelf, TreatBasket } from "../components/ForestButtons";
import TaleOverlay from "../components/TaleOverlay";
import WellbeingOverlay from "../components/WellbeingOverlay";
import ChatOverlay from "../components/ChatOverlay";
import RetroOverlay from "../components/RetroOverlay";
import ForestScene from "../components/ForestScene";
import PetAvatar from "../components/PetAvatar";
import PetSprite from "../components/PetSprite";
import PetHouse from "../components/PetHouse";
import Butterflies from "../components/Butterflies";
import DecorField from "../components/ForestDecor";
import DraggableSpot from "../components/DraggableSpot";
import PolaroidWall from "../components/PolaroidWall";
import RainLayer from "../components/RainLayer";
import WindLayer from "../components/WindLayer";
import SparkleLayer from "../components/SparkleLayer";
import SafetyCard from "../components/SafetyCard";
import { ErrorView, LoadingView } from "../components/StatusViews";
import { api, ApiError, CheckinResponse, ForestStatus, Mission, PetHome, photoSource, Polaroid, RetroStatus, TaleStatus, WellbeingStatus } from "../lib/api";
import { haptic } from "../lib/haptics";
import { CHEER_DEFAULT_HOURS, requestPermission, scheduleCheer } from "../lib/notifications";
import { colors, radius, shadow, timeTheme } from "../lib/theme";
import PetSettingsScreen from "./PetSettingsScreen";
import PlusPreview from "../components/PlusPreview";

interface Props {
  onCheckin: () => void;
  onTrend: () => void;
  onLogout: () => void;
  onPetName: (name: string) => void;
  speech?: CheckinResponse | null;
}


// 세계 오브젝트 기본 배치 (화면 % 좌상단 기준) — 배경 일러스트의 나무·잔디에 맞춘 자리
const DEFAULT_LAYOUT: Record<string, { x: number; y: number }> = {
  celestial: { x: 3.5, y: 5 },
  nest: { x: 5, y: 31 },
  acorn: { x: 81, y: 26 },
  board: { x: 5, y: 63 },
  house: { x: 60, y: 61.5 },
  campfire: { x: 42, y: 83.5 },
  patch: { x: 5, y: 83 },
  bench: { x: 79, y: 83.5 },
  basket: { x: 26, y: 86 },
};

// 온보딩 투어 진행 위치 — 리마운트엔 모듈 변수로, 앱 재시작엔 기기 저장으로 이어간다
let tourIndex = 0;
let tourLoaded = false; // 기기 저장값 1회 로드 가드
// 안부 모달 — 앱 실행(세션)당 1회만 묻는다 (홈 리마운트에는 다시 안 뜸)
let greetAskedThisSession = false;

const TOUR_STEPS = (name: string): string[] => [
  `안녕! 난 ${name}(이)야. 여기가 앞으로 우리가 함께 지낼 숲이야 🌲 (느낌표를 또 눌러봐!)`,
  "왼쪽 위의 해(밤엔 달)를 누르면 오늘 마음 날씨를 들려줄 수 있어. 그게 제일 중요해!",
  "나무 위 둥지의 아기새를 누르면 나랑 수다 떨 수 있어. 물뿌리개에선 작은 미션도 받을 수 있고!",
  "마음을 돌보면 도토리가 모여 — 오른쪽 나무의 도토리를 눌러봐. 간식도 주고 숲도 꾸밀 수 있어.",
  "왼쪽 게시판엔 네 마음이 스티커 달력으로 쌓여. 좋았던 기억은 사진처럼 하늘에 걸어둘 수도 있어 🖼️",
  "가운데 모닥불은 일주일에 한 번, 같이 한 주를 돌아보는 자리야 🔥 밤사이엔 네 하루가 동화가 되어 아침에 책장으로 편지가 와 📮",
  "숲의 물건들은 길게 꾹 누르면 원하는 자리로 옮길 수 있어! 꼬이면 우리 집(오른쪽 집)에서 '홈 배치 초기화'를 누르면 돼.",
  "그리고… 힘든 날엔 그냥 와. 내가 여기 있을게 💛",
];

const DECOR_META: Record<string, { emoji: string; name: string }> = {
  flower: { emoji: "🌼", name: "들꽃" },
  mushroom: { emoji: "🍄", name: "버섯" },
  lantern: { emoji: "🏮", name: "랜턴" },
  pond: { emoji: "🪷", name: "연못" },
};

export default function HomeScreen({ onCheckin, onTrend, onLogout, onPetName, speech }: Props) {
  const [home, setHome] = useState<PetHome | null>(null);
  const [mission, setMission] = useState<Mission | null>(null);
  const [missionOpen, setMissionOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [retro, setRetro] = useState<RetroStatus | null>(null);
  const [retroOpen, setRetroOpen] = useState(false);
  const [missionBusy, setMissionBusy] = useState(false);
  const [speechVisible, setSpeechVisible] = useState(true);
  const [followupInput, setFollowupInput] = useState("");
  const [followupThread, setFollowupThread] = useState<
    { user: string; pet: string; gmId?: number | null; pinned?: boolean }[]
  >([]);
  const [polaroidView, setPolaroidView] = useState<Polaroid | null>(null); // 기억 카드
  const [followupBusy, setFollowupBusy] = useState(false);
  const followupBusyRef = useRef(false);
  const [breathingOpen, setBreathingOpen] = useState(false);
  const [forest, setForest] = useState<ForestStatus | null>(null);
  const [forestOpen, setForestOpen] = useState(false);
  const [plusSource, setPlusSource] = useState<string | null>(null); // 플러스 미리보기 (진입 맥락)
  const [treatMsg, setTreatMsg] = useState<string | null>(null);
  const [basket, setBasket] = useState(0);
  const [basketHint, setBasketHint] = useState<string | null>(null);
  const [flight, setFlight] = useState<{ x0: number; y0: number; dx: number; dy: number } | null>(null);
  const flightProg = useRef(new Animated.Value(0)).current;
  const [shopMsg, setShopMsg] = useState<string | null>(null);
  const [forestBusy, setForestBusy] = useState(false);
  const [wellbeing, setWellbeing] = useState<WellbeingStatus | null>(null);
  const [taleStatus, setTaleStatus] = useState<TaleStatus | null>(null);
  const [taleOpen, setTaleOpen] = useState(false);
  // 읽은 도착분 날짜 (기기 저장) — undefined = 아직 로드 전 (읽음 오판 방지)
  const [taleSeenDate, setTaleSeenDate] = useState<string | null | undefined>(undefined);
  const [wellbeingOpen, setWellbeingOpen] = useState(false);
  const [growthOpen, setGrowthOpen] = useState(false);
  const [petAlerts, setPetAlerts] = useState<{ text: string; onSeen?: () => void }[]>([]);
  const [announceMsg, setAnnounceMsg] = useState<string | null>(null);
  const [gratitudeOpen, setGratitudeOpen] = useState(false);
  const [followupDone, setFollowupDone] = useState(false);
  const [followupSafety, setFollowupSafety] = useState<import("../lib/api").SafetyPayload | null>(null);
  const [worryOpen, setWorryOpen] = useState(false);
  const [worryText, setWorryText] = useState<string | null>(null);
  const [worryDone, setWorryDone] = useState(false);
  const [worryBusy, setWorryBusy] = useState(false);
  const [gratitudeDone, setGratitudeDone] = useState(false);
  const [gratitudeText, setGratitudeText] = useState("");
  const [gratitudeBusy, setGratitudeBusy] = useState(false);
  const needShownRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const t = timeTheme();

  const refresh = useCallback(() => {
    api.petHome().then(setHome).catch((e: Error) => setError(e.message));
    api.missionToday().then(setMission).catch(() => {});
    api.retroStatus().then(setRetro).catch(() => {});
    api.forestStatus()
      .then((f) => {
        setForest(f);
        setBasket(f.treat_basket ?? 0);
      })
      .catch(() => {});
    api.wellbeingStatus().then(setWellbeing).catch(() => {});
    api.taleToday().then(setTaleStatus).catch(() => {});
  }, []);

  useEffect(refresh, [refresh, speech]);
  useEffect(() => {
    SecureStore.getItemAsync("wemii_tale_seen").then(setTaleSeenDate).catch(() => {});
  }, []);

  // 성장 축하 — 새 단계에 도달했으면 모달
  useEffect(() => {
    if (home?.growth?.grew) setGrowthOpen(true);
  }, [home?.growth?.grew]);

  // ❗ 알림 큐 — 펫이 할 말이 있으면 느낌표만 띄우고, 누를 때만 공개·소비
  const lastLearningId = useRef<number | null>(null);
  useEffect(() => {
    const nl = home?.new_learning;
    if (!nl || lastLearningId.current === nl.id) return;
    lastLearningId.current = nl.id;
    setPetAlerts((q) => [
      ...q,
      {
        text: `나 방금 '${nl.item}' 배웠다? 헤헤, 너한테 배웠어.`,
        onSeen: () => api.learningSeen(nl.id).catch(() => {}),
      },
    ]);
  }, [home?.new_learning?.id]);

  const openPetAlert = () => {
    setPetAlerts((q) => {
      const [head, ...rest] = q;
      if (!head) return q;
      setAnnounceMsg(head.text);
      head.onSeen?.();
      setTimeout(() => setAnnounceMsg(null), 6500);
      return rest;
    });
  };

  // 🌲 첫 만남 온보딩 — 끝까지 다 볼 때까지 이어간다 (마음 날씨를 기록하고 와도,
  // 앱을 껐다 켜도 중단한 지점부터. 다 보면 영원히 종료 — 진행 위치는 기기 저장)
  const onboardSeeded = useRef(false);
  useEffect(() => {
    if (!home || onboardSeeded.current) return;
    onboardSeeded.current = true;
    const seed = () => {
      const steps = TOUR_STEPS(home.pet_name);
      if (tourIndex >= steps.length) return;
      setPetAlerts((q) => [
        ...q,
        ...steps.slice(tourIndex).map((text) => ({
          text,
          onSeen: () => {
            tourIndex += 1;
            SecureStore.setItemAsync("wemii_tour_index", String(tourIndex)).catch(() => {});
          },
        })),
      ]);
    };
    if (tourLoaded) {
      seed();
      return;
    }
    SecureStore.getItemAsync("wemii_tour_index")
      .then((v) => {
        tourLoaded = true;
        if (v) tourIndex = Math.max(tourIndex, parseInt(v, 10) || 0);
        seed();
      })
      .catch(() => {
        tourLoaded = true;
        seed();
      });
  }, [home]);

  // 필요 표출 — 배움이 대기 중이 아닐 때, 세션당 1번 ❗로
  useEffect(() => {
    if (!home?.need || needShownRef.current) return;
    needShownRef.current = true;
    const text = home.need.text;
    setPetAlerts((q) => [...q, { text }]);
  }, [home?.need]);

  const closeGrowth = () => {
    setGrowthOpen(false);
    haptic.success();
    api.stageSeen().then(refresh).catch(() => {});
  };

  // 알림 권한 — 펫이 부화한 뒤(stage>=1) 세션당 1회, 성장 축하 모달을 닫은 다음에.
  // (감정적 몰입 순간 = 무디 §1. 이미 허용/거부 상태면 OS가 다이얼로그를 안 띄움 — 정상)
  const notifAskedRef = useRef(false);
  useEffect(() => {
    if (notifAskedRef.current || !home || growthOpen) return;
    if ((home.growth?.stage ?? 0) >= 1) {
      notifAskedRef.current = true;
      requestPermission().catch(() => {});
    }
  }, [home, growthOpen]);

  // 🎂 생일 — 세션당 1회, 펫이 먼저 축하 (birthday blues 고려한 곁에 있는 톤)
  const birthdayShownRef = useRef(false);
  useEffect(() => {
    if (!home?.is_birthday || birthdayShownRef.current) return;
    birthdayShownRef.current = true;
    const gift = home.birthday_gift ? " 숲에 작은 케이크도 준비했어. 🎂" : "";
    setPetAlerts((q) => [
      ...q,
      { text: `오늘 네 생일이야. 내가 제일 먼저 축하하고 싶었어.${gift} 함께해줘서 고마워 💛` },
    ]);
  }, [home?.is_birthday]);

  // 안부 모달 — 앱을 새로 열었을 때 아직 체크인 전이면 1회, 안부를 물으며 체크인 유도.
  // 체크인한 날은 안 뜬다(유도가 목적이라 중복이면 소음). '조금 있다가'로 닫으면
  // 이번 실행에선 다시 안 묻고, 다음 실행에 체크인 전이면 다시 묻는다 — 문구 그대로의 의미.
  const [dailyGreetOpen, setDailyGreetOpen] = useState(false);
  useEffect(() => {
    if (!home || greetAskedThisSession) return;
    greetAskedThisSession = true;
    if (home.checked_in_today || home.checkin_count === 0) return; // 첫날은 온보딩 투어가 담당
    setDailyGreetOpen(true);
  }, [home]);

  // 마음 응원 소프트 제안 — 평생 1회, 체크인 습관이 좀 붙은 뒤(2회+)에만.
  // 케어 검수: 옵트인 원칙 — 기본 꺼짐, 거절하면 다시 묻지 않는다 (설정에서 언제든 가능).
  const cheerProposedRef = useRef(false);
  useEffect(() => {
    if (!home || cheerProposedRef.current) return;
    if (!home.checked_in_today || home.checkin_count < 2) return;
    cheerProposedRef.current = true;
    SecureStore.getItemAsync("wemii_cheer_proposed")
      .then((seen) => {
        if (seen) return;
        SecureStore.setItemAsync("wemii_cheer_proposed", "1").catch(() => {});
        setPetAlerts((q) => [
          ...q,
          {
            text: "있잖아… 가끔 내가 먼저 말 걸어도 돼? 하루에 한 번, 짧은 응원 하나 보낼게.",
            onSeen: () =>
              Alert.alert(
                "마음 응원",
                `${home.pet_name}가 하루 한 번(낮 12시쯤) 응원을 보낼까요?\n설정에서 언제든 바꿀 수 있어요.`,
                [
                  { text: "괜찮아", style: "cancel" },
                  {
                    text: "좋아",
                    onPress: () =>
                      scheduleCheer(CHEER_DEFAULT_HOURS.slice(0, 1), home.pet_name).catch(() => {}),
                  },
                ],
              ),
          },
        ]);
      })
      .catch(() => {});
  }, [home]);

  // 📮 편지 도착 알림 — 미열람 도착분이 있으면 펫이 ❗로 알려준다 (벤치 반짝만으론 발견 어려움)
  const taleAlertRef = useRef(false);
  useEffect(() => {
    if (taleAlertRef.current || !taleStatus) return;
    if (taleSeenDate === undefined) return; // 읽음 기록 로드 전엔 판단 보류
    const hasUnread =
      (taleStatus.reason === "arrived" || taleStatus.reason === "arriving") &&
      taleStatus.tale_date !== taleSeenDate;
    if (!hasUnread) return;
    taleAlertRef.current = true;
    setPetAlerts((q) => [
      ...q,
      { text: "벤치에 편지가 와 있어! 밤사이 숲에서 쓴 이야기야 📮 오른쪽 아래 책장을 봐봐." },
    ]);
  }, [taleStatus, taleSeenDate]);

  // 🌲 함께한 날 (P2 기념일) — 서버가 마일스톤 당일 1회만 내려준다 (고정문구·곁에 있는 톤)
  const annivShownRef = useRef(false);
  useEffect(() => {
    const a = home?.anniversary;
    if (!a || annivShownRef.current) return;
    annivShownRef.current = true;
    setPetAlerts((q) => [
      ...q,
      { text: `${a.message} 도토리 ${a.gift_acorns}개, 내 마음이야 🌰` },
    ]);
  }, [home?.anniversary]);

  useEffect(() => {
    setSpeechVisible(true);
    setFollowupInput("");
    setFollowupThread([]);
  }, [speech]);

  const sendFollowup = async () => {
    const text = followupInput.trim();
    if (!text || followupBusyRef.current || !speech) return;
    followupBusyRef.current = true;
    setFollowupBusy(true);
    setFollowupInput("");
    try {
      const res = await api.checkinFollowup(speech.checkin_id, text);
      setFollowupThread((prev) => [
        ...prev,
        { user: text, pet: res.reply, gmId: res.good_moment_id },
      ]);
    } catch {
      setFollowupThread((prev) => [
        ...prev,
        { user: text, pet: "앗, 잠깐 연결이 흔들렸어. 다시 한 번 말해줄래?" },
      ]);
    } finally {
      followupBusyRef.current = false;
      setFollowupBusy(false);
    }
  };

  // P2 폴라로이드 — 좋은 순간을 숲에 걸기 (사용자 직접 행위만, 자동 선정 금지)
  // 첫 사용 코치 — 기능을 처음 쓴 순간에 딱 한 번 (무디 코치마크 문법)
  const coachOnce = (key: string, text: string) => {
    SecureStore.getItemAsync(key)
      .then((seen) => {
        if (seen) return;
        SecureStore.setItemAsync(key, "1").catch(() => {});
        setPetAlerts((q) => [...q, { text }]);
      })
      .catch(() => {});
  };

  const pinGoodMoment = async (idx: number, gmId: number) => {
    try {
      const res = await api.pinPolaroid({ good_moment_id: gmId });
      setForest((f) => (f ? { ...f, polaroids: res.polaroids } : f));
      setFollowupThread((prev) =>
        prev.map((turn, i) => (i === idx ? { ...turn, pinned: true } : turn)),
      );
      coachOnce(
        "wemii_coach_polaroid",
        "하늘에 폴라로이드가 걸렸어! 길게 꾹 누르면 원하는 자리로 옮길 수 있어 🖼️",
      );
    } catch (e) {
      // 펫 말풍선(announcement)으로 나가므로 펫의 반말 고정문구 (서버 존댓말 금지 — 케어 검수)
      const slotFull = e instanceof ApiError && e.status === 409;
      setTreatMsg(
        slotFull
          ? "숲엔 여섯 장까지만 걸 수 있어. 하나 떼면 돼!"
          : "지금은 걸 수가 없네. 조금 있다 다시 해볼래?",
      );
      setTimeout(() => setTreatMsg(null), 2800);
    }
  };

  // 홈 꾸미기 — 세계 오브젝트 위치 (서버 저장분 ?? 기본 배치)
  const spotPos = (key: string) => home?.layout?.[key] ?? DEFAULT_LAYOUT[key];
  useEffect(() => {
    if (home) setBasket(home.treat_basket ?? 0);
  }, [home?.treat_basket]);
  const moveSpot = (key: string, x: number, y: number) => {
    setHome((h) => (h ? { ...h, layout: { ...h.layout, [key]: { x, y } } } : h));
    api.setHomeLayout(key, x, y).catch(() => {});
  };
  const setTheme = (theme: string) => {
    setHome((h) => (h ? { ...h, forest_theme: theme } : h));
    api.setForestTheme(theme).catch(() => {});
  };

  const moveDecor = (id: string, x: number, y: number) => {
    const decorId = Number(id);
    setForest((f) =>
      f
        ? { ...f, items: f.items.map((d) => (d.id === decorId ? { ...d, x, y } : d)) }
        : f,
    );
    api.moveDecor(decorId, x, y).catch(() => {});
  };

  // 길게 눌러 이동 — 낙관적 반영 후 서버 저장 (실패해도 다음 로드에서 서버 위치로 복원)
  const movePolaroid = (id: number, x: number, y: number) => {
    setForest((f) =>
      f
        ? { ...f, polaroids: f.polaroids.map((p) => (p.id === id ? { ...p, x, y } : p)) }
        : f,
    );
    api.movePolaroid(id, x, y).catch(() => {});
  };

  const unpinPolaroid = async () => {
    if (!polaroidView) return;
    try {
      const res = await api.unpinPolaroid(polaroidView.id);
      setForest((f) => (f ? { ...f, polaroids: res.polaroids } : f));
    } catch {}
    setPolaroidView(null);
  };

  const buyTreat = async () => {
    if (forestBusy) return;
    setForestBusy(true);
    try {
      const res = await api.forestTreatBuy();
      setForest((f) => (f ? { ...f, acorns: res.acorns } : f));
      setBasket(res.basket);
      haptic.tick();
    } catch (e) {
      setShopMsg(e instanceof Error ? e.message : "도토리가 부족해요");
      setTimeout(() => setShopMsg(null), 2500);
    } finally {
      setForestBusy(false);
    }
  };

  // 간식 먹이기 — 쿠키가 바구니에서 펫에게 날아간 뒤 반응·답례가 이어진다
  const feedTreat = async () => {
    if (forestBusy || flight) return;
    if (basket <= 0) {
      // 케어 검수: 탭 반응에서만 노출 (푸시·배지·혼잣말로 이동 금지 — 재촉이 됨)
      setBasketHint("바구니가 비어 있어요. 도토리 상점에서 간식을 담아올 수 있어요");
      setTimeout(() => setBasketHint(null), 2800);
      return;
    }
    setForestBusy(true);
    try {
      const res = await api.forestTreat();
      setBasket(res.basket);
      const { width, height } = Dimensions.get("window");
      const bp = spotPos("basket");
      const x0 = (bp.x / 100) * width + 31;
      const y0 = (bp.y / 100) * height + 6;
      const dx = width / 2 - 12 - x0;
      const dy = height * 0.83 - 46 - y0;
      setFlight({ x0, y0, dx, dy });
      flightProg.setValue(0);
      Animated.timing(flightProg, {
        toValue: 1,
        duration: 700,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        setFlight(null);
        haptic.success();
        setTreatMsg(res.reaction);
        if (res.gift) {
          // 오늘 첫 간식 답례 — 반응 다음에 한 박자 늦게
          const gift = res.gift;
          setTimeout(() => {
            setTreatMsg(gift);
            haptic.light();
            setTimeout(() => setTreatMsg(null), 4200);
          }, 3400);
        } else {
          setTimeout(() => setTreatMsg(null), 3200);
        }
      });
    } catch (e) {
      setBasketHint(e instanceof Error ? e.message : "잠시 뒤에 다시 시도해 주세요");
      setTimeout(() => setBasketHint(null), 2500);
    } finally {
      setForestBusy(false);
    }
  };

  const buyDecor = async (type: string) => {
    if (forestBusy) return;
    setForestBusy(true);
    try {
      const res = await api.forestDecorate(type);
      setForest((f) => (f ? { ...f, items: res.items, acorns: res.acorns } : f));
      coachOnce(
        "wemii_coach_decor",
        "숲에 장식이 놓였어! 마음에 안 드는 자리면 길게 꾹 눌러서 옮겨봐 🌿",
      );
    } catch (e) {
      setShopMsg(e instanceof Error ? e.message : "지금은 놓을 수 없어요");
      setTimeout(() => setShopMsg(null), 2500);
    } finally {
      setForestBusy(false);
    }
  };

  const missionBusyRef = useRef(false); // 더블탭 가드
  const nextMission = async () => {
    if (missionBusyRef.current) return;
    missionBusyRef.current = true;
    setMissionBusy(true);
    try {
      setMission(await api.missionNext());
    } catch {}
    missionBusyRef.current = false;
    setMissionBusy(false);
  };
  const completeMission = async () => {
    if (missionBusyRef.current || mission?.status === "done") return;
    missionBusyRef.current = true;
    setMissionBusy(true);
    try {
      setMission(await api.missionComplete());
    } catch {}
    missionBusyRef.current = false;
    setMissionBusy(false);
  };

  if (!home) {
    if (error) {
      return (
        <ErrorView
          message={error}
          onRetry={() => {
            setError(null);
            refresh();
          }}
        />
      );
    }
    return <LoadingView message="숲으로 가는 중…" />;
  }

  const st = home.pet_state;
  return (
    <View style={{ flex: 1 }}>
      <ForestScene t={t} mood={st.quadrant} arc={home.forest_arc} birthday={home.is_birthday} theme={home.forest_theme} />
      <PolaroidWall
        polaroids={forest?.polaroids ?? []}
        onOpen={setPolaroidView}
        onMove={movePolaroid}
      />
      <DecorField items={forest?.items ?? []} night={t.night} onMove={moveDecor} />
      <Butterflies night={t.night} />
      {st.quadrant === "negative_low" && <RainLayer />}
      {st.quadrant === "negative_high" && <WindLayer />}
      {st.quadrant === "positive_high" && <SparkleLayer />}

      {/* 하루 안부 모달 — 그날 첫 진입에 펫이 안부를 묻고 체크인으로 초대 */}
      <Modal
        statusBarTranslucent
        visible={dailyGreetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDailyGreetOpen(false)}
      >
        <View style={s.modalDim}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDailyGreetOpen(false)} />
          <View style={s.dailyCard}>
            <PetSprite
              species={home.pet_species}
              quadrant="neutral"
              costume={home.pet_costume}
              size={72}
            />
            <Text style={s.dailyTitle}>
              {t.greeting} {t.emoji}
            </Text>
            <Text style={s.dailyBody}>지금 마음은 어때? 잠깐이면 돼{"\n"}오늘 얘기 들려줄래?</Text>
            <Pressable
              style={s.dailyCta}
              onPress={() => {
                setDailyGreetOpen(false);
                onCheckin();
              }}
            >
              <Text style={s.dailyCtaText}>지금 얘기하기 🌱</Text>
            </Pressable>
            <Pressable onPress={() => setDailyGreetOpen(false)} hitSlop={8}>
              <Text style={s.dailyLater}>조금 있다가</Text>
            </Pressable>
          </View>
        </View>
      </Modal>


      {/* 세계 오브젝트 — 전부 길게 눌러 옮길 수 있다 (홈 꾸미기, 서버 저장) */}
      {!chatOpen && (
        <>
          {/* 하늘의 해/달 — 체크인 */}
          <DraggableSpot id="celestial" {...spotPos("celestial")} onMove={moveSpot}>
            <CelestialButton night={t.night} checkedIn={home.checked_in_today} onPress={onCheckin} size={162} />
          </DraggableSpot>

          {/* 도토리 → 숲 상점 */}
          {forest && (
            <DraggableSpot id="acorn" {...spotPos("acorn")} onMove={moveSpot}>
              <AcornButton count={forest.acorns} onPress={() => setForestOpen(true)} />
            </DraggableSpot>
          )}

          {/* 게시판 → 마음 기록 */}
          <DraggableSpot id="board" {...spotPos("board")} onMove={moveSpot}>
            <NoticeBoard onPress={onTrend} />
          </DraggableSpot>

          {/* 모닥불 → 주간 회고 */}
          <DraggableSpot id="campfire" {...spotPos("campfire")} onMove={moveSpot}>
            <Campfire
              lit={!!retro?.available}
              onPress={() => {
                if (retro?.available) setRetroOpen(true);
                else {
                  setTreatMsg(
                    retro?.done_this_week
                      ? "이번 주 마음은 이미 나눴어요 🌙 다음 주에 또 피워요"
                      : "이번 주 기록이 쌓이면 모닥불이 켜져요",
                  );
                  setTimeout(() => setTreatMsg(null), 2800);
                }
              }}
            />
          </DraggableSpot>

          {/* 둥지 → 대화 / 텃밭 → 미션 / 책장 → 동화 편지 */}
          <DraggableSpot id="nest" {...spotPos("nest")} onMove={moveSpot}>
            <BirdNest onPress={() => setChatOpen(true)} />
          </DraggableSpot>
          <DraggableSpot id="patch" {...spotPos("patch")} onMove={moveSpot}>
            <SproutPatch
              pending={mission?.status === "pending" || !mission}
              bloomed={mission?.status === "done"}
              onPress={() => setMissionOpen(true)}
            />
          </DraggableSpot>
          <DraggableSpot id="bench" {...spotPos("bench")} onMove={moveSpot}>
            <StoryShelf
              ready={
                // 아침 도착분이 있고 아직 안 읽었을 때 반짝 (무디 빨간점 문법)
                (taleStatus?.reason === "arrived" || taleStatus?.reason === "arriving") &&
                taleStatus.tale_date !== taleSeenDate
              }
              onPress={() => setTaleOpen(true)}
            />
          </DraggableSpot>

          {/* 간식 바구니 — 상점에서 담아 온 간식을 꺼내 먹인다 */}
          <DraggableSpot id="basket" {...spotPos("basket")} onMove={moveSpot}>
            <TreatBasket count={basket} onPress={feedTreat} />
          </DraggableSpot>

          {/* 펫의 집 — 터치하면 설정 */}
          {!settingsOpen && (
            <DraggableSpot id="house" {...spotPos("house")} onMove={moveSpot}>
              <PetHouse size={142} petName={home.pet_name} onPress={() => setSettingsOpen(true)} />
            </DraggableSpot>
          )}
        </>
      )}

      {/* 펫 말풍선 (체크인 응답) — A1 후속 대화가 이 안에서 일어난다 */}
      {!chatOpen && speech && speechVisible && (
        <View style={s.speechWrap}>
          <View style={s.speechBubble}>
            <Text style={[s.speechText, { paddingRight: 20 }]}>{speech.pet_reply}</Text>
            <Pressable
              onPress={() => setSpeechVisible(false)}
              hitSlop={10}
              style={s.speechCloseBtn}
            >
              <Text style={s.speechClose}>✕</Text>
            </Pressable>

            {/* 기억 오브젝트가 숲에 생겼을 때 (해자 A) */}
            {speech.earned_decor && (
              <View style={s.earnedChip}>
                <Text style={s.earnedText}>
                  🌱 {speech.earned_decor.note ?? "오늘의 표식"}이 숲에 생겼어
                </Text>
              </View>
            )}

            {/* 사진 업로드 실패 안내 — 무언 유실 방지 (시스템 캡션, 펫 발화 아님) */}
            {speech.photo_warning && (
              <Text style={s.photoWarn}>
                📷 {speech.photo_warning} · 오늘 기록은 잘 저장됐어요
              </Text>
            )}

            {/* 함께 숨쉬기 제안 (긴장 4+) */}
            {speech.suggest_breathing && followupThread.length === 0 && (
              <Pressable style={s.breathBtn} onPress={() => setBreathingOpen(true)}>
                <Text style={s.breathBtnText}>🫁 {home.pet_name}랑 같이 숨쉬기 (1분)</Text>
              </Pressable>
            )}

            {/* BA 브리지 — 가라앉은 날, 초소형 미션 초대 (프로토콜 ② — 강요 없는 버튼 하나) */}
            {speech.suggest_mission && followupThread.length === 0 && (
              <Pressable style={s.missionBridgeBtn} onPress={() => setMissionOpen(true)}>
                <Text style={s.missionBridgeText}>🌱 아주 작은 것 하나만, 같이 해볼래?</Text>
              </Pressable>
            )}

            {/* ② 걱정 주머니 제안 — 반추 감지 + 비위기 (플래그 뒤, 옵트인) */}
            {speech.suggest_worry && speech.user_text && followupThread.length === 0 && (
              <Pressable
                style={s.missionBridgeBtn}
                onPress={async () => {
                  try {
                    const res = await api.worryHold(speech.user_text!);
                    setAnnounceMsg(res.reply);
                    setTimeout(() => setAnnounceMsg(null), 6500);
                    setSpeechVisible(false);
                  } catch {}
                }}
              >
                <Text style={s.missionBridgeText}>🍂 이 걱정, 나한테 맡겨둘래?</Text>
              </Pressable>
            )}

            {/* 후속 질문 + 미니 대화 스레드 — 입력창은 닫기 전까지 유지 */}
            {speech.followup_question && (
              <>
                <Text style={s.followupQ}>{speech.followup_question}</Text>
                {followupThread.length > 0 && (
                  <ScrollView style={s.threadScroll} nestedScrollEnabled>
                    {followupThread.map((turn, i) => (
                      <View key={i}>
                        <View style={s.threadUser}>
                          <Text style={s.threadUserText}>{turn.user}</Text>
                        </View>
                        <View style={s.followupReplyBox}>
                          <Text style={s.speechText}>{turn.pet}</Text>
                        </View>
                        {turn.gmId != null &&
                          (turn.pinned ? (
                            <Text style={s.pinDone}>숲에 걸었어 🌲</Text>
                          ) : (
                            <Pressable
                              style={s.pinOffer}
                              onPress={() => pinGoodMoment(i, turn.gmId!)}
                            >
                              <Text style={s.pinOfferText}>🖼️ 이 순간, 숲에 걸어둘까?</Text>
                            </Pressable>
                          ))}
                      </View>
                    ))}
                  </ScrollView>
                )}
                <View style={s.followupRow}>
                  <TextInput
                    style={s.followupInput}
                    placeholder={
                      followupThread.length === 0 ? "편하게 답해봐요 (선택)" : "더 얘기해도 돼요"
                    }
                    placeholderTextColor={colors.subtext}
                    value={followupInput}
                    onChangeText={setFollowupInput}
                    multiline
                    editable={!followupBusy}
                  />
                  <Pressable
                    style={[s.followupSend, (followupBusy || !followupInput.trim()) && { opacity: 0.4 }]}
                    onPress={sendFollowup}
                    disabled={followupBusy}
                  >
                    {followupBusy ? (
                      <ActivityIndicator size="small" color={colors.primaryText} />
                    ) : (
                      <Text style={s.followupSendText}>↑</Text>
                    )}
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      )}

      {/* 간식 쿠키 비행 — 바구니에서 펫에게 포물선 */}
      {flight && (
        <Animated.Text
          pointerEvents="none"
          style={{
            position: "absolute",
            left: flight.x0,
            top: flight.y0,
            fontSize: 26,
            zIndex: 6,
            transform: [
              {
                translateX: flightProg.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, flight.dx],
                }),
              },
              {
                translateY: flightProg.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: [0, Math.min(flight.dy, 0) / 2 - 90, flight.dy],
                }),
              },
              {
                scale: flightProg.interpolate({
                  inputRange: [0, 0.85, 1],
                  outputRange: [1, 1, 0.35],
                }),
              },
            ],
          }}
        >
          🍪
        </Animated.Text>
      )}

      {/* 빈 바구니 안내 — 시스템 캡션 (펫 발화 아님), 탭했을 때만 */}
      {basketHint && (
        <View style={s.treatToast} pointerEvents="none">
          <Text style={s.treatToastText}>{basketHint}</Text>
        </View>
      )}

      {/* 펫 — 잔디 위에서 산책 */}
      <View style={s.petArea} pointerEvents="box-none">
        <PetAvatar
          species={home.pet_species}
          quadrant={st.quadrant}
          intensity={st.intensity}
          costume={home.pet_costume}
          size={92}
          wander
          pettable
          stage={home.growth?.stage ?? 3}
          extraMurmurs={home.murmurs ?? []}
          announcement={announceMsg ?? treatMsg}
          alertVisible={petAlerts.length > 0}
          onAlertPress={openPetAlert}
        />
      </View>


      {/* 마음 웰빙 체크 초대 — 2주 1회 */}
      {!chatOpen && !retro?.available && wellbeing?.available && (
        <Pressable style={s.retroCard} onPress={() => setWellbeingOpen(true)}>
          <Text style={s.retroText}>🌱 요즘 마음 돌아보기 (1분)</Text>
          <Text style={s.retroSub}>{home.pet_name}가 요즘 네 마음이 궁금하대요</Text>
        </Pressable>
      )}

      {/* ① 위기 후 팔로업 — 무참조 안부, 응답 강요 없음 (플래그 뒤: 서버가 null이면 없음) */}
      {!chatOpen && home.crisis_followup && !followupDone && (
        <View style={s.followupCard}>
          <Text style={s.followupText}>{home.crisis_followup}</Text>
          <View style={s.followupBtns}>
            {([["ok", "괜찮아지고 있어"], ["hard", "아직 힘들어"]] as const).map(([key, label]) => (
              <Pressable
                key={key}
                style={s.followupBtn}
                onPress={async () => {
                  setFollowupDone(true);
                  try {
                    const res = await api.followupRespond(key);
                    setAnnounceMsg(res.reply);
                    setTimeout(() => setAnnounceMsg(null), 6500);
                    if (res.safety) setFollowupSafety(res.safety);
                  } catch {}
                }}
              >
                <Text style={s.followupBtnText}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {/* ② 걱정 꺼내기 초대 (저녁, 플래그 뒤) */}
      {!chatOpen && home.worry?.invite && !worryDone && !home.crisis_followup && (
        <Pressable
          style={s.retroCard}
          onPress={async () => {
            try {
              const res = await api.worryGet();
              setWorryText(res.text);
              setWorryOpen(true);
            } catch {
              setWorryDone(true);
            }
          }}
        >
          <Text style={s.retroText}>🍂 {home.worry.invite}</Text>
          <Text style={s.retroSub}>네가 맡긴 걱정, {home.pet_name}가 잘 갖고 있어요</Text>
        </Pressable>
      )}

      {/* 저녁 감사 한 줄 (③ 음미) — 다른 초대 카드가 없을 때만 (저녁 표면 통합 §5) */}
      {!chatOpen && !retro?.available && !wellbeing?.available &&
        home.gratitude_invite && !gratitudeDone && (
        <Pressable style={s.retroCard} onPress={() => setGratitudeOpen(true)}>
          <Text style={s.retroText}>🌙 오늘의 좋았던 순간 하나</Text>
          <Text style={s.retroSub}>{home.pet_name}가 궁금해해요</Text>
        </Pressable>
      )}



      {/* 대화 오버레이 — 숲과 펫이 뒤로 비침 */}
      {chatOpen && (
        <ChatOverlay
          petName={home.pet_name}
          onClose={() => {
            setChatOpen(false);
            refresh(); // 대화에서 생긴 변화(배움·도토리)를 홈에 반영
          }}
        />
      )}

      {/* 주간 회고 오버레이 */}
      {retroOpen && retro && (
        <RetroOverlay
          petName={home.pet_name}
          status={retro}
          onClose={() => setRetroOpen(false)}
          onDone={refresh}
        />
      )}

      {/* ② 걱정 꺼내기 — 원문은 본인 열람, 펫은 내용을 해석·언급하지 않는다 */}
      <Modal statusBarTranslucent visible={worryOpen} transparent animationType="fade" onRequestClose={() => setWorryOpen(false)}>
        <Pressable style={s.modalDim} onPress={() => setWorryOpen(false)}>
          <Pressable style={s.gratitudeCard} onPress={() => {}}>
            <Text style={s.gratitudeQ}>🍂 네가 맡긴 거, 여기 있어.</Text>
            <Text style={s.worryNote}>{worryText}</Text>
            <View style={s.followupBtns}>
              {([["lighter", "좀 가벼워졌어"], ["still", "아직 걱정돼"]] as const).map(([key, label]) => (
                <Pressable
                  key={key}
                  style={[s.followupBtn, worryBusy && { opacity: 0.5 }]}
                  disabled={worryBusy}
                  onPress={async () => {
                    setWorryBusy(true);
                    try {
                      const res = await api.worryResolve(key);
                      setWorryOpen(false);
                      setWorryDone(true);
                      setAnnounceMsg(res.reply);
                      setTimeout(() => setAnnounceMsg(null), 6500);
                      if (res.offer_chat) setChatOpen(true); // 강요 없는 수다 연결 — 원문은 전달하지 않는다
                    } catch {
                      setWorryOpen(false);
                    } finally {
                      setWorryBusy(false);
                    }
                  }}
                >
                  <Text style={s.followupBtnText}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ① '아직 힘들어' → 핫라인 카드 (비강제) */}
      <Modal statusBarTranslucent visible={!!followupSafety} transparent animationType="fade" onRequestClose={() => setFollowupSafety(null)}>
        <View style={s.modalDim}>
          <View style={[s.modalCard, { gap: 10 }]}>
            {followupSafety && <SafetyCard safety={followupSafety} />}
            <Pressable style={s.missionBtn} onPress={() => setFollowupSafety(null)}>
              <Text style={s.missionBtnText}>닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 저녁 감사 입력 — 원터치 탈출구('오늘은 딱히 없어') 필수, 재시도·설득 없음 */}
      <Modal statusBarTranslucent visible={gratitudeOpen} transparent animationType="fade" onRequestClose={() => setGratitudeOpen(false)}>
        <Pressable style={s.modalDim} onPress={() => setGratitudeOpen(false)}>
          <Pressable style={s.gratitudeCard} onPress={() => {}}>
            <Text style={s.gratitudeQ}>🌙 {home.gratitude_invite}</Text>
            <TextInput
              style={s.gratitudeInput}
              value={gratitudeText}
              onChangeText={setGratitudeText}
              placeholder="작은 것일수록 좋아요"
              placeholderTextColor={colors.subtext}
              multiline
              maxLength={300}
            />
            <Pressable
              style={[s.gratitudeSave, (gratitudeBusy || !gratitudeText.trim()) && { opacity: 0.5 }]}
              disabled={gratitudeBusy || !gratitudeText.trim()}
              onPress={async () => {
                setGratitudeBusy(true);
                try {
                  const res = await api.gratitudeSave(gratitudeText.trim());
                  setGratitudeOpen(false);
                  setGratitudeDone(true);
                  setGratitudeText("");
                  setAnnounceMsg(res.reply);
                  setTimeout(() => setAnnounceMsg(null), 6500);
                } catch {
                  setGratitudeOpen(false);
                } finally {
                  setGratitudeBusy(false);
                }
              }}
            >
              <Text style={s.gratitudeSaveText}>들려주기</Text>
            </Pressable>
            <Pressable
              style={s.gratitudeSkip}
              disabled={gratitudeBusy}
              onPress={async () => {
                setGratitudeBusy(true);
                try {
                  const res = await api.gratitudeSkip();
                  setAnnounceMsg(res.reply);
                  setTimeout(() => setAnnounceMsg(null), 6500);
                } catch {}
                setGratitudeOpen(false);
                setGratitudeDone(true);
                setGratitudeBusy(false);
              }}
            >
              <Text style={s.gratitudeSkipText}>오늘은 딱히 없어</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 숲 상점 — 도토리로 간식·장식 */}
      <Modal statusBarTranslucent visible={forestOpen} transparent animationType="fade" onRequestClose={() => setForestOpen(false)}>
        <Pressable style={s.modalDim} onPress={() => setForestOpen(false)}>
          <Pressable style={s.forestCard} onPress={() => {}}>
            <Text style={s.forestTitle}>🌰 도토리 {forest?.acorns ?? 0}개</Text>
            <Text style={s.forestSub}>
              마음 날씨·대화·미션으로 하루 {forest?.daily_cap ?? 5}개까지 모여요
            </Text>

            <Pressable
              style={[s.treatBtn, (forestBusy || basket >= (forest?.treat_basket_max ?? 5)) && { opacity: 0.5 }]}
              onPress={buyTreat}
              disabled={forestBusy || basket >= (forest?.treat_basket_max ?? 5)}
            >
              <Text style={s.treatBtnText}>
                🍪 간식 담기 (🌰1) · 바구니 {basket}/{forest?.treat_basket_max ?? 5}
              </Text>
            </Pressable>
            <Text style={s.basketGuide}>담아 둔 간식은 숲의 바구니에서 꺼내 줄 수 있어요</Text>

            <Text style={s.decorHeader}>숲 꾸미기</Text>
            {Object.entries(forest?.catalog ?? {}).map(([type, info]) => {
              const owned = (forest?.items ?? []).filter((i) => i.type === type).length;
              const soldout = owned >= info.max;
              return (
                <View key={type} style={s.decorRow}>
                  <Text style={s.decorName}>
                    {DECOR_META[type]?.emoji ?? "🎍"} {DECOR_META[type]?.name ?? type}
                    <Text style={s.decorOwned}>  {owned}/{info.max}</Text>
                  </Text>
                  <Pressable
                    style={[s.decorBuy, (soldout || forestBusy) && { opacity: 0.4 }]}
                    onPress={() => buyDecor(type)}
                    disabled={soldout || forestBusy}
                  >
                    <Text style={s.decorBuyText}>{soldout ? "완성" : `🌰${info.cost}`}</Text>
                  </Pressable>
                </View>
              );
            })}
            {shopMsg && <Text style={s.shopMsg}>{shopMsg}</Text>}

            {/* 숲 테마 (플러스 — 베타 전원 사용 가능) */}
            <Text style={s.decorHeader}>숲 테마 ✨</Text>
            <View style={s.themeRow}>
              {[
                { key: "default", name: "🌳 숲" },
                { key: "sakura", name: "🌸 벚꽃숲" },
                { key: "beach", name: "🌊 바닷가" },
                { key: "snow", name: "❄️ 눈숲" },
              ].map((th) => (
                <Pressable
                  key={th.key}
                  style={[s.themeChip, home.forest_theme === th.key && s.themeChipOn]}
                  onPress={() => setTheme(th.key)}
                >
                  <Text style={[s.themeText, home.forest_theme === th.key && s.themeTextOn]}>
                    {th.name}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* 위미 플러스 미리보기 진입 (수익화 1단계 — 소비 맥락에서만 노출) */}
            <Pressable
              style={s.plusEntry}
              onPress={() => {
                setForestOpen(false);
                setPlusSource("shop");
              }}
            >
              <Text style={s.plusEntryTitle}>✨ 위미 플러스 (준비 중)</Text>
              <Text style={s.plusEntrySub}>숲 테마·매일 동화가 와요 →</Text>
            </Pressable>

            <Pressable onPress={() => setForestOpen(false)} hitSlop={8}>
              <Text style={s.forestClose}>닫기</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 위미 플러스 미리보기 + 사전등록 */}
      <PlusPreview
        visible={plusSource != null}
        source={plusSource ?? "unknown"}
        onClose={() => setPlusSource(null)}
      />

      {/* 폴라로이드 기억 카드 (P2) — 탭하면 그날을 되짚는다 */}
      <Modal
        statusBarTranslucent
        visible={!!polaroidView}
        transparent
        animationType="fade"
        onRequestClose={() => setPolaroidView(null)}
      >
        <View style={s.modalDim}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPolaroidView(null)} />
          {polaroidView && (
            <View style={s.memoryCard}>
              <Text style={s.memoryDate}>
                {polaroidView.date.slice(0, 10).replace("-", "년 ").replace("-", "월 ")}일의 기억
              </Text>
              {polaroidView.emotion && (
                <Text style={s.memoryEmotion}>그날의 마음: {polaroidView.emotion}</Text>
              )}
              {polaroidView.photo_id && (
                <AuthImage source={photoSource(polaroidView.photo_id)} style={s.memoryPhoto} />
              )}
              {polaroidView.snippet && (
                <Text style={s.memorySnippet}>“{polaroidView.snippet}”</Text>
              )}
              <View style={s.memoryBtnRow}>
                <Pressable onPress={unpinPolaroid} hitSlop={8}>
                  <Text style={s.memoryUnpin}>숲에서 떼기</Text>
                </Pressable>
                <Pressable style={s.memoryClose} onPress={() => setPolaroidView(null)}>
                  <Text style={s.memoryCloseText}>닫기</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </Modal>

      {/* 동화 아침 도착 (한방 A + 무디 편지) */}
      {taleOpen && (
        <TaleOverlay
          petName={home.pet_name}
          petSpecies={home.pet_species}
          nickname={home.nickname}
          onClose={() => {
            setTaleOpen(false);
            // 도착분을 열어봤으면 읽음 처리 — 벤치 반짝 끄기
            if (
              taleStatus &&
              (taleStatus.reason === "arrived" || taleStatus.reason === "arriving")
            ) {
              setTaleSeenDate(taleStatus.tale_date);
              SecureStore.setItemAsync("wemii_tale_seen", taleStatus.tale_date).catch(() => {});
            }
            api.taleToday().then(setTaleStatus).catch(() => {});
          }}
        />
      )}

      {/* 마음 웰빙 체크 (K-WHO-5) */}
      {wellbeingOpen && wellbeing && (
        <WellbeingOverlay
          petName={home.pet_name}
          status={wellbeing}
          onClose={() => {
            setWellbeingOpen(false);
            api.wellbeingStatus().then(setWellbeing).catch(() => {});
          }}
        />
      )}

      {/* 성장 축하 — 펫이 자랐다! */}
      <Modal statusBarTranslucent visible={growthOpen} transparent animationType="fade" onRequestClose={closeGrowth}>
        <View style={s.modalDim}>
          <View style={s.growthCard}>
            <Text style={s.growthEmoji}>{home.growth?.stage === 1 ? "🐣" : "🎉"}</Text>
            <Text style={s.growthTitle}>
              {home.growth?.stage === 1
                ? `${home.pet_name}가 태어났어요!`
                : `${home.pet_name}가 자랐어요!`}
            </Text>
            <Text style={s.growthStage}>{home.growth?.label} 단계</Text>
            {home.growth?.care_stats && (
              <Text style={s.growthStats}>
                네가 남긴 마음 날씨 {home.growth.care_stats.checkins}번과
                미션 {home.growth.care_stats.missions}개가 키웠어요.{"\n"}네가 너를 돌본 만큼 자랍니다.
              </Text>
            )}
            <Pressable style={s.growthBtn} onPress={closeGrowth}>
              <Text style={s.growthBtnText}>
                {home.growth?.stage === 1 ? "안녕, 반가워!" : "대견해!"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 함께 숨쉬기 (A2) */}
      {breathingOpen && (
        <BreathingOverlay
          petName={home.pet_name}
          petSpecies={home.pet_species}
          onClose={() => setBreathingOpen(false)}
        />
      )}

      {/* 설정 시트 — 집을 두드리면 열림 (홈 데이터로 즉시 렌더) */}
      {settingsOpen && (
        <PetSettingsScreen
          initial={{
            species: home.pet_species,
            costume: home.pet_costume,
            petName: home.pet_name,
            nickname: home.nickname ?? "",
            speechStyle: home.speech_style,
          }}
          onClose={() => {
            setSettingsOpen(false);
            refresh(); // 배치 초기화 등 설정 변경 반영
          }}
          onReplayTour={() => {
            setSettingsOpen(false);
            tourIndex = 0;
            SecureStore.setItemAsync("wemii_tour_index", "0").catch(() => {});
            setPetAlerts((q) => [
              ...q,
              ...TOUR_STEPS(home.pet_name).map((text) => ({ text })),
            ]);
          }}
          onLogout={onLogout}
          onPlus={() => {
            setSettingsOpen(false);
            setPlusSource("settings");
          }}
          onDone={(name) => {
            onPetName(name);
            setSettingsOpen(false);
            refresh();
          }}
        />
      )}

      {/* 미션 팝업 */}
      <Modal statusBarTranslucent visible={missionOpen} transparent animationType="fade" onRequestClose={() => setMissionOpen(false)}>
        <Pressable style={s.modalDim} onPress={() => setMissionOpen(false)}>
          <Pressable style={s.modalCard} onPress={() => {}}>
            <Text style={s.missionLabel}>오늘의 미션 🌱</Text>
            {mission ? (
              <>
                <Text style={[s.missionTitle, mission.status === "done" && s.missionDone]}>
                  {mission.title}
                </Text>
                {mission.status === "done" && mission.celebration ? (
                  <>
                    <Text style={s.missionWhy}>
                      {home.pet_name}: “{mission.celebration}”
                    </Text>
                    {mission.unlocked_costume && (
                      <Text style={s.unlockText}>
                        🎉 새 코스튬이 열렸어요! ⚙️ 설정에서 입혀보세요
                      </Text>
                    )}
                  </>
                ) : (
                  mission.why && <Text style={s.missionWhy}>{mission.why}</Text>
                )}
                <Pressable
                  style={[s.missionBtn, mission.status === "done" && s.missionBtnDone]}
                  onPress={completeMission}
                  disabled={missionBusy || mission.status === "done"}
                >
                  <Text style={s.missionBtnText}>
                    {mission.status === "done" ? "완료했어요 ✓" : "했어요!"}
                  </Text>
                </Pressable>
                {mission.status === "done" && mission.can_more && (
                  <Pressable style={s.moreBtn} onPress={nextMission} disabled={missionBusy}>
                    <Text style={s.moreBtnText}>🌱 하나 더 받기</Text>
                  </Pressable>
                )}
              </>
            ) : (
              <ActivityIndicator />
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* 안전 팝업 (L2/L3 체크인 후) */}
      <Modal
        statusBarTranslucent
        visible={!!speech?.safety && speechVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSpeechVisible(false)}
      >
        <View style={s.modalDim}>
          <View style={[s.modalCard, { gap: 10 }]}>
            {speech?.safety && <SafetyCard safety={speech.safety} />}
            <Pressable style={s.missionBtn} onPress={() => setSpeechVisible(false)}>
              <Text style={s.missionBtnText}>닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  // 하루 안부 모달
  dailyCard: {
    width: "82%",
    backgroundColor: "#FFFDF6",
    borderRadius: radius.card,
    padding: 24,
    alignItems: "center",
    gap: 10,
    ...shadow,
  },
  dailyTitle: { fontSize: 17, fontWeight: "800", color: colors.text, marginTop: 4 },
  dailyBody: { fontSize: 13.5, color: colors.subtext, textAlign: "center", lineHeight: 20 },
  dailyCta: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 28,
    paddingVertical: 12,
    marginTop: 8,
  },
  dailyCtaText: { fontSize: 14.5, fontWeight: "800", color: colors.primaryText },
  dailyLater: { fontSize: 12.5, color: colors.subtext, paddingVertical: 6 },
  greetingPill: {
    backgroundColor: "#ffffffcc",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 9,
    alignItems: "center",
    gap: 2,
    ...shadow,
  },
  greeting: { fontSize: 15, fontWeight: "700", color: colors.text },
  capsuleText: { fontSize: 12, color: colors.subtext },
  leftRail: { position: "absolute", left: 14, top: "30%", gap: 12 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#ffffffc9",
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  icon: { fontSize: 20 },
  badge: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#E8875C",
  },
  speechWrap: { position: "absolute", top: "11%", left: 24, right: 24, alignItems: "center", zIndex: 10 }, // 대화 UI는 오브젝트(3)보다 앞
  speechBubble: {
    backgroundColor: "#ffffffee",
    borderRadius: radius.bubble,
    borderBottomLeftRadius: 6,
    padding: 15,
    maxWidth: "100%",
    gap: 6,
    ...shadow,
  },
  speechText: { fontSize: 15, lineHeight: 22, color: colors.text },
  earnedChip: {
    backgroundColor: "#EAF3E6",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignSelf: "flex-start",
  },
  earnedText: { fontSize: 12, color: "#4E7C3A", fontWeight: "600" },
  speechHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  speechClose: { fontSize: 13.5, color: colors.subtext, fontWeight: "700", padding: 2 },
  speechCloseBtn: { position: "absolute", top: 10, right: 12, zIndex: 1 },
  followupQ: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
    fontWeight: "600",
    marginTop: 10,
    backgroundColor: colors.chip,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  followupRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 8 },
  followupInput: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 9,
    maxHeight: 90,
    fontSize: 15,
    color: colors.text,
  },
  followupSend: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  followupSendText: { color: colors.primaryText, fontSize: 16, fontWeight: "700" },
  threadScroll: { maxHeight: 190, marginTop: 4 },
  threadUser: {
    alignSelf: "flex-end",
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 8,
    maxWidth: "85%",
  },
  threadUserText: { color: colors.primaryText, fontSize: 13.5, lineHeight: 20 },
  followupReplyBox: {
    marginTop: 10,
    backgroundColor: "#F2E3C2",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  photoWarn: { fontSize: 11.5, color: colors.subtext, marginTop: 8 },
  // P2 폴라로이드 — 좋은 순간 걸기 제안·완료 표시
  pinOffer: { alignSelf: "flex-start", paddingVertical: 6, paddingHorizontal: 2 },
  pinOfferText: { fontSize: 12.5, fontWeight: "700", color: "#7A5A2A" },
  pinDone: { fontSize: 12, color: colors.subtext, paddingVertical: 6, paddingHorizontal: 2 },
  // 기억 카드 (폴라로이드 탭)
  memoryCard: {
    width: "86%",
    backgroundColor: "#FFFDF6",
    borderRadius: radius.card,
    padding: 20,
    gap: 10,
    ...shadow,
  },
  memoryDate: { fontSize: 15, fontWeight: "800", color: colors.text },
  memoryEmotion: { fontSize: 12.5, color: colors.subtext },
  memoryPhoto: { width: "100%", aspectRatio: 4 / 3, borderRadius: 10 },
  memorySnippet: { fontSize: 13.5, color: colors.text, lineHeight: 21 },
  memoryBtnRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  memoryUnpin: { fontSize: 12.5, color: colors.subtext },
  memoryClose: {
    backgroundColor: colors.chip,
    borderRadius: radius.chip,
    paddingHorizontal: 22,
    paddingVertical: 9,
  },
  memoryCloseText: { fontWeight: "700", color: colors.text },
  breathBtn: {
    marginTop: 10,
    backgroundColor: "#DCE9F5",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  breathBtnText: { fontSize: 13.5, fontWeight: "700", color: "#3A5A7A" },
  missionBridgeBtn: {
    marginTop: 10,
    backgroundColor: "#E4EFDC",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  missionBridgeText: { fontSize: 13.5, fontWeight: "700", color: "#4E7C3A" },
  acornCount: {
    position: "absolute",
    top: -3,
    right: -3,
    backgroundColor: "#C9822F",
    borderRadius: 9,
    minWidth: 17,
    height: 17,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  acornCountText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  needBubbleWrap: {
    position: "absolute",
    bottom: "44%",
    left: 34,
    right: 34,
    alignItems: "center",
    zIndex: 4,
  },
  needBubble: {
    backgroundColor: "#FFF7E2F0",
    borderRadius: 15,
    paddingHorizontal: 15,
    paddingVertical: 10,
    fontSize: 13.5,
    lineHeight: 20,
    color: "#5A4A32",
    fontWeight: "600",
    overflow: "hidden",
  },
  basketGuide: { fontSize: 11.5, color: colors.subtext, textAlign: "center", marginTop: -4 },
  treatToast: {
    position: "absolute",
    top: "34%",
    left: 40,
    right: 40,
    alignItems: "center",
    zIndex: 5,
  },
  treatToastText: {
    backgroundColor: "#ffffffee",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 9,
    fontSize: 13.5,
    color: colors.text,
    overflow: "hidden",
    fontWeight: "600",
  },
  forestCard: {
    width: "100%",
    backgroundColor: colors.bg,
    borderRadius: radius.card,
    padding: 20,
    gap: 8,
    ...shadow,
  },
  forestTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  forestSub: { fontSize: 12, color: colors.subtext, marginBottom: 4 },
  treatBtn: {
    backgroundColor: "#F7E7C8",
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: "center",
    marginBottom: 4,
  },
  treatBtnText: { fontSize: 15, fontWeight: "700", color: "#7A5A2A" },
  themeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  themeChip: {
    backgroundColor: colors.chip,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  themeChipOn: { backgroundColor: colors.primary },
  themeText: { fontSize: 13, fontWeight: "700", color: colors.text },
  themeTextOn: { color: colors.primaryText },
  decorHeader: { fontSize: 13.5, fontWeight: "700", color: colors.subtext, marginTop: 6 },
  plusEntry: {
    backgroundColor: "#FBF3DA",
    borderRadius: radius.chip,
    paddingVertical: 11,
    paddingHorizontal: 14,
    marginTop: 8,
  },
  plusEntryTitle: { fontSize: 13.5, fontWeight: "800", color: colors.text },
  plusEntrySub: { fontSize: 12, color: colors.subtext, marginTop: 2 },
  decorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  decorName: { fontSize: 15, color: colors.text },
  decorOwned: { fontSize: 12, color: colors.subtext },
  decorBuy: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  decorBuyText: { color: colors.primaryText, fontWeight: "700", fontSize: 13.5 },
  growthCard: {
    width: "100%",
    backgroundColor: colors.bg,
    borderRadius: radius.card,
    padding: 26,
    alignItems: "center",
    gap: 6,
    ...shadow,
  },
  growthEmoji: { fontSize: 44 },
  growthTitle: { fontSize: 20, fontWeight: "800", color: colors.text },
  growthStage: { fontSize: 13.5, fontWeight: "700", color: "#C9822F" },
  growthStats: {
    fontSize: 13.5,
    color: colors.subtext,
    textAlign: "center",
    lineHeight: 20,
    marginTop: 4,
  },
  growthBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 44,
    paddingVertical: 14,
    marginTop: 10,
  },
  growthBtnText: { color: colors.primaryText, fontWeight: "800", fontSize: 16 },
  shopMsg: {
    textAlign: "center",
    color: "#C9822F",
    fontSize: 13.5,
    fontWeight: "700",
    paddingTop: 4,
  },
  forestClose: {
    textAlign: "center",
    color: colors.subtext,
    fontSize: 13.5,
    paddingTop: 8,
    textDecorationLine: "underline",
  },
  petArea: {
    position: "absolute",
    bottom: "17%",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 4, // 펫·혼잣말은 세계 오브젝트(zIndex 3)보다 앞 — 주인공은 펫
  },
  nameTag: { alignItems: "center", marginTop: 6, gap: 1 },
  petName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#fff",
    textShadowColor: "#00000055",
    textShadowRadius: 4,
  },
  stateComment: {
    fontSize: 12,
    color: "#ffffffdd",
    textShadowColor: "#00000044",
    textShadowRadius: 3,
  },
  followupCard: {
    position: "absolute",
    top: "30%",
    left: 30,
    right: 30,
    backgroundColor: "#FFFDF6",
    borderRadius: 16,
    padding: 16,
    gap: 12,
    zIndex: 6,
    ...shadow,
  },
  followupText: { fontSize: 14.5, color: colors.text, lineHeight: 21, fontWeight: "600" },
  followupBtns: { flexDirection: "row", gap: 8 },
  followupBtn: {
    flex: 1,
    backgroundColor: "#EAF3E6",
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
  },
  followupBtnText: { fontSize: 13.5, fontWeight: "700", color: "#4E7C3A" },
  worryNote: { fontSize: 14, color: colors.subtext, lineHeight: 21, fontStyle: "italic" },
  gratitudeCard: {
    width: "88%",
    backgroundColor: "#FFFDF6",
    borderRadius: 18,
    padding: 20,
    gap: 12,
  },
  gratitudeQ: { fontSize: 15, fontWeight: "700", color: colors.text, lineHeight: 22 },
  gratitudeInput: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#EFE6D2",
    padding: 12,
    minHeight: 72,
    textAlignVertical: "top",
    fontSize: 14,
    color: colors.text,
  },
  gratitudeSave: {
    backgroundColor: "#5F9268",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  gratitudeSaveText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  gratitudeSkip: { alignItems: "center", paddingVertical: 6 },
  gratitudeSkipText: { color: colors.subtext, fontSize: 13.5 },
  retroCard: {
    position: "absolute",
    bottom: 190,
    left: 22,
    right: 22,
    backgroundColor: "#4A4238E6",
    borderRadius: radius.card,
    paddingVertical: 12,
    alignItems: "center",
    gap: 2,
    ...shadow,
  },
  retroText: { color: "#FBF7F0", fontSize: 15, fontWeight: "700" },
  retroSub: { color: "#FBF7F0AA", fontSize: 12 },
  cta: {
    position: "absolute",
    bottom: 34,
    left: 22,
    right: 22,
    backgroundColor: "#ffffffe3",
    borderRadius: 999,
    paddingVertical: 15,
    alignItems: "center",
    ...shadow,
  },
  ctaText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  modalDim: {
    flex: 1,
    backgroundColor: "#00000055",
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
  },
  modalCard: {
    width: "100%",
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: 20,
    gap: 8,
    ...shadow,
  },
  missionLabel: { fontSize: 13.5, color: colors.subtext, fontWeight: "600" },
  missionTitle: { fontSize: 16, fontWeight: "700", color: colors.text, lineHeight: 24 },
  missionDone: { textDecorationLine: "line-through", color: colors.subtext },
  missionWhy: { fontSize: 13.5, color: colors.subtext, lineHeight: 19 },
  unlockText: { fontSize: 13.5, color: "#B8860B", fontWeight: "700", marginTop: 4 },
  moreBtn: {
    backgroundColor: colors.chip,
    borderRadius: radius.pill,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: 8,
  },
  moreBtnText: { fontSize: 13.5, fontWeight: "700", color: colors.text },
  missionBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 8,
  },
  missionBtnDone: { backgroundColor: colors.chip },
  missionBtnText: { fontWeight: "700", color: colors.text },
  error: { color: colors.danger, padding: 20, textAlign: "center" },
});
