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
import { TreeLeft, TreeRight } from "./Tree";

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

export default function ForestScene({
  t,
  mood = "neutral",
  arc = null,
  birthday = false,
}: {
  t: ReturnType<typeof timeTheme>;
  mood?: string;
  arc?: "recovering" | null;
  birthday?: boolean; // 생일 당일 — 나무 사이 가랜드
}) {
  const season = currentSeason();
  const treeColor = SEASON_TREE[season] ?? t.treeNear;
  const gloomy = mood === "negative_low";
  const tense = mood === "negative_high";
  const bright = mood === "positive_high";
  const calm = mood === "positive_low";
  const recovering = arc === "recovering"; // 힘든 시기를 지나 올라오는 중 — 새싹으로 응원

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



      {/* 긴장한 날 — 바람결 */}
      {tense && (
        <G stroke="#ffffff" strokeWidth={0.45} strokeLinecap="round" fill="none" opacity={0.5}>
          <Path d="M14,24 Q22,21 30,24 Q36,26 42,23" />
          <Path d="M55,32 Q63,29 71,32 Q77,34 84,31" />
          <Path d="M30,44 Q38,41 46,44" />
        </G>
      )}


      {/* 평온한 날 — 하늘을 가로지르는 넓은 무지개 (나무·먼 숲 뒤로 지나간다).
          화면이 세로로 늘어나는 viewBox(stretch)라 원 대신 납작한 타원 호를 쓴다 —
          양끝은 화면 밖(-14, 114)에서 시작해 억지로 좁힌 느낌 없이 자연스럽다. */}
      {calm && !t.night && (
        <>
          <G fill="none" opacity={0.5}>
            {[
              ["#F2A9B8", 28.0], // 연분홍
              ["#F5C98E", 26.1], // 살구
              ["#F5E39A", 24.2], // 연노랑
              ["#A8D8B9", 22.3], // 연녹
              ["#A9CBEA", 20.4], // 하늘
              ["#C9B8E8", 18.5], // 연보라
            ].map(([c, ry], i) => (
              <Path
                key={i}
                d={`M-14,60 A64,${ry} 0 0,1 114,60`}
                stroke={String(c)}
                strokeWidth={2.1}
              />
            ))}
          </G>
          {/* 무지개 발치의 뭉게구름 — 양끝을 부드럽게 받친다 */}
          <G fill="#ffffff" opacity={0.8}>
            <Ellipse cx={5} cy={45} rx={6.5} ry={2.6} />
            <Ellipse cx={10.5} cy={43.4} rx={4.6} ry={2.1} />
            <Ellipse cx={94} cy={43.5} rx={6.5} ry={2.6} />
            <Ellipse cx={89} cy={42} rx={4.4} ry={2} />
          </G>
        </>
      )}

      {/* 먼 숲 라인 */}
      <Path
        d="M0,62 Q6,50 13,58 Q19,46 27,56 Q33,48 40,57 Q48,45 56,56 Q62,48 70,57 Q78,46 86,56 Q92,50 100,60 L100,72 L0,72 Z"
        fill={t.treeFar}
        opacity={0.75}
      />

      {/* 좌우 큰 나무 */}
      <TreeLeft canopy={treeColor} trunk={t.trunk} night={t.night} />
      <TreeRight canopy={treeColor} trunk={t.trunk} night={t.night} />

      {/* 🎂 생일 가랜드 — 두 나무 사이, 하루만 */}
      {birthday && (
        <G>
          <Path d="M14,30 Q50,42 86,28" stroke="#8A6A4E" strokeWidth={0.5} fill="none" />
          {[
            [22, 33.2, "#F2A9B8"], [31, 35.6, "#F5D76E"], [40, 37.2, "#8FBF7E"],
            [50, 37.9, "#F2A9B8"], [60, 37.1, "#9DC6DE"], [69, 35.3, "#F5D76E"],
            [78, 32.6, "#F2A9B8"],
          ].map(([x, y, c], i) => (
            <Path
              key={i}
              d={`M${Number(x) - 2},${y} L${Number(x) + 2},${y} L${x},${Number(y) + 3.4} Z`}
              fill={String(c)}
            />
          ))}
        </G>
      )}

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

      {/* 회복 궤적 — 힘든 시기를 지나 올라오는 중이면 새싹이 돋는다 (희망 편향) */}
      {recovering &&
        [
          [33, 84, 1.1], [47, 90, 1.0], [58, 86, 1.2], [68, 92, 1.0], [78, 85, 1.1],
        ].map(([x, y, sc], i) => (
          <G key={i} transform={`translate(${x},${y}) scale(${sc})`}>
            <Path d="M0,0 Q-0.5,-3 -0.2,-5.4" stroke="#4E7C3A" strokeWidth={0.7} fill="none" strokeLinecap="round" />
            <Path d="M-0.2,-4.6 C-2.4,-5.2 -3.6,-6.8 -3.2,-8.4 C-1.6,-7.9 -0.6,-6.4 -0.2,-4.6 Z" fill="#8CC152" />
            <Path d="M0,-3.4 C2.2,-3.9 3.5,-5.4 3.2,-7 C1.6,-6.6 0.5,-5.2 0,-3.4 Z" fill="#9BCF5E" />
          </G>
        ))}

    </Svg>
  );
}
