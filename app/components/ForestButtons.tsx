/**
 * 숲 속 오브젝트 버튼들 — UI가 아니라 세계의 일부 (집=설정 문법의 확장).
 *  AcornButton  : 오른쪽 나무에 매달린 도토리 → 숲 상점
 *  NoticeBoard  : 집 반대편 나무 게시판 → 마음 기록(캘린더)
 *  Campfire     : 잔디 가운데 모닥불 → 주간 회고 (켜짐=가능, 꺼짐=완료/대기)
 */
import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from "react-native-svg";

// ── 나무에 매달린 도토리 ─────────────────────────────
export function AcornButton({ count, onPress }: { count: number; onPress: () => void }) {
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
    <Pressable onPress={onPress} hitSlop={12}>
      <Animated.View style={{ transform: [{ rotate: rot }], alignItems: "center" }}>
        <Svg width={62} height={64} viewBox="0 0 62 64">
          {/* 가지에서 내려온 줄기들 */}
          <Line x1={31} y1={0} x2={26} y2={14} stroke="#6B5138" strokeWidth={1.6} />
          <Line x1={31} y1={0} x2={40} y2={12} stroke="#6B5138" strokeWidth={1.4} />
          <Line x1={31} y1={0} x2={14} y2={18} stroke="#6B5138" strokeWidth={1.2} />
          {/* 큰 도토리 (가운데) */}
          <Path d="M17,20 Q26,11 35,20 L34,23 L18,23 Z" fill="#8A6A4E" />
          <Path d="M18,22 Q18,40 26,44 Q34,40 34,22 Z" fill="#C9822F" />
          <Path d="M22,25 Q22,36 25,40" stroke="#E0A860" strokeWidth={1.8} fill="none" opacity={0.7} />
          {/* 작은 도토리 (오른쪽) */}
          <Path d="M34,16 Q40,10 46,16 L45.5,18.5 L34.5,18.5 Z" fill="#8A6A4E" />
          <Path d="M35,18 Q35,30 40,33 Q45,30 45,18 Z" fill="#D0913F" />
          {/* 작은 도토리 (왼쪽) */}
          <Path d="M8,22 Q14,17 20,22 L19.5,24 L8.5,24 Z" fill="#8A6A4E" />
          <Path d="M9,23.5 Q9,33 14,36 Q19,33 19,23.5 Z" fill="#C9822F" opacity={0.95} />
        </Svg>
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
  return (
    <Pressable onPress={onPress} hitSlop={10} style={{ alignItems: "center" }}>
      <Svg width={88} height={78} viewBox="0 0 104 92">
        {/* 그림자 */}
        <Ellipse cx={52} cy={88} rx={34} ry={3.6} fill="#00000018" />
        {/* 기둥 2개 */}
        <Rect x={14} y={40} width={7} height={48} rx={3} fill="#8A6A4E" />
        <Rect x={83} y={40} width={7} height={48} rx={3} fill="#8A6A4E" />
        {/* 판자 지붕 */}
        <Rect x={4} y={8} width={96} height={9} rx={3} fill="#6B5138" />
        {/* 게시판 몸통 */}
        <Rect x={9} y={14} width={86} height={52} rx={5} fill="#C9A47E" stroke="#8A6A4E" strokeWidth={2} />
        {/* 붙어있는 기록 종이 — 감정 스티커 달력 축소판 */}
        <Rect x={17} y={21} width={44} height={38} rx={2.5} fill="#FFFDF6" stroke="#D9C9A8" strokeWidth={1} />
        <Circle cx={24} cy={30} r={3} fill="#F5D76E" />
        <Circle cx={33} cy={30} r={3} fill="#A8D8B9" />
        <Circle cx={42} cy={30} r={3} fill="#F2A9B8" />
        <Circle cx={51} cy={30} r={3} fill="#B9DCF2" />
        <Circle cx={24} cy={39} r={3} fill="#A8D8B9" />
        <Circle cx={33} cy={39} r={3} fill="#F5D76E" />
        <Circle cx={42} cy={39} r={3} fill="#D9C9A8" opacity={0.5} />
        <Circle cx={24} cy={48} r={3} fill="#F2A9B8" />
        <Circle cx={33} cy={48} r={3} fill="#D9C9A8" opacity={0.5} />
        {/* 작은 메모지 */}
        <Rect x={66} y={24} width={22} height={16} rx={2} fill="#FDF3D0" transform="rotate(4 77 32)" />
        <Rect x={65} y={44} width={22} height={13} rx={2} fill="#E8F3E4" transform="rotate(-5 76 50)" />
        {/* 압정 */}
        <Circle cx={39} cy={20} r={1.8} fill="#D96A5B" />
        <Circle cx={77} cy={25} r={1.6} fill="#7FA8C4" />
      </Svg>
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

  return (
    <Pressable onPress={onPress} hitSlop={12} style={{ alignItems: "center" }}>
      <View style={{ height: 62, justifyContent: "flex-end" }}>
        {lit && (
          <Animated.View
            style={{
              position: "absolute",
              bottom: 14,
              alignSelf: "center",
              opacity: flicker.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }),
              transform: [
                { scale: flicker.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
              ],
            }}
          >
            <Svg width={40} height={44} viewBox="0 0 40 44">
              {/* 불꽃 — 겹불꽃 */}
              <Path d="M20,2 Q30,16 26,26 Q24,32 20,34 Q16,32 14,26 Q10,16 20,2 Z" fill="#F0904A" />
              <Path d="M20,12 Q25,20 23,27 Q21,31 20,32 Q19,31 17,27 Q15,20 20,12 Z" fill="#F5C93E" />
            </Svg>
          </Animated.View>
        )}
        {!lit && (
          <Svg width={26} height={26} viewBox="0 0 26 26" style={{ alignSelf: "center", marginBottom: 12 }}>
            {/* 연기 */}
            <Path d="M13,24 Q10,18 13,13 Q16,9 13,3" stroke="#B9B4AC" strokeWidth={2.2} fill="none" strokeLinecap="round" opacity={0.6} />
          </Svg>
        )}
        <Svg width={64} height={22} viewBox="0 0 64 22">
          {/* 장작 */}
          <Ellipse cx={32} cy={19} rx={26} ry={2.8} fill="#00000018" />
          <Rect x={8} y={8} width={38} height={7} rx={3.5} fill="#8A6A4E" transform="rotate(12 27 11)" />
          <Rect x={18} y={8} width={38} height={7} rx={3.5} fill="#6B5138" transform="rotate(-12 37 11)" />
          {lit && <Circle cx={32} cy={12} r={4} fill="#F0904A" opacity={0.5} />}
        </Svg>
      </View>
    </Pressable>
  );
}

