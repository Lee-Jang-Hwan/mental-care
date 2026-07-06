/**
 * 숲 씬 — 홈의 풀스크린 배경. 시간대·계절·감정에 따라 살아 움직인다 (한방 B: 살아있는 숲).
 *  - 시간대: 하늘·나무·잔디 색 (기존)
 *  - 계절: 봄 벚꽃잎 / 여름 나비 / 가을 낙엽·단풍 / 겨울 눈
 *  - 감정(mood=사분면): 가라앉음=비구름·빗줄기 / 긴장=바람결 / 활기=반짝임 / 평온=무지개빛
 *  - 장식(items): 도토리로 산 들꽃·버섯·랜턴·연못
 * viewBox 100×100 (stretch) — 하늘(0~62) / 먼 숲(48~66) / 좌우 큰 나무 / 잔디(62~100)
 */
import { StyleSheet } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { timeTheme } from "../lib/theme";

type Season = "spring" | "summer" | "autumn" | "winter";

function currentSeason(): Season {
  const m = new Date().getMonth() + 1;
  if (m >= 3 && m <= 5) return "spring";
  if (m >= 6 && m <= 8) return "summer";
  if (m >= 9 && m <= 11) return "autumn";
  return "winter";
}

// 계절별 나무 관 색 오버라이드 (없으면 시간대 색 그대로)
const SEASON_TREE: Partial<Record<Season, string>> = {
  spring: "#F4C7D4", // 벚꽃빛
  autumn: "#E0955A", // 단풍빛
};

// 장식 슬롯 — 같은 타입 n번째가 놓일 위치 (잔디 위, 펫 동선 피해서)
// 오브젝트(텃밭 좌하단·모닥불 중앙하단·게시판 좌측·우체통 우측)를 피해 배치
const DECOR_SLOTS: Record<string, { x: number; y: number }[]> = {
  flower: [
    { x: 30, y: 88 }, { x: 76, y: 85 }, { x: 42, y: 95 }, { x: 24, y: 79 },
  ],
  mushroom: [{ x: 35, y: 91 }, { x: 70, y: 95 }, { x: 80, y: 90 }],
  lantern: [{ x: 22, y: 74 }, { x: 78, y: 76 }],
  pond: [{ x: 63, y: 90 }],
};

function Decor({ type, x, y, night }: { type: string; x: number; y: number; night: boolean }) {
  switch (type) {
    case "flower":
      return (
        <G>
          <Path d={`M${x},${y} Q${x + 0.3},${y - 2.4} ${x + 0.8},${y - 3}`} stroke="#5E8C4A" strokeWidth={0.5} fill="none" />
          <Circle cx={x + 0.9} cy={y - 3.4} r={1.15} fill="#F2A9B8" />
          <Circle cx={x + 0.9} cy={y - 3.4} r={0.45} fill="#F5D76E" />
        </G>
      );
    case "mushroom":
      return (
        <G>
          <Rect x={x - 0.7} y={y - 1.8} width={1.4} height={1.9} rx={0.5} fill="#F3E4C8" />
          <Path d={`M${x - 2},${y - 1.6} Q${x},${y - 4.6} ${x + 2},${y - 1.6} Z`} fill="#D96A5B" />
          <Circle cx={x - 0.7} cy={y - 2.6} r={0.32} fill="#ffffff" opacity={0.9} />
          <Circle cx={x + 0.8} cy={y - 3} r={0.26} fill="#ffffff" opacity={0.9} />
        </G>
      );
    case "lantern":
      return (
        <G>
          <Rect x={x - 0.25} y={y - 7} width={0.5} height={7} fill="#8A6A4E" />
          <Rect x={x - 1.5} y={y - 9.6} width={3} height={3.2} rx={0.8} fill={night ? "#FFD98A" : "#F3E4C8"} stroke="#8A6A4E" strokeWidth={0.4} opacity={0.95} />
          {night && <Circle cx={x} cy={y - 8} r={3.4} fill="#FFD98A" opacity={0.18} />}
        </G>
      );
    case "pond":
      return (
        <G>
          <Ellipse cx={x} cy={y} rx={8} ry={2.6} fill="#9DC6DE" opacity={0.9} />
          <Ellipse cx={x} cy={y} rx={8} ry={2.6} fill="none" stroke="#7FA8C4" strokeWidth={0.4} />
          <Ellipse cx={x - 2.5} cy={y - 0.5} rx={2.2} ry={0.6} fill="#ffffff" opacity={0.5} />
          <Circle cx={x + 4.4} cy={y - 1.2} r={0.9} fill="#F2A9B8" opacity={0.9} />
        </G>
      );
    default:
      return null;
  }
}

