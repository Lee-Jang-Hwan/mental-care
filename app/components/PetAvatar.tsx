/**
 * 살아있는 펫 아바타 — 감정 사분면에 따라 행동이 달라진다.
 *  bounce(통통) / sway(살랑) / tremble(파르르) / droop(축 처짐+느린 숨) / breathe(숨쉬기)
 * 강도(1~5)가 클수록 움직임이 커진다.
 *
 * wander=true면 공간 안을 천천히 돌아다니고, 가끔 혼잣말을 한다 —
 * 홈이 '펫이 사는 공간'이 되게 하는 핵심.
 */
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { haptic } from "../lib/haptics";
import { QUADRANT_BEHAVIOR } from "../lib/pets";
import PetSprite from "./PetSprite";

interface Props {
  species: string;
  quadrant: string;
  intensity?: number;
  size?: number;      // 펫 렌더 폭(px)
  costume?: string;   // 코스튬 (SVG 레이어)
  wander?: boolean;   // 공간 안 자유 산책
  pettable?: boolean; // 쓰다듬기 가능 (탭 → 하트+반응)
  stage?: number;     // 성장 단계 0(알)~4(빛나는) — 크기·모습이 변한다
  extraMurmurs?: string[]; // 데이터 기반 개인화 혼잣말 (기본 뱅크와 섞임)
  announcement?: string | null; // 펫의 특별한 한마디 (배움의 순간 등) — 강조 말풍선
  alertVisible?: boolean;       // ❗ 할 말이 있어요 — 누르기 전엔 소비되지 않는 알림
  onAlertPress?: () => void;
}

// 단계별 몸집 배율 (알은 별도 렌더)
const STAGE_SCALE = [1, 0.7, 0.85, 1, 1.06];

// 쓰다듬기 반응 — 사분면 무관 애정 표현 (가라앉은 날엔 잔잔하게)
const PAT_REACTIONS: Record<string, string[]> = {
  default: ["헤헤, 간지러워~", "부비부비", "기분 좋다!", "히히 또 만져줘", "고마워, 힘난다!"],
  negative_low: ["...고마워", "네 손, 따뜻하다", "조금 힘이 나는 것 같아", "곁에 있어줘서 좋아"],
};

// 사분면별 산책 성격: 이동 범위(px)·속도·혼잣말
const WANDER_PROFILE: Record<
  string,
  { rangeX: number; rangeY: number; duration: [number, number]; rest: [number, number]; murmurs: string[] }
> = {
  positive_high: {
    rangeX: 85, rangeY: 26, duration: [1300, 2200], rest: [800, 2500],
    murmurs: ["오늘 최고야!", "노래 부르고 싶다~", "헤헤", "뛰어다니기 좋은 날!"],
  },
  positive_low: {
    rangeX: 55, rangeY: 16, duration: [3200, 5000], rest: [2500, 6000],
    murmurs: ["나른하다~", "여기 참 좋다", "쉬엄쉬엄 하자~", "음~ 평화롭다"],
  },
  negative_high: {
    rangeX: 35, rangeY: 12, duration: [900, 1500], rest: [1500, 3500],
    murmurs: ["후우, 같이 숨 쉬자", "옆에 있을게", "괜찮아, 천천히"],
  },
  negative_low: {
    rangeX: 14, rangeY: 6, duration: [4500, 6500], rest: [5000, 9000],
    murmurs: ["…곁에 있어", "포근하게 있자", "천천히 해도 돼", "오늘은 쉬어가자"],
  },
  neutral: {
    rangeX: 60, rangeY: 18, duration: [2500, 4000], rest: [2000, 5000],
    murmurs: ["음~", "뭐하지", "하암…", "심심한데 재밌다"],
  },
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);