// ── 능선의 나무 벤치 (오늘의 동화) — 이야기가 준비되면 책이 놓이고 은은히 빛난다 ──
export function StoryBench({ ready, onPress }: { ready: boolean; onPress: () => void }) {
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
    <Pressable onPress={onPress} hitSlop={12} style={{ alignItems: "center" }}>
      <Animated.View
        style={
          ready && {
            opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }),
            transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }],
          }
        }
      >
        <Svg width={74} height={40} viewBox="0 0 74 40">
          <Ellipse cx={37} cy={37} rx={26} ry={2.6} fill="#00000015" />
          {/* 등받이 */}
          <Rect x={10} y={6} width={54} height={4.5} rx={2.2} fill="#B08D60" />
          <Rect x={10} y={13} width={54} height={4.5} rx={2.2} fill="#B08D60" />
          {/* 앉는 판 */}
          <Rect x={8} y={21} width={58} height={5.5} rx={2.6} fill="#C9A47E" stroke="#8A6A4E" strokeWidth={1} />
          {/* 다리 */}
          <Rect x={13} y={26} width={4} height={10} rx={1.8} fill="#8A6A4E" />
          <Rect x={57} y={26} width={4} height={10} rx={1.8} fill="#8A6A4E" />
          {/* 준비되면 — 펼쳐진 책 */}
          {ready && (
            <G>
              <Path d="M28,20 Q33,17 37,19 Q41,17 46,20 L46,15 Q41,12 37,14 Q33,12 28,15 Z" fill="#FFFDF6" stroke="#D9C9A8" strokeWidth={0.8} />
              <Line x1={37} y1={14} x2={37} y2={19} stroke="#D9C9A8" strokeWidth={0.7} />
              <Path d="M31,10 l0.8,1.8 1.8,0.8 -1.8,0.8 -0.8,1.8 -0.8,-1.8 -1.8,-0.8 1.8,-0.8 Z" fill="#F5D76E" />
            </G>
          )}
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