export default function ForestScene({
  t,
  mood = "neutral",
  items = [],
}: {
  t: ReturnType<typeof timeTheme>;
  mood?: string;
  items?: string[];
}) {
  const season = currentSeason();
  const treeColor = SEASON_TREE[season] ?? t.treeNear;
  const gloomy = mood === "negative_low";
  const tense = mood === "negative_high";
  const bright = mood === "positive_high";
  const calm = mood === "positive_low";

  // 타입별로 몇 번째인지 세어 슬롯 배정
  const counts: Record<string, number> = {};
  const placed = items
    .map((type) => {
      const idx = counts[type] ?? 0;
      counts[type] = idx + 1;
      const slot = DECOR_SLOTS[type]?.[idx];
      return slot ? { type, ...slot } : null;
    })
    .filter(Boolean) as { type: string; x: number; y: number }[];

  return (
    <Svg
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={t.skyTop} />
          <Stop offset="1" stopColor={t.skyBottom} />
        </LinearGradient>
        <LinearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={t.grass} />
          <Stop offset="1" stopColor={t.grassDark} />
        </LinearGradient>
      </Defs>

      {/* 하늘 */}
      <Rect x={0} y={0} width={100} height={70} fill="url(#sky)" />
      {/* 가라앉은 날 — 하늘이 살짝 흐려진다 */}
      {gloomy && <Rect x={0} y={0} width={100} height={70} fill="#7A8699" opacity={0.22} />}

      {/* 밤하늘 별 / 낮 구름 */}
      {t.night ? (
        <G>
          <Circle cx={18} cy={12} r={0.7} fill="#EDEAF7" opacity={0.9} />
          <Circle cx={34} cy={7} r={0.5} fill="#EDEAF7" opacity={0.7} />
          <Circle cx={55} cy={14} r={0.6} fill="#EDEAF7" opacity={0.8} />
          <Circle cx={74} cy={6} r={0.5} fill="#EDEAF7" opacity={0.7} />
          <Circle cx={87} cy={16} r={0.7} fill="#EDEAF7" opacity={0.9} />
          <Circle cx={63} cy={24} r={0.4} fill="#EDEAF7" opacity={0.6} />
          {/* 반딧불 — 중앙 여백에 은은하게 */}
          <Circle cx={40} cy={56} r={1.6} fill="#D9F0A0" opacity={0.16} />
          <Circle cx={40} cy={56} r={0.6} fill="#EAF7C0" opacity={0.9} />
          <Circle cx={58} cy={50} r={1.4} fill="#D9F0A0" opacity={0.14} />
          <Circle cx={58} cy={50} r={0.5} fill="#EAF7C0" opacity={0.8} />
          <Circle cx={48} cy={62} r={1.2} fill="#D9F0A0" opacity={0.12} />
          <Circle cx={48} cy={62} r={0.45} fill="#EAF7C0" opacity={0.7} />
        </G>
      ) : (
        <G opacity={0.85}>
          <Ellipse cx={24} cy={13} rx={9} ry={3.2} fill={gloomy ? "#B9C0CC" : "#ffffff"} opacity={0.8} />
          <Ellipse cx={30} cy={11} rx={6} ry={2.6} fill={gloomy ? "#B9C0CC" : "#ffffff"} opacity={0.7} />
          <Ellipse cx={72} cy={20} rx={8} ry={2.8} fill={gloomy ? "#B9C0CC" : "#ffffff"} opacity={0.6} />
        </G>
      )}

      {/* 가라앉은 날 — 보슬비 (확실히 보이게) */}
      {gloomy && (
        <G>
          {/* 비구름 */}
          <Ellipse cx={38} cy={16} rx={13} ry={4.4} fill="#93A0B5" opacity={0.75} />
          <Ellipse cx={48} cy={13} rx={9} ry={3.6} fill="#9AA7BA" opacity={0.7} />
          <Ellipse cx={64} cy={18} rx={11} ry={4} fill="#93A0B5" opacity={0.65} />
          <G stroke="#5E7A9E" strokeWidth={0.55} strokeLinecap="round" opacity={0.8}>
            <Path d="M20,26 L18.5,32" /><Path d="M31,22 L29.5,28" /><Path d="M44,28 L42.5,34" />
            <Path d="M58,23 L56.5,29" /><Path d="M70,29 L68.5,35" /><Path d="M83,25 L81.5,31" />
            <Path d="M26,38 L24.5,44" /><Path d="M52,40 L50.5,46" /><Path d="M76,41 L74.5,47" />
            <Path d="M14,44 L12.5,50" /><Path d="M38,48 L36.5,54" /><Path d="M64,50 L62.5,56" />
            <Path d="M88,46 L86.5,52" /><Path d="M46,15 L44.5,21" /><Path d="M75,13 L73.5,19" />
          </G>
        </G>
      )}

      {/* 긴장한 날 — 바람결 */}
      {tense && (
        <G stroke="#ffffff" strokeWidth={0.45} strokeLinecap="round" fill="none" opacity={0.5}>
          <Path d="M14,24 Q22,21 30,24 Q36,26 42,23" />
          <Path d="M55,32 Q63,29 71,32 Q77,34 84,31" />
          <Path d="M30,44 Q38,41 46,44" />
        </G>
      )}

      {/* 활기찬 날 — 반짝임 */}
      {bright && !t.night && (
        <G fill="#FFE9A8" opacity={0.9}>
          <Path d="M25,22 l0.7,1.6 1.6,0.7 -1.6,0.7 -0.7,1.6 -0.7,-1.6 -1.6,-0.7 1.6,-0.7 Z" />
          <Path d="M66,15 l0.6,1.4 1.4,0.6 -1.4,0.6 -0.6,1.4 -0.6,-1.4 -1.4,-0.6 1.4,-0.6 Z" />
          <Path d="M84,30 l0.5,1.2 1.2,0.5 -1.2,0.5 -0.5,1.2 -0.5,-1.2 -1.2,-0.5 1.2,-0.5 Z" />
        </G>
      )}

      {/* 평온한 날 — 은은한 무지개 */}
      {calm && !t.night && (
        <G fill="none" opacity={0.55}>
          <Path d="M26,46 A26,26 0 0,1 78,46" stroke="#F2A9B8" strokeWidth={2.2} />
          <Path d="M28.5,46 A23.5,23.5 0 0,1 75.5,46" stroke="#F5D76E" strokeWidth={2.2} />
          <Path d="M31,46 A21,21 0 0,1 73,46" stroke="#A8D8B9" strokeWidth={2.2} />
        </G>
      )}

      {/* 먼 숲 라인 */}
      <Path
        d="M0,62 Q6,50 13,58 Q19,46 27,56 Q33,48 40,57 Q48,45 56,56 Q62,48 70,57 Q78,46 86,56 Q92,50 100,60 L100,72 L0,72 Z"
        fill={t.treeFar}
        opacity={0.75}
      />

      {/* 왼쪽 큰 나무 */}
      <Rect x={7} y={42} width={4.5} height={26} rx={2} fill={t.trunk} />
      <Circle cx={9} cy={34} r={13} fill={treeColor} />
      <Circle cx={17} cy={40} r={9} fill={treeColor} opacity={0.92} />
      <Circle cx={2} cy={41} r={8} fill={treeColor} opacity={0.92} />

      {/* 오른쪽 큰 나무 */}
      <Rect x={88} y={40} width={4.8} height={28} rx={2} fill={t.trunk} />
      <Circle cx={90} cy={31} r={14} fill={treeColor} />
      <Circle cx={81} cy={38} r={9} fill={treeColor} opacity={0.92} />
      <Circle cx={98} cy={39} r={9} fill={treeColor} opacity={0.92} />

      {/* 계절 하늘 요소 — 봄 꽃잎 / 가을 낙엽 / 겨울 눈 */}
      {season === "spring" && (
        <G fill="#F4C7D4" opacity={0.9}>
          <Ellipse cx={28} cy={30} rx={1} ry={0.55} transform="rotate(28 28 30)" />
          <Ellipse cx={45} cy={22} rx={0.9} ry={0.5} transform="rotate(-18 45 22)" />
          <Ellipse cx={62} cy={35} rx={1} ry={0.55} transform="rotate(40 62 35)" />
          <Ellipse cx={76} cy={26} rx={0.85} ry={0.5} transform="rotate(-30 76 26)" />
          <Ellipse cx={38} cy={44} rx={0.9} ry={0.5} transform="rotate(15 38 44)" />
        </G>
      )}
      {season === "autumn" && (
        <G fill="#D98E4A" opacity={0.9}>
          <Ellipse cx={30} cy={34} rx={1.1} ry={0.6} transform="rotate(30 30 34)" />
          <Ellipse cx={57} cy={27} rx={1} ry={0.55} transform="rotate(-25 57 27)" />
          <Ellipse cx={73} cy={38} rx={1.1} ry={0.6} transform="rotate(45 73 38)" />
          <Ellipse cx={44} cy={46} rx={0.95} ry={0.5} transform="rotate(10 44 46)" />
        </G>
      )}
      {season === "winter" && (
        <G fill="#ffffff" opacity={0.95}>
          <Circle cx={22} cy={24} r={0.7} /><Circle cx={40} cy={16} r={0.55} />
          <Circle cx={57} cy={28} r={0.65} /><Circle cx={73} cy={19} r={0.55} />
          <Circle cx={86} cy={33} r={0.6} /><Circle cx={33} cy={40} r={0.5} />
          <Circle cx={65} cy={44} r={0.55} />
        </G>
      )}
      {season === "summer" && !t.night && (
        <G>
          {/* 나비 두 마리 — 잘 보이게 큼직하게 */}
          <G>
            <Ellipse cx={30} cy={34} rx={2.4} ry={1.4} transform="rotate(-30 30 34)" fill="#F5D76E" />
            <Ellipse cx={33.2} cy={33.4} rx={2.4} ry={1.4} transform="rotate(30 33.2 33.4)" fill="#F2A9B8" />
            <Ellipse cx={31.6} cy={34} rx={0.55} ry={1.5} fill="#8A6A4E" />
          </G>
          <G opacity={0.85}>
            <Ellipse cx={66} cy={44} rx={1.8} ry={1} transform="rotate(-25 66 44)" fill="#B9DCF2" />
            <Ellipse cx={68.4} cy={43.6} rx={1.8} ry={1} transform="rotate(25 68.4 43.6)" fill="#F2A9B8" />
            <Ellipse cx={67.2} cy={44} rx={0.45} ry={1.1} fill="#8A6A4E" />
          </G>
        </G>
      )}

      {/* 잔디 언덕 */}
      <Path d="M0,66 Q25,60 50,64 Q75,68 100,63 L100,100 L0,100 Z" fill="url(#grass)" />
      {/* 겨울 — 눈 쌓인 잔디 */}
      {season === "winter" && (
        <Path d="M0,66 Q25,60 50,64 Q75,68 100,63 L100,74 Q75,78 50,74 Q25,70 0,76 Z" fill="#ffffff" opacity={0.5} />
      )}

      {/* 잔디 디테일 — 풀 몇 포기와 밝은 자리 */}
      <Ellipse cx={50} cy={88} rx={26} ry={7} fill="#ffffff" opacity={t.night ? 0.05 : 0.14} />
      <G stroke={t.grassDark} strokeWidth={0.7} strokeLinecap="round" opacity={0.8}>
        <Path d="M20,80 Q20.5,77 21.5,76" fill="none" />
        <Path d="M22,80 Q22.5,77.5 24,77" fill="none" />
        <Path d="M76,84 Q76.5,81 77.5,80" fill="none" />
        <Path d="M78,84 Q78.5,81.5 80,81" fill="none" />
        <Path d="M35,92 Q35.5,89 36.5,88" fill="none" />
        <Path d="M64,93 Q64.5,90 65.5,89" fill="none" />
      </G>
      {/* 꽃 (낮에만) */}
      {!t.night && (
        <G>
          <Circle cx={27} cy={83} r={1.1} fill="#F2A9B8" />
          <Circle cx={71} cy={87} r={1.1} fill="#F5D76E" />
        </G>
      )}

      {/* 도토리로 산 장식들 */}
      {placed.map((d, i) => (
        <Decor key={`${d.type}-${i}`} type={d.type} x={d.x} y={d.y} night={t.night} />
      ))}
    </Svg>
  );
}
