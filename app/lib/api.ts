/**
 * 위미(Wemii) API 클라이언트.
 *
 * BASE_URL: 개발 중엔 백엔드가 도는 Mac의 LAN IP.
 *  - Mac에서 확인: `ipconfig getifaddr en0`
 *  - iOS 시뮬레이터는 localhost도 가능하지만, 실기기(Expo Go)는 LAN IP 필수.
 *  - 백엔드는 0.0.0.0:8000 바인딩으로 실행할 것.
 */
// 고정 도메인 (Cloudflare named tunnel → 이 Mac:8000) — 재시작해도 불변
// 필요 시 EXPO_PUBLIC_API_URL 환경변수로 오버라이드 가능
export const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://api.wemii.kr";

import { fetch as streamingFetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "wemii_access_token";

let accessToken: string | null = null;

/** 토큰 설정 + 기기 보안 저장소에 영속화 (앱 재시작 시 자동 로그인). */
export function setToken(token: string | null) {
  accessToken = token;
  if (token) {
    SecureStore.setItemAsync(TOKEN_KEY, token).catch(() => {});
  } else {
    SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
  }
}

export function getToken(): string | null {
  return accessToken;
}

/** 인증 사진용 <Image source> — 서버가 본인 확인 후 복호화해 내려준다. */
export function photoSource(photoId: string) {
  return {
    uri: `${BASE_URL}/checkin/photo/${photoId}`,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  };
}

/** 앱 시작 시 저장된 토큰 복원. 성공하면 true. */
export async function restoreToken(): Promise<boolean> {
  try {
    const stored = await SecureStore.getItemAsync(TOKEN_KEY);
    if (stored) {
      accessToken = stored;
      return true;
    }
  } catch {}
  return false;
}

/** API 에러 — status로 인증(401)과 네트워크(0)를 구분해 UX 분기. */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  timeoutMs = 15000, // LLM 경유 요청은 호출부에서 90초로 늘림
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail =
        typeof data?.detail === "string" ? data.detail : `요청 실패 (${res.status})`;
      throw new ApiError(detail, res.status);
    }
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e instanceof Error && e.name === "AbortError") {
      throw new ApiError("응답이 너무 늦어지고 있어요. 잠시 후 다시 시도해주세요.", 0);
    }
    throw new ApiError("서버에 연결할 수 없어요. 네트워크를 확인해주세요.", 0);
  } finally {
    clearTimeout(timer);
  }
}

