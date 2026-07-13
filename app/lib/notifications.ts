/**
 * 로컬 알림 — 체크인 리마인더 + 마음 응원 (서버 푸시 없음: 감정 데이터·습관이 기기 밖으로 안 나감).
 *
 * - 체크인 리마인더: 매일 1회, "펫이 기다리는 톤" (감정체크인_설계.md §11)
 * - 마음 응원: 옵트인(기본 꺼짐), 기본 1회/일·최대 2회, 고정문구 풀(LLM 미경유).
 *   케어 검수(2026-07-13): 죄책감·치어리딩·기상 전제·미래 단정·응답 요구·그리움 과잉·
 *   성취 비교 금지. 야간(22~08시) 예약 하드가드.
 * - 예약은 identifier 기반 개별 관리 — cancelAll 금지 (서로를 지우는 사고 방지).
 */
import * as Notifications from "expo-notifications";
import { LogBox, Platform } from "react-native";

// Expo Go(Android)는 expo-notifications를 import만 해도 "원격 푸시 제거됨" 경고를
// 콘솔 에러로 띄운다. 우리는 원격 푸시를 쓰지 않고 로컬 알림만 쓰므로 해당 없음.
// (정식 dev build/APK로 전환하면 이 경고 자체가 사라짐 — 그때 이 줄 제거)
LogBox.ignoreLogs(["expo-notifications: Android Push notifications"]);

// 앱이 켜져 있을 때도 배너로 보여주기
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const CHECKIN_ID = "checkin-reminder";
const CHEER_PREFIX = "cheer-";

// 펫이 기다리는 톤의 문구 로테이션 (죄책감 주는 표현 금지)
const BODIES = [
  "오늘 얘기 안 해줬네… 궁금해서 기다리고 있어 🐾",
  "오늘 하루 어땠어? 나 여기서 기다리고 있었어",
  "잠깐이면 돼! 오늘 마음 하나만 들려줘 🌙",
  "무소식이 희소식이면 좋겠지만~ 그래도 목소리 듣고 싶다",
];

// 마음 응원 풀 — 슬롯(낮/저녁) × 요일 로테이션. 응답·행동 요구 없음, 순수 존재확인.
export const CHEER_DEFAULT_HOURS = [12, 18]; // 슬롯 기본 시각 (등교·수업시간 회피)
export const CHEER_MIN_HOUR = 8;             // 야간 하드가드: 22~08시 예약 불가
export const CHEER_MAX_HOUR = 21;
const CHEER_BODIES: string[][] = [
  [
    "별일 없어도 돼. 그냥 네 생각이 나서 🌱",
    "나 여기 있어. 네 속도대로 가면 돼",
    "잠깐 숨 한 번 쉬어가도 괜찮아",
    "오늘 네가 어디에 있든, 난 네 편이야",
    "난 지금의 네가 좋아. 이유는 없어",
    "구름 지나가는 거 보고 있어. 너도 잠깐 하늘 봐도 좋겠다",
    "네가 있어서 이 숲이 좋아",
  ],
  [
    "오늘 하루의 무게는 네가 제일 잘 알지. 나는 그냥 곁에 있을게",
    "수고했다는 말, 오늘은 내가 먼저 할게",
    "지치는 날도 있는 거야. 그런 날의 너도 좋아",
    "네가 돌아올 자리, 따뜻하게 데워놓을게",
    "오늘은 여기까지만 해도 돼. 마음도 한 김 식히자",
    "오늘의 너를 그대로 안아줄게",
    "미리 말해둘게 — 오늘도 고마웠어",
  ],
];

async function ensureChannels() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("checkin-reminder", {
    name: "체크인 리마인더",
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 200],
  });
  await Notifications.setNotificationChannelAsync("cheer", {
    name: "마음 응원",
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 150],
  });
}

export async function requestPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** identifier 접두사로 개별 취소 — 다른 종류의 예약은 건드리지 않는다. */
async function cancelByPrefix(prefix: string): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter((n) => n.identifier.startsWith(prefix))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/** 매일 hour시 체크인 리마인더 예약 (기존 리마인더만 교체 — 응원 알림은 보존). */
export async function scheduleDaily(hour: number, petName: string): Promise<boolean> {
  if (!(await requestPermission())) return false;
  await ensureChannels();
  await cancelByPrefix(CHECKIN_ID);
  const body = BODIES[hour % BODIES.length];
  await Notifications.scheduleNotificationAsync({
    identifier: CHECKIN_ID,
    content: {
      title: `${petName}가 기다려요`,
      body,
      data: { hour }, // 설정 화면에서 현재 예약 시간을 읽기 위함
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute: 0,
      channelId: Platform.OS === "android" ? "checkin-reminder" : undefined,
    },
  });
  return true;
}

export async function cancelReminder(): Promise<void> {
  await cancelByPrefix(CHECKIN_ID);
}

/** 현재 예약된 체크인 리마인더 시간 (없으면 null). */
export async function getReminderHour(): Promise<number | null> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const found = scheduled.find((n) => n.identifier === CHECKIN_ID);
  return found ? Number(found.content.data?.hour) : null;
}

/**
 * 마음 응원 예약 — hours가 빈 배열이면 끔. 요일별 다른 문구(주간 트리거 ×7).
 * 시각은 8~21시로 클램프 (야간 하드가드). 분은 :17 — 정시 리마인더와 겹침 방지 +
 * "문득 생각나서" 느낌.
 */
export async function scheduleCheer(hours: number[], petName: string): Promise<boolean> {
  if (hours.length > 0 && !(await requestPermission())) return false;
  await ensureChannels();
  await cancelByPrefix(CHEER_PREFIX);
  for (const [slot, rawHour] of hours.slice(0, 2).entries()) {
    const hour = Math.min(Math.max(rawHour, CHEER_MIN_HOUR), CHEER_MAX_HOUR);
    for (let weekday = 1; weekday <= 7; weekday++) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${CHEER_PREFIX}${slot}-${weekday}`,
        content: {
          title: petName,
          body: CHEER_BODIES[slot % CHEER_BODIES.length][weekday - 1],
          data: { cheerSlot: slot, hour },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday, // 1=일요일 … 7=토요일
          hour,
          minute: 17,
          channelId: Platform.OS === "android" ? "cheer" : undefined,
        },
      });
    }
  }
  return true;
}

/** 현재 응원 예약 슬롯 시각들 (없으면 빈 배열). */
export async function getCheerHours(): Promise<number[]> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const bySlot = new Map<number, number>();
  for (const n of scheduled) {
    if (n.identifier.startsWith(CHEER_PREFIX) && n.content.data?.cheerSlot != null) {
      bySlot.set(Number(n.content.data.cheerSlot), Number(n.content.data.hour));
    }
  }
  return [...bySlot.entries()].sort((a, b) => a[0] - b[0]).map(([, h]) => h);
}

/** 5초 뒤 일회성 테스트 알림 — 로컬 알림 동작 확인용. */
export async function sendTestNotification(petName: string): Promise<boolean> {
  if (!(await requestPermission())) return false;
  await ensureChannels();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${petName}의 알림 테스트`,
      body: "이게 보이면 알림이 잘 작동하는 거야! 🎉",
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
      channelId: Platform.OS === "android" ? "checkin-reminder" : undefined,
    },
  });
  return true;
}
