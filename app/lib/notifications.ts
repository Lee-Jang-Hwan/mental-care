/**
 * 체크인 리마인더 — 매일 정해진 시간의 로컬 알림.
 * 설계(감정체크인_설계.md §11): 잔소리가 아니라 "펫이 기다리는 톤".
 * 로컬 알림만 사용 — 서버 푸시 없음 (감정 데이터·습관이 기기 밖으로 안 나감).
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

// 앱이 켜져 있을 때도 배너로 보여주기
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

// 펫이 기다리는 톤의 문구 로테이션 (죄책감 주는 표현 금지)
const BODIES = [
  "오늘 얘기 안 해줬네… 궁금해서 기다리고 있어 🐾",
  "오늘 하루 어땠어? 나 여기서 기다리고 있었어",
  "잠깐이면 돼! 오늘 마음 하나만 들려줘 🌙",
  "무소식이 희소식이면 좋겠지만~ 그래도 목소리 듣고 싶다",
];

async function ensureChannel() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("checkin-reminder", {
      name: "체크인 리마인더",
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200],
    });
  }
}

export async function requestPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** 매일 hour시 리마인더 예약 (기존 예약은 교체). */
export async function scheduleDaily(hour: number, petName: string): Promise<boolean> {
  if (!(await requestPermission())) return false;
  await ensureChannel();
  await Notifications.cancelAllScheduledNotificationsAsync();
  const body = BODIES[hour % BODIES.length];
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${petName}가 기다려요`,
      body,
      data: { hour },  // 설정 화면에서 현재 예약 시간을 읽기 위함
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
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** 현재 예약된 리마인더 시간 (없으면 null). */
export async function getReminderHour(): Promise<number | null> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const found = scheduled.find((n) => n.content.data?.hour != null);
  return found ? Number(found.content.data.hour) : null;
}