// ── 타입 ──────────────────────────────────────────────
export interface HealthResponse {
  status: string;
  service: string;
  llm: "ready" | "model_missing" | "unreachable";
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface Profile {
  id: number;
  username: string;
  nickname: string | null;
  pet_name: string | null;
  pet_species: string;
  pet_costume: string;
  speech_style: "반말" | "존댓말";
  gender: "male" | "female" | "none";
  created_at: string;
  consent_required: boolean; // 소셜 가입 등 미동의 계정 → 동의 게이트 표시
}

export interface CheckinHistoryItem {
  id: number;
  created_at: string;
  emotion: string;
  quadrant: string;
  valence: number;
  arousal: number;
  intensity: number;
  context_tag: string | null;
  free_text: string | null;
  pet_reply: string | null;
  photo_id: string | null; // P2 — 첨부 사진 (암호화 파일 참조)
  can_pin: boolean; // 숲에 걸기 가능 여부 (위기 기록은 서버가 false — 라벨 미노출)
}

// ── 엔드포인트 ─────────────────────────────────────────
// ── 체크인 ─────────────────────────────────────────────
export interface PetState {
  expression: string;
  color: string;
  energy: string;
  emoji: string;
  quadrant: string;
  intensity: number;
}

export interface Hotline {
  name: string;
  number: string;
  note: string;
}

export interface SafetyPayload {
  type: "crisis_l2" | "crisis_l3" | "followup_hard";
  show_safety_screen: boolean;
  message?: string;
  hotlines: Hotline[];
  primary_hotline?: Hotline;
}

export interface Growth {
  points: number;
  stage: number; // 0 알 ~ 4 빛나는
  label: string;
  next_at: number | null;
  grew: boolean;
  care_stats: { checkins: number; missions: number } | null;
}

export interface WellbeingStatus {
  available: boolean;
  questions: string[];
  choices: string[];
}

export interface Tale {
  title: string;
  scenes: string[];
}

// 동화 '아침 도착' — 어제의 기록이 밤사이 동화가 되어 오늘 아침 벤치에 도착한다
export interface TaleStatus {
  tale: Tale | null;      // 오늘 아침 도착분 (어제 재료)
  tale_date: string;      // 재료가 된 날 (어제) — 읽음 추적 키
  reason: "arrived" | "arriving" | "rest" | "no_material" | "weekly_limit";
  brewing: boolean;       // 오늘 기록 있음 → 내일 아침 도착 예고
}

// 숲 장식 = 기억 오브젝트 (해자 A)
export interface DecorItem {
  id: number;
  type: string;
  source: "bought" | "earned";
  emotion: string | null;
  note: string | null;
  x: number | null; // 사용자가 옮긴 위치 (바닥 기준점 %) — null이면 기본 슬롯
  y: number | null;
  created_at: string;
}

// 숲 폴라로이드 (P2 #2) — 사용자가 직접 골라 건 기억
export interface Polaroid {
  id: number;
  kind: "checkin" | "good_moment";
  date: string;
  emotion: string | null;
  photo_id: string | null;
  snippet: string | null;
  x: number | null; // 사용자가 옮긴 위치 (화면 %) — null이면 기본 걸이
  y: number | null;
}

export interface ForestStatus {
  acorns: number;
  earned_today: number;
  daily_cap: number;
  items: DecorItem[];
  catalog: Record<string, { cost: number; max: number }>;
  treat_cost: number;
  treat_basket: number;
  treat_basket_max: number;
  polaroids: Polaroid[];
  polaroid_slots: number;
}

export interface CheckinResponse {
  checkin_id: number;
  route: "normal" | "correction" | "crisis_l2" | "crisis_l3";
  pet_reply: string;
  pet_state: PetState;
  safety: SafetyPayload | null;
  followup_question: string | null; // A1 — 감정별 후속 질문
  suggest_breathing: boolean;       // A2 — 함께 숨쉬기 제안
  suggest_mission: boolean;
  suggest_worry: boolean; // ② 걱정 주머니 제안 (플래그 뒤)
  user_text?: string; // 클라이언트가 붙임 — 걱정 보관용 원문 (서버 응답엔 없음)         // BA 브리지 — 가라앉은 날, 초소형 미션 초대
  earned_decor: { type: string; note: string | null } | null; // 해자 A
  photo_warning?: string; // 클라이언트 전용 — 사진 업로드 실패를 무언 유실시키지 않기 위한 안내
}

// ── 채팅 · 홈 ──────────────────────────────────────────
export interface ChatResponse {
  reply: string;
  route: "normal" | "correction" | "crisis_l2" | "crisis_l3";
  safety: SafetyPayload | null;
}

export interface ChatMessage {
  id: number;
  role: "user" | "pet";
  content: string;
  created_at: string;
}

export interface PetHome {
  pet_name: string;
  pet_species: string;
  pet_costume: string;
  speech_style: "반말" | "존댓말";
  nickname: string | null;
  emotion: string | null;
  pet_state: PetState;
  last_checkin_at: string | null;
  checked_in_today: boolean;
  checkin_count: number;
  growth: Growth;
  new_learning: { id: number; item: string } | null;
  need: { kind: string; text: string } | null;
  murmurs: string[];
  treat_basket: number;
  // 저녁 감사 초대 — 자격 충족 시 초대 문구 (같은 날 재발동 없음, 서버가 소진 관리)
  gratitude_invite: string | null;
  // ①② 플래그 뒤 (전문가 검수 후 활성화) — 꺼져 있으면 항상 null
  crisis_followup: string | null;
  worry: { held: boolean; invite: string | null } | null;
  forest_arc: "recovering" | null; // 해자 A — 회복 궤적
  is_birthday: boolean; // P1 생일 스페셜
  birthday_gift: { type: string; note: string | null } | null; // 케이크 새 지급 시
  anniversary: { days: number; message: string; gift_acorns: number } | null; // P2 함께한 날
  layout: Record<string, { x: number; y: number }>; // 홈 꾸미기 — 옮긴 오브젝트 위치
  forest_theme: string; // 숲 테마 — default/sakura/beach/snow (플러스)
}

export interface Mission {
  id: number;
  title: string;
  why: string | null;
  quadrant: string;
  status: "pending" | "done";
  celebration: string | null;
  done_total?: number | null;
  unlocked_costume?: string | null; // 이번 완료로 새로 열린 코스튬
  can_more?: boolean;               // 오늘 미션 더 받기 가능
}

export interface CostumeStatus {
  done_total: number;
  costumes: { key: string; required: number | null; unlocked: boolean; plus?: boolean }[];
}

export interface RetroStatus {
  available: boolean;
  done_this_week: boolean;
  question: string;
  week: {
    checkin_days: number;
    top_emotions: { emotion: string; count: number }[];
    missions_done: number;
  };
}

export interface RetroResult {
  reply: string;
  route: string;
  safety: SafetyPayload | null;
  question: string;
}

// 월간 마음 리포트 (플러스) — 중립 데이터 + 서버 고정 펫 코멘트
export interface MonthlyReport {
  month: string;
  days_together: number;
  counts: { checkins: number; chats: number; missions: number; tales: number };
  emotions: { emotion: string; count: number }[];
  good_moments: { text: string; emotion: string | null; date: string }[];
  recovery_count: number; // 위기 달엔 서버가 0으로 억제
  wellbeing: { score: number; date: string }[];
  pet_comment: string;
}

export interface RetroHistoryItem {
  week_key: string;
  question: string;
  answer: string | null;
  pet_reply: string | null;
  created_at: string;
}

export const api = {
  health: () => request<HealthResponse>("GET", "/health"),

  retroHistory: () => request<RetroHistoryItem[]>("GET", "/retro/history"),
  retroStatus: () => request<RetroStatus>("GET", "/retro/status"),
  retroSubmit: (answer: string) =>
    request<RetroResult>("POST", "/retro", { answer }, 90000),

  missionToday: () => request<Mission>("GET", "/mission/today"),
  costumeStatus: () => request<CostumeStatus>("GET", "/mission/costumes"),
  missionNext: () => request<Mission>("POST", "/mission/next"),
  missionComplete: () => request<Mission>("POST", "/mission/complete"),

  // LLM 경유 — 로컬 모델 생성 시간 고려해 타임아웃 90초
  checkin: (body: {
    emotion: string;
    intensity: number;
    context_tag?: string;
    free_text?: string;
  }) => request<CheckinResponse>("POST", "/checkin", body, 90000),

  chat: (text: string) => request<ChatResponse>("POST", "/chat", { text }, 90000),

  /** SSE 스트리밍 채팅 — 문장이 완성될 때마다 onDelta 호출, 완료 시 전체 응답 반환.
   *  실패하면 throw — 호출부에서 api.chat으로 폴백한다 (점진적 향상). */
  chatStream: async (
    text: string,
    onDelta: (sentence: string) => void,
  ): Promise<ChatResponse> => {
    if (typeof TextDecoder === "undefined") {
      throw new ApiError("스트리밍 미지원 런타임", 0); // → 폴백
    }
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await streamingFetch(`${BASE_URL}/chat/stream`, {
      method: "POST",
      headers,
      body: JSON.stringify({ text }),
    });
    if (!res.ok || !res.body) throw new ApiError(`요청 실패 (${res.status})`, res.status);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let done: ChatResponse | null = null;
    for (;;) {
      const { value, done: eof } = await reader.read();
      if (eof) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const line = frame.split("\n").find((l) => l.startsWith("data: "));
        if (!line) continue;
        const evt = JSON.parse(line.slice(6));
        if (evt.delta) onDelta(evt.delta as string);
        if (evt.done) done = { reply: evt.reply, route: evt.route, safety: evt.safety };
      }
    }
    if (!done) throw new ApiError("응답이 끊겼어요", 0);
    return done;
  },
  forestStatus: () => request<ForestStatus>("GET", "/forest"),

