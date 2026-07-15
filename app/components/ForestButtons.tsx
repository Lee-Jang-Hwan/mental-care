/**
 * 숲 속 오브젝트 버튼들 — UI가 아니라 세계의 일부 (집=설정 문법의 확장).
 *  AcornButton  : 오른쪽 나무에 매달린 도토리 → 숲 상점
 *  NoticeBoard  : 집 반대편 나무 게시판 → 마음 기록(캘린더)
 *  Campfire     : 잔디 가운데 모닥불 → 주간 회고 (켜짐=가능, 꺼짐=완료/대기)
 *
 * 2026-07-14부터 수채 일러스트 PNG (AI 시안 컷팅) — 애니메이션·뱃지·상태 문법은 유지.
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

const IMG = {
  acorns: require("../assets/forest/obj/acorns.png"),        // 240×228
  board: require("../assets/forest/obj/board.png"),          // 287×266
  campfire: require("../assets/forest/obj/campfire.png"),    // 279×289 (불붙음)
  campfireOff: require("../assets/forest/obj/campfire-off.png"), // 271×106 (장작만)
  bookshelf: require("../assets/forest/obj/bookshelf.png"),  // 243×299
  nest: require("../assets/forest/obj/nest.png"),            // 258×209 (병아리 포함)
  wateringcan: require("../assets/forest/obj/wateringcan.png"), // 420×240 (물방울 포함)
  basket: require("../assets/forest/obj/basket.png"),        // 946×1068 (간식 바구니, 수채)
};

// 세계 오브젝트 공통 문법 — "만질 수 있는 것은 숨 쉬고, 만지면 콩 반응한다"
export function useWorldTouch(breathe = false, phaseDelay = 0) {
  const idle = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!breathe) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(phaseDelay),
        Animated.timing(idle, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(idle, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [breathe, phaseDelay, idle]);

  const onPressIn = () =>
    Animated.spring(press, { toValue: 0.9, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  const onPressOut = () =>
    Animated.spring(press, { toValue: 1, useNativeDriver: true, friction: 3.5 }).start();

  const scale = Animated.multiply(
    press,
    idle.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }),
  );
  return { onPressIn, onPressOut, scale };
}

// 반짝 별 — 준비 상태 공통 장식 (이미지 위 오버레이)
function Sparkle({ size = 14, style }: { size?: number; style?: object }) {
  return (
    <View style={[{ position: "absolute" }, style]} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 14 14">
        <Path d="M7,1 l1.4,3.1 3.1,1.4 -3.1,1.4 -1.4,3.1 -1.4,-3.1 -3.1,-1.4 3.1,-1.4 Z" fill="#F5D76E" />
      </Svg>
    </View>
  );
}

// ── 나무에 매달린 도토리 ─────────────────────────────
export function AcornButton({ count, onPress }: { count: number; onPress: () => void }) {
  const t = useWorldTouch(false);
  const sway = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(sway, { toValue: -1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [sway]);
  const rot = sway.interpolate({ inputRange: [-1, 1], outputRange: ["-6deg", "6deg"] });

  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={12}>
      <Animated.View style={{ transform: [{ rotate: rot }, { scale: t.scale }], alignItems: "center" }}>
        <Image source={IMG.acorns} style={{ width: 56, height: 53 }} resizeMode="contain" />
        {count > 0 && (
          <View style={s.acornBadge}>
            <Text style={s.acornBadgeText}>{count}</Text>
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}

// ── 간식 바구니 — 담긴 개수 뱃지, 탭하면 먹이기 (홈이 연출을 진행) ──
export function TreatBasket({ count, onPress }: { count: number; onPress: () => void }) {
  const t = useWorldTouch(true, 700);
  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={10}>
      <Animated.View style={{ transform: [{ scale: t.scale }], alignItems: "center" }}>
        <Image source={IMG.basket} style={{ width: 54, height: 61 }} resizeMode="contain" />
        {count > 0 && (
          <View style={s.acornBadge}>
            <Text style={s.acornBadgeText}>{count}</Text>
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}

// ── 나무 게시판 (마음 기록) ───────────────────────────
export function NoticeBoard({ onPress }: { onPress: () => void }) {
  const t = useWorldTouch(true, 0);
  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={10} style={{ alignItems: "center" }}>
      <Animated.View style={{ transform: [{ scale: t.scale }] }}>
        <Image source={IMG.board} style={{ width: 86, height: 80 }} resizeMode="contain" />
      </Animated.View>
    </Pressable>
  );
}

// ── 모닥불 (주간 회고) ────────────────────────────────
export function Campfire({ lit, onPress }: { lit: boolean; onPress: () => void }) {
  const flicker = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!lit) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(flicker, { toValue: 1, duration: 380, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(flicker, { toValue: 0, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [lit, flicker]);

  const t = useWorldTouch(false);
  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={12} style={{ alignItems: "center" }}>
      <Animated.View style={{ transform: [{ scale: t.scale }], height: 62, justifyContent: "flex-end", alignItems: "center" }}>
        {lit ? (
          <Animated.View
            style={{
              opacity: flicker.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }),
              transform: [{ scale: flicker.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }],
            }}
          >
            <Image source={IMG.campfire} style={{ width: 58, height: 60 }} resizeMode="contain" />
          </Animated.View>
        ) : (
          <Image
            source={IMG.campfireOff}
            style={{ width: 56, height: 22, opacity: 0.85, marginBottom: 4 }}
            resizeMode="contain"
          />
        )}
      </Animated.View>
    </Pressable>
  );
}

// ── 작은 책장 (동화 편지) — 도착한 이야기가 있으면 빛난다 ──
export function StoryShelf({ ready, onPress }: { ready: boolean; onPress: () => void }) {
  const t = useWorldTouch(!ready, 900); // ready면 자체 맥동이 있어 호흡 생략
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!ready) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [ready, glow]);

  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={12} style={{ alignItems: "center" }}>
      <Animated.View
        style={[
          { transform: [{ scale: t.scale }] },
          ready && { opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
        ]}
      >
        <Image source={IMG.bookshelf} style={{ width: 52, height: 64 }} resizeMode="contain" />
        {ready && <Sparkle size={16} style={{ top: -6, right: -4 }} />}
      </Animated.View>
    </Pressable>
  );
}

// ── 물뿌리개 (미션) — "나를 돌보는 작은 행동" = 물 주기. 대기 미션이 있으면 반짝인다 ──
export function SproutPatch({
  pending,
  bloomed = false,
  onPress,
}: {
  pending: boolean;
  bloomed?: boolean;
  onPress: () => void;
}) {
  const t = useWorldTouch(!pending, 1600);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!pending) return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [pending, pulse]);

  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={10} style={{ alignItems: "center" }}>
      <Animated.View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 2,
          transform: [
            {
              scale: pending
                ? pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] })
                : t.scale,
            },
          ],
        }}
      >
        {/* 물뿌리개 단독 (다른 오브젝트와 안 묶임) — 완료는 반짝임으로만 표시 */}
        <Image source={IMG.wateringcan} style={{ width: 62, height: 35 }} resizeMode="contain" />
        {pending && <Sparkle size={14} style={{ top: -12, right: 2 }} />}
        {bloomed && (
          <>
            <Sparkle size={11} style={{ top: -8, left: 4 }} />
            <Sparkle size={9} style={{ top: 2, right: -4 }} />
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}

// ── 새 둥지 (대화) — 아기새가 둥지째 콩콩 ──
export function BirdNest({ onPress }: { onPress: () => void }) {
  const t = useWorldTouch(false);
  const hop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(hop, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(hop, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.delay(300),
        Animated.timing(hop, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(hop, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.delay(2600),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [hop]);

  return (
    <Pressable onPress={onPress} onPressIn={t.onPressIn} onPressOut={t.onPressOut} hitSlop={12} style={{ alignItems: "center" }}>
      <Animated.View
        style={{
          transform: [
            { scale: t.scale },
            { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) },
          ],
        }}
      >
        <Image source={IMG.nest} style={{ width: 56, height: 45 }} resizeMode="contain" />
      </Animated.View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  acornBadge: {
    position: "absolute",
    top: -4,
    right: -7,
    backgroundColor: "#7A5A2A",
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  acornBadgeText: { color: "#fff", fontSize: 10.5, fontWeight: "800" },
});
