/**
 * 펫과 함께 숨쉬기 (A2) — 페이스드 브리딩 60초.
 * 근거: 멘탈케어_프로토콜.md ⑤ (Fincham 2023, 스트레스 g=-0.35)
 * 4초 들숨 - 6초 날숨 (긴 날숨 우위) × 6회. 펫이 커지고 작아지며 리드.
 */
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { ambience } from "../lib/ambience";
import { haptic } from "../lib/haptics";
import { colors, radius, shadow, type } from "../lib/theme";
import PetSprite from "./PetSprite";

const CYCLES = 6;
const IN_MS = 4000;
const OUT_MS = 6000;

// 자연의 소리 (자가 생성 루프 — 기본은 무음, 놀람 방지)
const SOUNDS = [
  { key: "none", label: "🔇 무음", src: null },
  { key: "stream", label: "🏞️ 시냇물", src: require("../assets/sounds/stream.wav") },
  { key: "waves", label: "🌊 파도", src: require("../assets/sounds/waves.wav") },
  { key: "crickets", label: "🌙 풀벌레", src: require("../assets/sounds/crickets.wav") },
] as const;

export default function BreathingOverlay({
  petName,
  petSpecies,
  onClose,
}: {
  petName: string;
  petSpecies: string;
  onClose: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const [phase, setPhase] = useState<"in" | "out" | "done">("in");
  const [cycle, setCycle] = useState(1);
  const [sound, setSound] = useState<string>("none");

  const pickSound = (key: string, src: unknown) => {
    setSound(key);
    if (src) ambience.play(src);
    else ambience.stop();
  };
  useEffect(() => () => ambience.stop(), []); // 닫힐 때 반드시 정지

  // 리듬 햅틱 — 들숨/날숨 전환마다 또렷한 큐(light) + 구간 내 부드러운 펄스(tick).
  // 소리를 못 켜는 상황에서도 호흡 리듬을 손끝으로 따라갈 수 있게.
  useEffect(() => {
    if (phase === "done") return;
    haptic.light(); // 전환 큐 ("지금 들이쉬어요/내쉬어요")
    const gap = phase === "in" ? 950 : 1250; // 날숨이 길어 간격도 넉넉히
    const id = setInterval(() => haptic.tick(), gap);
    return () => clearInterval(id);
  }, [phase, cycle]);

  useEffect(() => {
    let alive = true;
    const runCycle = (n: number) => {
      if (!alive) return;
      if (n > CYCLES) {
        setPhase("done");
        return;
      }
      setCycle(n);
      setPhase("in"); // 햅틱은 phase 변화를 보는 useEffect가 처리
      Animated.timing(scale, {
        toValue: 1.45,
        duration: IN_MS,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!finished || !alive) return;
        setPhase("out");
        Animated.timing(scale, {
          toValue: 1,
          duration: OUT_MS,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }).start(({ finished: f2 }) => {
          if (f2 && alive) runCycle(n + 1);
        });
      });
    };
    runCycle(1);
    return () => {
      alive = false;
      scale.stopAnimation();
    };
  }, [scale]);

  return (
    <View style={s.dim}>
      <View style={s.card}>
        {phase !== "done" ? (
          <>
            <Text style={s.title}>{petName}랑 같이 숨쉬기</Text>
            <Text style={s.cycle}>{cycle} / {CYCLES}</Text>
            <Animated.View style={{ transform: [{ scale }], marginVertical: 18 }}>
              <PetSprite species={petSpecies} quadrant="positive_low" size={96} />
            </Animated.View>
            <Text style={s.phase}>
              {phase === "in" ? "코로 천천히 들이쉬어요 · · ·" : "입으로 길게 내쉬어요 · · · · ·"}
            </Text>
            {ambience.available && (
              <View style={s.soundRow}>
                {SOUNDS.map((snd) => (
                  <Pressable
                    key={snd.key}
                    style={[s.soundChip, sound === snd.key && s.soundChipOn]}
                    onPress={() => pickSound(snd.key, snd.src)}
                  >
                    <Text style={[s.soundText, sound === snd.key && s.soundTextOn]}>
                      {snd.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={s.skip}>그만할래요</Text>
            </Pressable>
          </>
        ) : (
          <>
            <PetSprite species={petSpecies} quadrant="positive_low" size={96} />
            <Text style={s.doneTitle}>잘했어요 🌿</Text>
            <Text style={s.doneText}>
              마음이 조금이라도 가라앉았길.{"\n"}{petName}는 계속 옆에 있을게.
            </Text>
            <Pressable style={s.doneBtn} onPress={onClose}>
              <Text style={s.doneBtnText}>고마워</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  dim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#00000066",
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    zIndex: 60,
    elevation: 30,
  },
  card: {
    width: "100%",
    backgroundColor: colors.bg,
    borderRadius: radius.card,
    paddingVertical: 30,
    paddingHorizontal: 22,
    alignItems: "center",
    gap: 6,
    ...shadow,
  },
  title: { fontSize: 16, fontWeight: "700", color: colors.text },
  cycle: { fontSize: 12, color: colors.subtext },
  phase: { fontSize: 15, color: colors.text, fontWeight: "600", marginBottom: 14 },
  skip: { fontSize: 12, color: colors.subtext, textDecorationLine: "underline", padding: 6 },
  soundRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  soundChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  soundChipOn: { backgroundColor: colors.chip, borderColor: colors.primary },
  soundText: { ...type.tiny, color: colors.subtext },
  soundTextOn: { ...type.tiny, color: colors.text, fontWeight: "700" },
  doneTitle: { fontSize: 20, fontWeight: "700", color: colors.text, marginTop: 10 },
  doneText: { fontSize: 13.5, color: colors.subtext, textAlign: "center", lineHeight: 21 },
  doneBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.card,
    paddingHorizontal: 40,
    paddingVertical: 13,
    marginTop: 12,
  },
  doneBtnText: { color: colors.primaryText, fontWeight: "700", fontSize: 15 },
});