  // ── P2 기억·기록 ─────────────────────────────────────
  /** 체크인에 사진 붙이기 — EXIF는 서버에서 제거·암호화 저장 */
  uploadCheckinPhoto: async (checkinId: number, uri: string): Promise<{ photo_id: string }> => {
    const form = new FormData();
    // RN의 FormData 파일 파트 — {uri, name, type} 객체 형태
    form.append("file", { uri, name: "moment.jpg", type: "image/jpeg" } as unknown as Blob);
    const headers: Record<string, string> = {};
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const res = await fetch(`${BASE_URL}/checkin/${checkinId}/photo`, {
      method: "POST",
      headers,
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail =
        typeof data?.detail === "string" ? data.detail : `업로드 실패 (${res.status})`;
      throw new ApiError(detail, res.status);
    }
    return data as { photo_id: string };
  },
  pinPolaroid: (source: { checkin_id?: number; good_moment_id?: number }) =>
    request<{ polaroids: Polaroid[] }>("POST", "/forest/polaroid", source),
  unpinPolaroid: (id: number) =>
    request<{ polaroids: Polaroid[] }>("DELETE", `/forest/polaroid/${id}`),
  movePolaroid: (id: number, x: number, y: number) =>
    request<{ polaroids: Polaroid[] }>("PATCH", `/forest/polaroid/${id}`, { x, y }),
  moveDecor: (id: number, x: number, y: number) =>
    request<{ items: DecorItem[] }>("PATCH", `/forest/decor/${id}`, { x, y }),
  setHomeLayout: (key: string, x: number, y: number) =>
    request<{ layout: Record<string, { x: number; y: number }> }>("POST", "/pet/layout", { key, x, y }),
  resetHomeLayout: () =>
    request<{ layout: Record<string, { x: number; y: number }> }>("DELETE", "/pet/layout"),
  setForestTheme: (theme: string) =>
    request<{ forest_theme: string }>("POST", "/pet/theme", { theme }),
  monthlyReport: (month: string) =>
    request<MonthlyReport>("GET", `/report/monthly?month=${month}`),

  stageSeen: () => request<{ ok: boolean }>("POST", "/pet/stage-seen"),
  taleToday: () => request<TaleStatus>("GET", "/tale/today"),
  taleGenerate: () => request<TaleStatus>("POST", "/tale/generate", undefined, 90000),
  taleHistory: () =>
    request<{ date: string; title: string; scenes: string[] }[]>("GET", "/tale/history"),
  learningSeen: (id: number) =>
    request<{ ok: boolean }>("POST", `/pet/learning-seen/${id}`),
  wellbeingStatus: () => request<WellbeingStatus>("GET", "/wellbeing/status"),
  wellbeingHistory: () =>
    request<{ score: number; created_at: string }[]>("GET", "/wellbeing/history"),
  insights: () => request<{ icon: string; text: string }[]>("GET", "/insights"),

  // 위미 플러스 사전등록 (수익화 1단계 — 지불의향 측정)
  plusStatus: () =>
    request<{
      joined: boolean;
      benefits: { icon: string; text: string }[];
      price_options: number[];
    }>("GET", "/plus/status"),
  plusJoin: (source: string, price_pick?: number) =>
    request<{ joined: boolean }>("POST", "/plus/waitlist", { source, price_pick }),
  wellbeingSubmit: (answers: number[]) =>
    request<{ score: number; delta: number | null; pet_comment: string }>(
      "POST",
      "/wellbeing",
      { answers },
    ),
  followupRespond: (response: "ok" | "hard") =>
    request<{ reply: string; safety: SafetyPayload | null }>("POST", "/followup/respond", { response }),
  worryHold: (text: string) => request<{ reply: string }>("POST", "/worry", { text }),
  worryGet: () => request<{ text: string; invite: string }>("GET", "/worry"),
  worryResolve: (response: "lighter" | "still") =>
    request<{ reply: string; offer_chat: boolean }>("POST", "/worry/resolve", { response }),
  gratitudeSave: (text: string) =>
    request<{ reply: string }>("POST", "/gratitude", { text }),
  gratitudeSkip: () => request<{ reply: string }>("POST", "/gratitude/skip"),
  sendFeedback: (text: string) =>
    request<{ ok: boolean }>("POST", "/feedback", { text }),
  forestTreatBuy: () =>
    request<{ basket: number; acorns: number }>("POST", "/forest/treat/buy"),
  forestTreat: () =>
    request<{
      reaction: string;
      acorns: number;
      basket: number;
      first_today: boolean;
      gift: string | null;
    }>("POST", "/forest/treat"),
  forestDecorate: (type: string) =>
    request<{ items: DecorItem[]; acorns: number }>("POST", "/forest/decorate", { type }),
  checkinFollowup: (checkin_id: number, text: string) =>
    request<{
      reply: string;
      route: string;
      safety: SafetyPayload | null;
      good_moment_id: number | null; // P2 — 좋은 순간이 저장됐으면 숲에 걸기 제안 가능
    }>("POST", "/checkin/followup", { checkin_id, text }, 90000),
  chatHistory: () => request<ChatMessage[]>("GET", "/chat/history"),
  petHome: () => request<PetHome>("GET", "/pet"),
  checkinHistory: (limit = 30, days?: number) =>
    request<CheckinHistoryItem[]>(
      "GET",
      `/checkin/history?limit=${limit}${days != null ? `&days=${days}` : ""}`,
    ),

  // ⚠️ 이메일 가입은 P1부터 사용자 노출 없음 — 개발·테스트 전용으로만 유지
  signup: (body: {
    username: string;
    password: string;
    birth_date: string;
    agree_terms: boolean;
    agree_privacy: boolean;
    agree_sensitive: boolean;
    nickname?: string;
    pet_name?: string;
    pet_species?: string;
    speech_style?: "반말" | "존댓말";
  }) => request<TokenResponse>("POST", "/auth/signup", body),

  login: (body: { username: string; password: string }) =>
    request<TokenResponse>("POST", "/auth/login", body),

  me: () => request<Profile>("GET", "/auth/me"),

  // 법적 기초 — 소셜 가입 사후 동의(생년월일) + 인앱 회원 탈퇴
  consent: (body: {
    birth_date: string; // YYYY-MM-DD
    agree_terms: boolean;
    agree_privacy: boolean;
    agree_sensitive: boolean;
  }) => request<{ ok: boolean }>("POST", "/auth/consent", body),
  deleteAccount: () => request<{ deleted: boolean }>("DELETE", "/auth/me"),

  updateMe: (
    body: Partial<
      Pick<Profile, "nickname" | "pet_name" | "pet_species" | "pet_costume" | "speech_style" | "gender">
    >,
  ) => request<Profile>("PATCH", "/auth/me", body),
};