// ── 텃밭 (미션) — 대기 미션이 있으면 새싹이 반짝인다 ──
export function SproutPatch({
  pending,
  bloomed = false,
  onPress,
}: {
  pending: boolean;
  bloomed?: boolean;
  onPress: () => void;
}) {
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
    <Pressable onPress={onPress} hitSlop={10} style={{ alignItems: "center" }}>
      <Animated.View
        style={
          pending && {
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }],
          }
        }
      >
        <Svg width={70} height={44} viewBox="0 0 70 44">
          <Ellipse cx={35} cy={36} rx={32} ry={7} fill="#9A7B54" />
          <Ellipse cx={35} cy={34} rx={32} ry={6.4} fill="#B08D60" />
          <Path d="M8,34 Q35,30 62,34" stroke="#8A6A4E" strokeWidth={1} fill="none" opacity={0.6} />
          <G>
            <Path d="M18,32 Q18,26 15,23 M18,32 Q18,25 21,22" stroke="#5E8C4A" strokeWidth={2} fill="none" strokeLinecap="round" />
            <Path d="M35,31 Q35,23 31,19 M35,31 Q35,22 39,18" stroke="#4E7C3A" strokeWidth={2.4} fill="none" strokeLinecap="round" />
            <Path d="M52,32 Q52,27 49,24 M52,32 Q52,26 55,23" stroke="#5E8C4A" strokeWidth={2} fill="none" strokeLinecap="round" />
          </G>
          {pending && (
            <Path d="M42,10 l1,2.2 2.2,1 -2.2,1 -1,2.2 -1,-2.2 -2.2,-1 2.2,-1 Z" fill="#F5D76E" />
          )}
          {/* 미션 완료 — 꽃이 핀다 */}
          {bloomed && (
            <G>
              <Circle cx={15} cy={22} r={2.6} fill="#F2A9B8" />
              <Circle cx={15} cy={22} r={1} fill="#F5D76E" />
              <Circle cx={35} cy={17} r={3} fill="#F5D76E" />
              <Circle cx={35} cy={17} r={1.1} fill="#E8913F" />
              <Circle cx={55} cy={22} r={2.6} fill="#B9DCF2" />
              <Circle cx={55} cy={22} r={1} fill="#F5D76E" />
            </G>
          )}
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

// ── 새 둥지 (대화) — 수관 위 둥지, 아기새가 콩콩 뛰며 재잘거린다 ──
export function BirdNest({ onPress }: { onPress: () => void }) {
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
    <Pressable onPress={onPress} hitSlop={12} style={{ alignItems: "center" }}>
      <View>
        {/* 아기새 — 콩콩 */}
        <Animated.View
          style={{
            alignItems: "center",
            transform: [{ translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }],
          }}
        >
          <Svg width={30} height={26} viewBox="0 0 30 26">
            <Ellipse cx={15} cy={16} rx={9} ry={8} fill="#F5D76E" />
            <Circle cx={15} cy={8} r={6} fill="#F5D76E" />
            <Circle cx={17.5} cy={7} r={1.1} fill="#4A3A2A" />
            <Path d="M21,8 L25.5,9.5 L21,11 Z" fill="#E8913F" />
            <Path d="M8,15 Q4,17 7,20 Q10,19 10,16 Z" fill="#E8C04F" />
          </Svg>
        </Animated.View>
        {/* 둥지 */}
        <Svg width={52} height={22} viewBox="0 0 52 22" style={{ marginTop: -7 }}>
          <Ellipse cx={26} cy={10} rx={22} ry={8} fill="#8A6A4E" />
          <Ellipse cx={26} cy={8} rx={17} ry={5} fill="#5C4632" />
          <Path d="M6,8 Q14,3 24,6 M46,9 Q38,3 30,6 M8,14 Q18,18 30,15" stroke="#A98B62" strokeWidth={1.4} fill="none" opacity={0.8} />
        </Svg>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  acornBadge: {
    position: "absolute",
    top: 14,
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
  boardLabel: {
    backgroundColor: "#ffffffd0",
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: -2,
  },
  boardLabelText: { fontSize: 10.5, fontWeight: "700", color: "#6b6259" },
});