export default function PetAvatar({
  species,
  quadrant,
  intensity = 3,
  size = 96,
  costume = "none",
  wander = false,
  pettable = false,
  stage = 3,
  extraMurmurs = [],
  announcement = null,
  alertVisible = false,
  onAlertPress,
}: Props) {
  const behavior = QUADRANT_BEHAVIOR[quadrant] ?? QUADRANT_BEHAVIOR.neutral;
  const translateY = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const wanderPos = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const facing = useRef(new Animated.Value(1)).current; // 이동 방향으로 몸 뒤집기
  const [murmur, setMurmur] = useState<string | null>(null);
  const popScale = useRef(new Animated.Value(1)).current;   // 쓰다듬기 폴짝
  const heart = useRef(new Animated.Value(0)).current;      // 하트 떠오름
  const [heartVisible, setHeartVisible] = useState(false);
  const murmurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alertBob = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!alertVisible) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(alertBob, { toValue: 1, duration: 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(alertBob, { toValue: 0, duration: 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [alertVisible, alertBob]);

  const onPat = () => {
    if (!pettable) return;
    haptic.light();
    // 하트 + 폴짝
    setHeartVisible(true);
    heart.setValue(0);
    Animated.timing(heart, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true })
      .start(() => setHeartVisible(false));
    Animated.sequence([
      Animated.timing(popScale, { toValue: 1.12, duration: 110, useNativeDriver: true }),
      Animated.timing(popScale, { toValue: 1, duration: 160, easing: Easing.bounce, useNativeDriver: true }),
    ]).start();
    // 반응 한마디
    const bank = PAT_REACTIONS[quadrant] ?? PAT_REACTIONS.default;
    setMurmur(bank[Math.floor(Math.random() * bank.length)]);
    if (murmurTimer.current) clearTimeout(murmurTimer.current);
    murmurTimer.current = setTimeout(() => setMurmur(null), 2600);
  };

  // ── 상태별 제자리 행동 (기존) ──────────────────────────
  useEffect(() => {
    const k = 0.6 + intensity * 0.2; // 강도 → 움직임 크기 배율
    translateY.setValue(0);
    translateX.setValue(0);
    rotate.setValue(0);
    scale.setValue(1);

    let anim: Animated.CompositeAnimation;
    switch (behavior.motion) {
      case "bounce":
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(translateY, {
              toValue: -10 * k, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true,
            }),
            Animated.timing(translateY, {
              toValue: 0, duration: 280, easing: Easing.bounce, useNativeDriver: true,
            }),
            Animated.delay(350),
          ]),
        );
        break;
      case "sway":
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(rotate, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(rotate, { toValue: -1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        break;
      case "tremble":
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(translateX, { toValue: 2.5 * k, duration: 60, useNativeDriver: true }),
            Animated.timing(translateX, { toValue: -2.5 * k, duration: 60, useNativeDriver: true }),
            Animated.timing(translateX, { toValue: 0, duration: 60, useNativeDriver: true }),
            Animated.delay(500),
          ]),
        );
        break;
      case "droop":
        translateY.setValue(6); // 살짝 가라앉은 자세
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(scale, { toValue: 0.97, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(scale, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        break;
      default: // breathe
        anim = Animated.loop(
          Animated.sequence([
            Animated.timing(scale, { toValue: 1.03, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(scale, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
    }
    anim.start();
    return () => anim.stop();
  }, [behavior.motion, intensity, rotate, scale, translateX, translateY]);

  // ── 자유 산책 (wander) ─────────────────────────────────
  useEffect(() => {
    if (!wander) return;
    const profile = WANDER_PROFILE[quadrant] ?? WANDER_PROFILE.neutral;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;

    const step = () => {
      if (!alive) return;
      const targetX = rand(-profile.rangeX, profile.rangeX);
      const targetY = rand(-profile.rangeY, profile.rangeY);
      // 이동 방향으로 몸 방향 전환
      // @ts-expect-error 내부 값 읽기 (표시용, 정확도 불필요)
      const currentX: number = wanderPos.x.__getValue?.() ?? 0;
      Animated.timing(facing, {
        toValue: targetX >= currentX ? 1 : -1,
        duration: 200,
        useNativeDriver: true,
      }).start();
      Animated.timing(wanderPos, {
        toValue: { x: targetX, y: targetY },
        duration: rand(...profile.duration),
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && alive) timer = setTimeout(step, rand(...profile.rest));
      });
    };
    timer = setTimeout(step, rand(500, 1500));
    return () => {
      alive = false;
      clearTimeout(timer);
      wanderPos.stopAnimation();
    };
  }, [wander, quadrant, wanderPos, facing]);

  // ── 혼잣말 (wander 시 가끔) ────────────────────────────
  useEffect(() => {
    if (!wander) return;
    const profile = WANDER_PROFILE[quadrant] ?? WANDER_PROFILE.neutral;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;

    const speak = () => {
      if (!alive) return;
      // 개인화 혼잣말이 있으면 절반 확률로 그쪽을 — "얘가 날 지켜보고 있구나"
      const bank =
        extraMurmurs.length > 0 && Math.random() < 0.5 ? extraMurmurs : profile.murmurs;
      setMurmur(bank[Math.floor(Math.random() * bank.length)]);
      setTimeout(() => alive && setMurmur(null), 3200);
      timer = setTimeout(speak, rand(9000, 18000));
    };
    timer = setTimeout(speak, rand(4000, 8000));
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [wander, quadrant, extraMurmurs]);

  const spin = rotate.interpolate({
    inputRange: [-1, 1],
    outputRange: ["-5deg", "5deg"],
  });

  // ── 알 단계 (stage 0) — 부화 전. 만지면 씰룩이며 반응한다 ──
  if (stage === 0) {
    return (
      <EggView
        size={size}
        alertVisible={alertVisible}
        onAlertPress={onAlertPress}
        announcement={announcement}
      />
    );
  }

  const effSize = size * (STAGE_SCALE[stage] ?? 1);

  return (
    <Animated.View
      style={
        wander && {
          transform: [{ translateX: wanderPos.x }, { translateY: wanderPos.y }],
        }
      }
    >
      {alertVisible && !announcement && (
        <Pressable onPress={onAlertPress} hitSlop={14} style={s.alertWrap}>
          <Animated.View
            style={{
              alignItems: "center",
              justifyContent: "center",
              transform: [{ translateY: alertBob.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }],
            }}
          >
            <Animated.View
              style={[
                s.alertHalo,
                {
                  opacity: alertBob.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.65] }),
                  transform: [{ scale: alertBob.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }],
                },
              ]}
            />
            <View style={s.alertBadge}>
              <Text style={s.alertMark}>!</Text>
            </View>
          </Animated.View>
        </Pressable>
      )}
      {announcement ? (
        <View style={s.announceBubble}>
          <Text style={s.announceText}>💡 {announcement}</Text>
        </View>
      ) : murmur ? (
        <View style={s.murmurBubble}>
          <Text style={s.murmurText}>{murmur}</Text>
        </View>
      ) : null}
      {heartVisible && (
        <Animated.Text
          style={[
            s.heart,
            {
              opacity: heart.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
              transform: [
                { translateY: heart.interpolate({ inputRange: [0, 1], outputRange: [0, -34] }) },
                { scale: heart.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.6, 1.15, 1] }) },
              ],
            },
          ]}
        >
          💛
        </Animated.Text>
      )}
      <Pressable onPress={onPat} disabled={!pettable} hitSlop={8}>
        <Animated.View style={{ transform: [{ scale: popScale }] }}>
          <View style={s.wrap}>
            {stage >= 4 && (
              <View
                style={[
                  s.aura,
                  { width: effSize * 1.25, height: effSize * 1.25, borderRadius: effSize },
                ]}
              />
            )}
            <Animated.View
              style={{
                transform: [
                  { translateY },
                  { translateX },
                  { rotate: spin },
                  { scale },
                  { scaleX: facing },
                ],
              }}
            >
              <PetSprite species={species} quadrant={quadrant} costume={costume} size={effSize} />
            </Animated.View>
            {/* 상태 배지 — 이모지+라벨 (이모지 홀로는 뜻이 안 읽힘) */}
            <View style={s.stateBadge}>
              <Text style={s.stateBadgeEmoji}>{behavior.accessory}</Text>
              <Text style={s.stateBadgeLabel}>{behavior.label}</Text>
            </View>
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

// 알 — 만지면 씰룩 + 안에서 반응. 첫 힌트는 잠깐 보여주고 사라진다.
const EGG_MSGS = [
  "톡… 톡…",
  "안에서 꼬물거리는 소리가 나요",
  "…따뜻해",
  "마음을 한 번 기록하면 깨어날 거예요",
];

function EggView({
  size,
  alertVisible = false,
  onAlertPress,
  announcement = null,
}: {
  size: number;
  alertVisible?: boolean;
  onAlertPress?: () => void;
  announcement?: string | null;
}) {
  const tilt = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const [msg, setMsg] = useState<string | null>("(마음을 돌보면 태어나요)");
  const msgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    msgTimer.current = setTimeout(() => setMsg(null), 4500);
    return () => {
      if (msgTimer.current) clearTimeout(msgTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!alertVisible) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [alertVisible, bob]);

  const tap = () => {
    Animated.sequence([
      Animated.timing(tilt, { toValue: 1, duration: 70, useNativeDriver: true }),
      Animated.timing(tilt, { toValue: -1, duration: 90, useNativeDriver: true }),
      Animated.timing(tilt, { toValue: 0.6, duration: 80, useNativeDriver: true }),
      Animated.timing(tilt, { toValue: 0, duration: 90, useNativeDriver: true }),
    ]).start();
    setMsg(EGG_MSGS[Math.floor(Math.random() * EGG_MSGS.length)]);
    if (msgTimer.current) clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMsg(null), 2600);
  };

  const rot = tilt.interpolate({ inputRange: [-1, 1], outputRange: ["-12deg", "12deg"] });
  return (
    <View style={s.wrap}>
      {alertVisible && !announcement && (
        <Pressable onPress={onAlertPress} hitSlop={14} style={s.alertWrap}>
          <Animated.View
            style={{
              alignItems: "center",
              justifyContent: "center",
              transform: [{ translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }],
            }}
          >
            <Animated.View
              style={[
                s.alertHalo,
                {
                  opacity: bob.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.65] }),
                  transform: [{ scale: bob.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }],
                },
              ]}
            />
            <View style={s.alertBadge}>
              <Text style={s.alertMark}>!</Text>
            </View>
          </Animated.View>
        </Pressable>
      )}
      {announcement ? (
        <View style={s.announceBubble}>
          <Text style={s.announceText}>💡 {announcement}</Text>
        </View>
      ) : msg ? (
        <View style={s.murmurBubble}>
          <Text style={s.murmurText}>{msg}</Text>
        </View>
      ) : null}
      <Pressable onPress={tap} hitSlop={14}>
        <Animated.Text style={{ fontSize: size * 0.62, transform: [{ rotate: rot }] }}>
          🥚
        </Animated.Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center" },
  stateBadge: {
    position: "absolute",
    top: -10,
    right: -26,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#FFFFFFE6",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    shadowColor: "#8a7a5c",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  stateBadgeEmoji: { fontSize: 12 },
  stateBadgeLabel: { fontSize: 11, fontWeight: "700", color: "#6B5E4A" },
  murmurBubble: {
    position: "absolute",
    top: -26,
    alignSelf: "center",
    backgroundColor: "#ffffffee",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minWidth: 130,      // 좁은 펫 폭에 갇혀 한 글자씩 꺾이는 것 방지
    maxWidth: 210,
    zIndex: 2,
    shadowColor: "#8a7a5c",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  murmurText: { fontSize: 12, color: "#6b6259" },
  announceBubble: {
    position: "absolute",
    top: -38,
    alignSelf: "center",
    backgroundColor: "#FFF3C9",
    borderWidth: 1.5,
    borderColor: "#F0B429",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    zIndex: 3,
    minWidth: 150,
    shadowColor: "#C9822F",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  announceText: { fontSize: 12.5, color: "#5A4A32", fontWeight: "700", lineHeight: 18 },
  alertWrap: { position: "absolute", top: -34, alignSelf: "center", zIndex: 3 },
  alertHalo: {
    position: "absolute",
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#FFD98A",
  },
  alertBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#F5C93E",
    borderWidth: 2,
    borderColor: "#E0A860",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#C9822F",
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  alertMark: { fontSize: 16, fontWeight: "900", color: "#7A5A2A" },
  aura: {
    position: "absolute",
    top: "-8%",
    alignSelf: "center",
    backgroundColor: "#FFE9A8",
    opacity: 0.35,
  },
  heart: {
    position: "absolute",
    top: -14,
    alignSelf: "center",
    fontSize: 20,
    zIndex: 3,
  },
});
