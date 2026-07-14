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
  sunny_doll: require("../assets/pets/costume-sunny_doll.png"),
  crown: require("../assets/pets/costume-crown.png"),
  halo: require("../assets/pets/costume-halo.png"),
  flower_crown: require("../assets/pets/costume-flower_crown.png"),
  sprout_pin: require("../assets/pets/costume-sprout_pin.png"),
  party_hat: require("../assets/pets/costume-party_hat.png"),
};

// 코스튬 이미지의 실제 세로/가로 비 (sunny_doll=맑음인형, 들기 소품) — 정사각 박스에 넣으면 세로 여백만큼 밀려
// '들고 있는' 모양이 되므로, 반드시 실비율 높이로 그린다 (tools/costume_preview.py로 튜닝)
const COSTUME_RATIO: Record<string, number> = {
  straw_hat: 0.64,
  ribbon: 0.78,
  sunny_doll: 1.31,
  crown: 0.76,
  halo: 0.58,
  flower_crown: 0.54,
  sprout_pin: 0.81,
  party_hat: 1.32,
};

type Fit = { w: number; x: number; y: number; behind?: boolean };

// 기본 배치 (size 비율, y = 코스튬 상단) — 동글 블롭 종 공통
const FIT: Record<string, Fit> = {
  straw_hat: { w: 0.56, x: 0.24, y: -0.1 },
  crown: { w: 0.34, x: 0.34, y: -0.06 },
  ribbon: { w: 0.24, x: 0.57, y: 0.05 },
  sunny_doll: { w: 0.34, x: 0.62, y: 0.4 }, // 몸 옆에 든 맑음인형
  halo: { w: 0.44, x: 0.29, y: -0.14, behind: true },
  flower_crown: { w: 0.5, x: 0.26, y: -0.08 },
  sprout_pin: { w: 0.22, x: 0.58, y: 0.02 },
  party_hat: { w: 0.34, x: 0.34, y: -0.26 },
};

// 종별 오버라이드 — behind=true면 몸 뒤에 그려 귀·머리카락이 앞으로 나온다
const FIT_OVERRIDE: Record<string, Partial<Record<string, Fit>>> = {
  rabbit: {
    straw_hat: { w: 0.72, x: 0.14, y: 0.08, behind: true },
    crown: { w: 0.32, x: 0.35, y: 0.12, behind: true },
    ribbon: { w: 0.24, x: 0.63, y: 0.3 },
    sunny_doll: { w: 0.34, x: 0.62, y: 0.48 },
    halo: { w: 0.44, x: 0.29, y: -0.18, behind: true },
    flower_crown: { w: 0.46, x: 0.28, y: 0.1, behind: true },
    sprout_pin: { w: 0.22, x: 0.63, y: 0.3 },
    party_hat: { w: 0.32, x: 0.35, y: -0.1, behind: true },
  },
  penguin: {
    straw_hat: { w: 0.56, x: 0.24, y: -0.13 },
    crown: { w: 0.34, x: 0.34, y: -0.08 },

    flower_crown: { w: 0.5, x: 0.26, y: -0.1 },
    party_hat: { w: 0.34, x: 0.34, y: -0.28 },
  },
  snowman: {
    straw_hat: { w: 0.52, x: 0.26, y: -0.13 },
    crown: { w: 0.32, x: 0.35, y: -0.09 },
    sunny_doll: { w: 0.34, x: 0.62, y: 0.42 },
    flower_crown: { w: 0.46, x: 0.28, y: -0.11 },
    party_hat: { w: 0.32, x: 0.35, y: -0.28 },
  },
  worrydoll: {
    straw_hat: { w: 0.62, x: 0.19, y: -0.02, behind: true },
    crown: { w: 0.3, x: 0.36, y: 0.0, behind: true },
    ribbon: { w: 0.24, x: 0.58, y: 0.16 },
    sunny_doll: { w: 0.34, x: 0.62, y: 0.44 },
    halo: { w: 0.44, x: 0.29, y: -0.2, behind: true },
    flower_crown: { w: 0.48, x: 0.27, y: -0.02, behind: true },
    sprout_pin: { w: 0.22, x: 0.58, y: 0.16 },
    party_hat: { w: 0.32, x: 0.35, y: -0.14, behind: true },
  },
};

export default function PetSprite({ species, quadrant, costume = "none", size = 96 }: Props) {
  const body = BODY[species] ?? BODY.hamster;
  const img = body[EXPR[quadrant] ?? "neutral"] ?? body.neutral;
  const fit =
    costume !== "none" ? FIT_OVERRIDE[species]?.[costume] ?? FIT[costume] : undefined;
  const cImg = fit ? COSTUME[costume] : null;

  const costumeEl =
    cImg && fit ? (
      <Image
        source={cImg}
        style={{
          position: "absolute",
          width: size * fit.w,
          height: size * fit.w * (COSTUME_RATIO[costume] ?? 1),
          left: size * fit.x,
          top: size * fit.y,
        }}
        resizeMode="contain"
      />
    ) : null;

  return (
    <View style={{ width: size, height: size }}>
      {fit?.behind && costumeEl}
      <Image source={img} style={{ width: size, height: size }} resizeMode="contain" />
      {!fit?.behind && costumeEl}
    </View>
  );
}
