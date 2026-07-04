/**
 * SVG 커스텀 펫 — 무디풍 블롭 스타일, 레이어 구조.
 *   [몸(종별 실루엣·색)] → [표정(감정 사분면별 눈·입)] → [코스튬]
 * 나중에 디자이너 에셋이 생기면 레이어별로 그림만 교체하면 된다.
 * viewBox 120×115. 머리 중심 (60, ~40), 얼굴 y 42~62.
 */
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

interface Props {
  species: string;
  quadrant: string;
  costume?: string;
  size?: number; // 렌더 폭(px)
}

// ── 종별 몸 색 ─────────────────────────────────────────
const SPECIES_STYLE: Record<string, { body: string; belly: string; ear: string; earInner: string }> = {
  hamster: { body: "#F2CE9C", belly: "#FBEDD6", ear: "#E8BC82", earInner: "#E5A184" },
  cat:     { body: "#C3BDD3", belly: "#E8E4F0", ear: "#B3ACC7", earInner: "#E0A9B5" },
  dog:     { body: "#D8B48C", belly: "#F1E2CC", ear: "#B8926A", earInner: "#C9A47E" },
  rabbit:  { body: "#F6E7E4", belly: "#FDF6F4", ear: "#F1DAD6", earInner: "#EFB9BB" },
  penguin: { body: "#5B6578", belly: "#F4F6F8", ear: "#5B6578", earInner: "#5B6578" },
  chick:   { body: "#F8DB6E", belly: "#FCEDB0", ear: "#F8DB6E", earInner: "#F8DB6E" },
};

function Ears({ species }: { species: string }) {
  const st = SPECIES_STYLE[species] ?? SPECIES_STYLE.hamster;
  switch (species) {
    case "cat":
      return (
        <G>
          <Path d="M32,30 L38,8 L52,22 Z" fill={st.ear} />
          <Path d="M36,26 L40,13 L48,21 Z" fill={st.earInner} />
          <Path d="M88,30 L82,8 L68,22 Z" fill={st.ear} />
          <Path d="M84,26 L80,13 L72,21 Z" fill={st.earInner} />
        </G>
      );
    case "rabbit":
      return (
        <G>
          <Ellipse cx={44} cy={12} rx={9} ry={20} fill={st.ear} transform="rotate(-8 44 12)" />
          <Ellipse cx={44} cy={13} rx={4.5} ry={14} fill={st.earInner} transform="rotate(-8 44 13)" />
          <Ellipse cx={76} cy={12} rx={9} ry={20} fill={st.ear} transform="rotate(8 76 12)" />
          <Ellipse cx={76} cy={13} rx={4.5} ry={14} fill={st.earInner} transform="rotate(8 76 13)" />
        </G>
      );
    case "dog":
      return (
        <G>
          <Ellipse cx={30} cy={34} rx={10} ry={17} fill={st.ear} transform="rotate(18 30 34)" />
          <Ellipse cx={90} cy={34} rx={10} ry={17} fill={st.ear} transform="rotate(-18 90 34)" />
        </G>
      );
    case "penguin":
      return null;
    case "chick":
      // 머리 위 삐죽 깃털
      return (
        <G>
          <Path d="M56,14 Q58,4 63,9 Q64,3 68,8 Q70,4 72,11" stroke="#E8B93E" strokeWidth={2.5} fill="none" strokeLinecap="round" />
        </G>
      );
    default: // hamster — 동글 귀
      return (
        <G>
          <Circle cx={38} cy={18} r={11} fill={st.ear} />
          <Circle cx={38} cy={19} r={6} fill={st.earInner} />
          <Circle cx={82} cy={18} r={11} fill={st.ear} />
          <Circle cx={82} cy={19} r={6} fill={st.earInner} />
        </G>
      );
  }
}

