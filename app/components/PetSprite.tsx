/**
 * 펫 스프라이트 — 수채 일러스트 PNG (2026-07-14 AI 시안 컷팅).
 * 종 7 × 표정 5(사분면 매핑) 몸통 + 코스튬 소품 오버레이 레이어.
 * 표정: joy(활기) · calm(평온) · anxious(긴장) · sad(가라앉음) · neutral(중립).
 */
import { Image, View } from "react-native";

interface Props {
  species: string;
  quadrant: string;
  costume?: string;
  size?: number; // 렌더 폭(px)
}

const BODY: Record<string, Record<string, ReturnType<typeof require>>> = {
  hamster: {
    joy: require("../assets/pets/hamster-joy.png"),
    calm: require("../assets/pets/hamster-calm.png"),
    anxious: require("../assets/pets/hamster-anxious.png"),
    sad: require("../assets/pets/hamster-sad.png"),
    neutral: require("../assets/pets/hamster-neutral.png"),
  },
  cat: {
    joy: require("../assets/pets/cat-joy.png"),
    calm: require("../assets/pets/cat-calm.png"),
    anxious: require("../assets/pets/cat-anxious.png"),
    sad: require("../assets/pets/cat-sad.png"),
    neutral: require("../assets/pets/cat-neutral.png"),
  },
  dog: {
    joy: require("../assets/pets/dog-joy.png"),
    calm: require("../assets/pets/dog-calm.png"),
    anxious: require("../assets/pets/dog-anxious.png"),
    sad: require("../assets/pets/dog-sad.png"),
    neutral: require("../assets/pets/dog-neutral.png"),
  },
  rabbit: {
    joy: require("../assets/pets/rabbit-joy.png"),
    calm: require("../assets/pets/rabbit-calm.png"),
    anxious: require("../assets/pets/rabbit-anxious.png"),
    sad: require("../assets/pets/rabbit-sad.png"),
    neutral: require("../assets/pets/rabbit-neutral.png"),
  },
  penguin: {
    joy: require("../assets/pets/penguin-joy.png"),
    calm: require("../assets/pets/penguin-calm.png"),
    anxious: require("../assets/pets/penguin-anxious.png"),
    sad: require("../assets/pets/penguin-sad.png"),
    neutral: require("../assets/pets/penguin-neutral.png"),
  },
  chick: {
    joy: require("../assets/pets/chick-joy.png"),
    calm: require("../assets/pets/chick-calm.png"),
    anxious: require("../assets/pets/chick-anxious.png"),
    sad: require("../assets/pets/chick-sad.png"),
    neutral: require("../assets/pets/chick-neutral.png"),
  },
  redpanda: {
    joy: require("../assets/pets/redpanda-joy.png"),
    calm: require("../assets/pets/redpanda-calm.png"),
    anxious: require("../assets/pets/redpanda-anxious.png"),
    sad: require("../assets/pets/redpanda-sad.png"),
    neutral: require("../assets/pets/redpanda-neutral.png"),
  },
  snowman: {
    joy: require("../assets/pets/snowman-joy.png"),
    calm: require("../assets/pets/snowman-calm.png"),
    anxious: require("../assets/pets/snowman-anxious.png"),
    sad: require("../assets/pets/snowman-sad.png"),
    neutral: require("../assets/pets/snowman-neutral.png"),
  },
  worrydoll: {
    joy: require("../assets/pets/worrydoll-joy.png"),
    calm: require("../assets/pets/worrydoll-calm.png"),
    anxious: require("../assets/pets/worrydoll-anxious.png"),
    sad: require("../assets/pets/worrydoll-sad.png"),
    neutral: require("../assets/pets/worrydoll-neutral.png"),
  },
};

const EXPR: Record<string, string> = {
  positive_high: "joy",
  positive_low: "calm",
  negative_high: "anxious",
  negative_low: "sad",
  neutral: "neutral",
};

const COSTUME: Record<string, ReturnType<typeof require>> = {
  straw_hat: require("../assets/pets/costume-straw_hat.png"),
  ribbon: require("../assets/pets/costume-ribbon.png"),
  scarf: require("../assets/pets/costume-scarf.png"),
  crown: require("../assets/pets/costume-crown.png"),
};

// 코스튬 배치 (size 대비 비율) — 정면 블롭 공통 좌표
const FIT: Record<string, { w: number; x: number; y: number }> = {
  straw_hat: { w: 0.6, x: 0.2, y: -0.12 },
  crown: { w: 0.4, x: 0.3, y: -0.1 },
  ribbon: { w: 0.3, x: 0.56, y: 0.0 },
  scarf: { w: 0.6, x: 0.2, y: 0.42 },
};

// 종별 머리 높이 보정 — 귀·머리 위치가 다른 종은 머리 장식만 살짝 이동
const HEAD_Y: Record<string, number> = { rabbit: -0.08, cat: -0.03, redpanda: -0.03, worrydoll: -0.07 };

export default function PetSprite({ species, quadrant, costume = "none", size = 96 }: Props) {
  const body = BODY[species] ?? BODY.hamster;
  const img = body[EXPR[quadrant] ?? "neutral"] ?? body.neutral;
  const cImg = costume !== "none" ? COSTUME[costume] : null;
  const fit = cImg ? FIT[costume] : null;
  const headAdj =
    costume === "straw_hat" || costume === "crown" ? HEAD_Y[species] ?? 0 : 0;

  return (
    <View style={{ width: size, height: size }}>
      <Image source={img} style={{ width: size, height: size }} resizeMode="contain" />
      {cImg && fit && (
        <Image
          source={cImg}
          style={{
            position: "absolute",
            width: size * fit.w,
            height: size * fit.w,
            left: size * fit.x,
            top: size * (fit.y + headAdj),
          }}
          resizeMode="contain"
        />
      )}
    </View>
  );
}
