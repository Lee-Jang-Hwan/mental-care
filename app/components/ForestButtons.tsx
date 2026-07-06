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
        <Svg width={46} height={62} viewBox="0 0 46 62">
          {/* 줄기에서 내려온 실 */}
          <Line x1={23} y1={0} x2={23} y2={16} stroke="#6B5138" strokeWidth={1.6} />
          {/* 도토리 모자 */}
          <Path d="M10,24 Q23,12 36,24 L34,28 L12,28 Z" fill="#8A6A4E" />
          <Circle cx={23} cy={15} r={2.4} fill="#6B5138" />
          {/* 도토리 몸통 */}
          <Path d="M12,27 Q12,48 23,52 Q34,48 34,27 Z" fill="#C9822F" />
          <Path d="M17,30 Q17,44 22,48" stroke="#E0A860" strokeWidth={2} fill="none" opacity={0.7} />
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
      <Svg width={104} height={92} viewBox="0 0 104 92">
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
      <View style={s.boardLabel}>
        <Text style={s.boardLabelText}>마음 기록</Text>
      </View>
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
      <View style={s.boardLabel}>
        <Text style={s.boardLabelText}>{lit ? "🌙 마음 돌아보기" : "모닥불"}</Text>
      </View>
    </Pressable>
  );
}

// ── 우체통 (오늘의 동화) — 준비되면 빨간 깃발이 올라간다 ──
export function Mailbox({ flagUp, onPress }: { flagUp: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} style={{ alignItems: "center" }}>
      <Svg width={54} height={74} viewBox="0 0 54 74">
        <Ellipse cx={27} cy={71} rx={16} ry={2.6} fill="#00000018" />
        <Rect x={24} y={38} width={6} height={33} rx={2.5} fill="#8A6A4E" />
        <Path d="M8,22 Q8,10 20,10 L34,10 Q46,10 46,22 L46,38 L8,38 Z" fill="#D96A5B" />
        <Path d="M8,22 Q8,10 20,10 L26,10 L26,38 L8,38 Z" fill="#C55A4C" />
        <Rect x={16} y={17} width={22} height={4.5} rx={2.2} fill="#7A3830" />
        <Rect x={8} y={36} width={38} height={2.4} fill="#A84A3E" />
        {flagUp ? (
          <G>
            <Rect x={45} y={6} width={2.6} height={20} rx={1.3} fill="#8A6A4E" />
            <Path d="M47.5,6 L54,10 L47.5,14 Z" fill="#F5C93E" />
          </G>
        ) : (
          <Rect x={44} y={26} width={10} height={2.6} rx={1.3} fill="#8A6A4E" transform="rotate(20 49 27)" />
        )}
      </Svg>
      <View style={s.boardLabel}>
        <Text style={s.boardLabelText}>{flagUp ? "이야기 도착!" : "오늘의 동화"}</Text>
      </View>
    </Pressable>
  );
}

// ── 텃밭 (미션) — 대기 미션이 있으면 새싹이 반짝인다 ──
export function SproutPatch({ pending, onPress }: { pending: boolean; onPress: () => void }) {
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
        </Svg>
      </Animated.View>
      <View style={s.boardLabel}>
        <Text style={s.boardLabelText}>{pending ? "🌱 미션 있어요" : "텃밭"}</Text>
      </View>
    </Pressable>
  );
}

// ── 그네 (대화) — 나무에 매달린 그네, 살랑살랑 ──
export function SwingButton({ onPress }: { onPress: () => void }) {
  const sway = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(sway, { toValue: -1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [sway]);
  const rot = sway.interpolate({ inputRange: [-1, 1], outputRange: ["-5deg", "5deg"] });

  return (
    <Pressable onPress={onPress} hitSlop={12} style={{ alignItems: "center" }}>
      <Animated.View style={{ transform: [{ rotate: rot }] }}>
        <Svg width={56} height={64} viewBox="0 0 56 64">
          <Rect x={2} y={2} width={52} height={4.5} rx={2.2} fill="#6B5138" />
          <Line x1={14} y1={6} x2={16} y2={46} stroke="#B39A6E" strokeWidth={2} />
          <Line x1={42} y1={6} x2={40} y2={46} stroke="#B39A6E" strokeWidth={2} />
          <Rect x={10} y={45} width={36} height={6} rx={2.5} fill="#C9A47E" stroke="#8A6A4E" strokeWidth={1.2} />
          <G opacity={0.9}>
            <Ellipse cx={28} cy={28} rx={9} ry={6.5} fill="#ffffff" />
            <Path d="M25,33 L23,37 L29,34 Z" fill="#ffffff" />
            <Circle cx={24.5} cy={28} r={1} fill="#8a7a5c" />
            <Circle cx={28} cy={28} r={1} fill="#8a7a5c" />
            <Circle cx={31.5} cy={28} r={1} fill="#8a7a5c" />
          </G>
        </Svg>
      </Animated.View>
      <View style={s.boardLabel}>
        <Text style={s.boardLabelText}>얘기하기</Text>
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