function Face({ quadrant, species }: { quadrant: string; species: string }) {
  const dark = species === "penguin" ? "#2E3440" : "#5C5248";
  const blushColor = "#F2A9A0";
  const beak =
    species === "penguin" || species === "chick" ? (
      <Path d="M55,56 Q60,63 65,56 Q60,52 55,56 Z" fill="#F0A050" />
    ) : null;
  const mouthY = beak ? 0 : 1; // 부리 있으면 입 생략

  switch (quadrant) {
    case "positive_high": // 신남 — ^^ 눈, 활짝
      return (
        <G>
          <Path d="M40,50 Q45,43 50,50" stroke={dark} strokeWidth={3} fill="none" strokeLinecap="round" />
          <Path d="M70,50 Q75,43 80,50" stroke={dark} strokeWidth={3} fill="none" strokeLinecap="round" />
          {beak ?? <Path d="M52,58 Q60,68 68,58" stroke={dark} strokeWidth={3} fill="none" strokeLinecap="round" />}
          <Circle cx={34} cy={58} r={5} fill={blushColor} opacity={0.55} />
          <Circle cx={86} cy={58} r={5} fill={blushColor} opacity={0.55} />
        </G>
      );
    case "positive_low": // 편안 — 지그시 감은 눈, 미소
      return (
        <G>
          <Path d="M40,49 Q45,53 50,49" stroke={dark} strokeWidth={3} fill="none" strokeLinecap="round" />
          <Path d="M70,49 Q75,53 80,49" stroke={dark} strokeWidth={3} fill="none" strokeLinecap="round" />
          {beak ?? <Path d="M54,59 Q60,64 66,59" stroke={dark} strokeWidth={2.5} fill="none" strokeLinecap="round" />}
          <Circle cx={34} cy={57} r={4.5} fill={blushColor} opacity={0.45} />
          <Circle cx={86} cy={57} r={4.5} fill={blushColor} opacity={0.45} />
        </G>
      );
    case "negative_high": // 불안 — 동그란 눈 + 흔들리는 입
      return (
        <G>
          <Circle cx={45} cy={49} r={4.5} fill={dark} />
          <Circle cx={75} cy={49} r={4.5} fill={dark} />
          <Circle cx={46.5} cy={47.5} r={1.5} fill="#fff" />
          <Circle cx={76.5} cy={47.5} r={1.5} fill="#fff" />
          <Path d="M38,41 Q43,39 47,42" stroke={dark} strokeWidth={2} fill="none" strokeLinecap="round" />
          <Path d="M73,42 Q77,39 82,41" stroke={dark} strokeWidth={2} fill="none" strokeLinecap="round" />
          {beak ?? <Path d="M53,61 Q56,58 60,61 Q64,64 67,61" stroke={dark} strokeWidth={2.5} fill="none" strokeLinecap="round" />}
        </G>
      );
    case "negative_low": // 우울 — 처진 반눈 + 작은 입
      return (
        <G>
          <Path d="M40,50 L50,50" stroke={dark} strokeWidth={3} strokeLinecap="round" />
          <Path d="M70,50 L80,50" stroke={dark} strokeWidth={3} strokeLinecap="round" />
          <Path d="M40,46 Q45,48 50,46" stroke={dark} strokeWidth={1.8} fill="none" strokeLinecap="round" opacity={0.6} />
          <Path d="M70,46 Q75,48 80,46" stroke={dark} strokeWidth={1.8} fill="none" strokeLinecap="round" opacity={0.6} />
          {beak ?? <Path d="M55,62 Q60,59 65,62" stroke={dark} strokeWidth={2.5} fill="none" strokeLinecap="round" />}
        </G>
      );
    default: // 중립 — 점 눈, 무던
      return (
        <G>
          <Circle cx={45} cy={49} r={3.5} fill={dark} />
          <Circle cx={75} cy={49} r={3.5} fill={dark} />
          {beak ?? <Path d="M55,60 L65,60" stroke={dark} strokeWidth={2.5} strokeLinecap="round" />}
        </G>
      );
  }
}

function Costume({ costume }: { costume: string }) {
  switch (costume) {
    case "straw_hat":
      return (
        <G>
          <Ellipse cx={60} cy={18} rx={30} ry={8} fill="#E3C272" />
          <Path d="M42,17 Q42,2 60,2 Q78,2 78,17 Z" fill="#EDD28A" />
          <Rect x={42} y={12} width={36} height={5} rx={2.5} fill="#C99B57" />
        </G>
      );
    case "ribbon":
      return (
        <G>
          <Path d="M72,12 L60,19 L72,26 Q76,19 72,12 Z" fill="#EF8FA4" />
          <Path d="M48,12 L60,19 L48,26 Q44,19 48,12 Z" fill="#EF8FA4" />
          <Circle cx={60} cy={19} r={4.5} fill="#E56E88" />
        </G>
      );
    case "scarf":
      return (
        <G>
          <Path d="M34,76 Q60,88 86,76 L85,84 Q60,96 35,84 Z" fill="#D96D5C" />
          <Rect x={70} y={80} width={9} height={20} rx={4} fill="#D96D5C" />
          <Path d="M70,97 L79,97 L77,101 L72,101 Z" fill="#C25948" />
        </G>
      );
    case "crown":
      return (
        <G>
          <Path d="M45,18 L48,6 L55,14 L60,4 L65,14 L72,6 L75,18 Z" fill="#EFC94C" stroke="#D9AF32" strokeWidth={1} />
          <Circle cx={48} cy={7} r={2.2} fill="#E56E88" />
          <Circle cx={60} cy={5} r={2.2} fill="#7FA8D9" />
          <Circle cx={72} cy={7} r={2.2} fill="#8FBC7F" />
        </G>
      );
    default:
      return null;
  }
}

export default function PetSprite({ species, quadrant, costume = "none", size = 96 }: Props) {
  const st = SPECIES_STYLE[species] ?? SPECIES_STYLE.hamster;
  // viewBox 상단을 -16까지 확장 — 토끼 긴 귀가 잘리지 않게 (다른 종은 여백만 늘어남)
  return (
    <Svg width={size} height={size * (131 / 120)} viewBox="0 -16 120 131">
      {/* 귀 (몸 뒤) */}
      <Ears species={species} />
      {/* 몸 — 둥근 블롭 */}
      <Path
        d="M60,12 C92,12 104,42 104,68 C104,96 84,108 60,108 C36,108 16,96 16,68 C16,42 28,12 60,12 Z"
        fill={st.body}
      />
      {/* 배 */}
      <Ellipse cx={60} cy={82} rx={26} ry={20} fill={st.belly} />
      {/* 표정 */}
      <Face quadrant={quadrant} species={species} />
      {/* 코스튬 (맨 위) */}
      <Costume costume={costume} />
    </Svg>
  );
}
