/**
 * 숲 씬 — 수채 일러스트 배경 위에 시간대·감정·계절·연출 레이어를 얹는다.
 *
 * 배경은 라스터 1장 (2026-07-14 AI 시안 채택: 좌우 큰 나무 프레임 + 빈 무대).
 * 시간대·계절·감정마다 이미지를 갈지 않는다 — 반투명 틴트와 SVG 레이어로만 표현
 * (에셋 폭발 방지). 나무·잔디·풀꽃은 이제 배경 그림 안에 있다.
 * viewBox 100×100 (stretch) — 하늘(0~55) / 잔디(60~100), 좌우 나무 x0~28·x72~100.
 */
import { Image, StyleSheet, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { timeTheme } from "../lib/theme";

// 숲 테마 (플러스) — 구도가 같아 버튼·폴라로이드 배치가 그대로 맞는다
const BG: Record<string, ReturnType<typeof require>> = {
  default: require("../assets/forest/bg-day.jpg"),
  sakura: require("../assets/forest/bg-sakura.jpg"),
  beach: require("../assets/forest/bg-beach.jpg"),
  snow: require("../assets/forest/bg-snow.jpg"),
};

type Season = "spring" | "summer" | "autumn" | "winter";

function currentSeason(): Season {
  const m = new Date().getMonth() + 1;
  if (m >= 3 && m <= 5) return "spring";
  if (m >= 6 && m <= 8) return "summer";
  if (m >= 9 && m <= 11) return "autumn";
  return "winter";
}

// 시간대 틴트 — 낮 그림 위에 얹어 하루의 리듬을 만든다
const PERIOD_TINT: Record<string, { color: string; opacity: number } | null> = {
  morning: { color: "#FFE9B8", opacity: 0.1 },  // 아침 — 연한 금빛
  day: null,                                     // 낮 — 원화 그대로
  evening: { color: "#E8975A", opacity: 0.2 },  // 저녁 — 노을
  night: { color: "#2E3450", opacity: 0.46 },   // 밤 — 남색 (별이 뜬다)
};

export default function ForestScene({
  t,
  mood = "neutral",
  arc = null,
  birthday = false,
  theme = "default",
}: {
  t: ReturnType<typeof timeTheme>;
  mood?: string;
  arc?: "recovering" | null;
  birthday?: boolean; // 생일 당일 — 나무 사이 가랜드
  theme?: string;     // 숲 테마 (플러스)
}) {
  const season = currentSeason();
  const gloomy = mood === "negative_low";
  const tense = mood === "negative_high";
  const calm = mood === "positive_low";
  const recovering = arc === "recovering"; // 힘든 시기를 지나 올라오는 중 — 새싹으로 응원
  const tint = PERIOD_TINT[t.period] ?? null;

  return (
    <View style={StyleSheet.absoluteFill}>
      <Image source={BG[theme] ?? BG.default} style={s.bg} resizeMode="cover" />
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        {/* 시간대 틴트 */}
        {tint && (
          <Rect x={0} y={0} width={100} height={100} fill={tint.color} opacity={tint.opacity} />
        )}

        {/* 밤 — 별 */}
        {t.night && (
          <G fill="#FFF6D8">
            <Circle cx={38} cy={7} r={0.5} opacity={0.9} />
            <Circle cx={50} cy={12} r={0.38} opacity={0.7} />
            <Circle cx={61} cy={6} r={0.45} opacity={0.85} />
            <Circle cx={44} cy={19} r={0.32} opacity={0.6} />
            <Circle cx={56} cy={24} r={0.4} opacity={0.75} />
            <Circle cx={33} cy={15} r={0.35} opacity={0.65} />
            <Circle cx={67} cy={17} r={0.3} opacity={0.6} />
          </G>
        )}

        {/* 가라앉은 날 — 화면이 살짝 흐려진다 */}
        {gloomy && <Rect x={0} y={0} width={100} height={100} fill="#7A8699" opacity={0.16} />}

        {/* 긴장한 날 — 공기가 달라진 옅은 틴트 (움직이는 바람은 WindLayer가 담당) */}
        {tense && <Rect x={0} y={0} width={100} height={100} fill="#C9BFA8" opacity={0.1} />}

        {/* 평온한 날 — 하늘을 가로지르는 넓은 무지개 (은은하게 나무를 스친다) */}
        {calm && !t.night && (
          <>
            <G fill="none" opacity={0.42}>
              {[
                ["#F2A9B8", 28.0],
                ["#F5C98E", 26.1],
                ["#F5E39A", 24.2],
                ["#A8D8B9", 22.3],
                ["#A9CBEA", 20.4],
                ["#C9B8E8", 18.5],
              ].map(([c, ry], i) => (
                <Path
                  key={i}
                  d={`M-14,60 A64,${ry} 0 0,1 114,60`}
                  stroke={String(c)}
                  strokeWidth={2.1}
                />
              ))}
            </G>
            <G fill="#ffffff" opacity={0.75}>
              <Ellipse cx={5} cy={45} rx={6.5} ry={2.6} />
              <Ellipse cx={10.5} cy={43.4} rx={4.6} ry={2.1} />
              <Ellipse cx={94} cy={43.5} rx={6.5} ry={2.6} />
              <Ellipse cx={89} cy={42} rx={4.4} ry={2} />
            </G>
          </>
        )}

        {/* 🎂 생일 가랜드 — 두 나무 사이, 하루만 */}
        {birthday && (
          <G>
            <Path d="M16,28 Q50,40 84,26" stroke="#8A6A4E" strokeWidth={0.5} fill="none" />
            {[
              [24, 31.4, "#F2A9B8"], [33, 33.8, "#F5D76E"], [42, 35.4, "#8FBF7E"],
              [50, 36, "#F2A9B8"], [59, 35, "#9DC6DE"], [68, 33.2, "#F5D76E"],
              [77, 30.6, "#F2A9B8"],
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
            <Ellipse cx={32} cy={30} rx={1} ry={0.55} transform="rotate(28 32 30)" />
            <Ellipse cx={45} cy={22} rx={0.9} ry={0.5} transform="rotate(-18 45 22)" />
            <Ellipse cx={60} cy={35} rx={1} ry={0.55} transform="rotate(40 60 35)" />
            <Ellipse cx={70} cy={26} rx={0.85} ry={0.5} transform="rotate(-30 70 26)" />
            <Ellipse cx={40} cy={44} rx={0.9} ry={0.5} transform="rotate(15 40 44)" />
          </G>
        )}
        {season === "autumn" && (
          <G fill="#D98E4A" opacity={0.9}>
            <Ellipse cx={34} cy={34} rx={1.1} ry={0.6} transform="rotate(30 34 34)" />
            <Ellipse cx={55} cy={27} rx={1} ry={0.55} transform="rotate(-25 55 27)" />
            <Ellipse cx={68} cy={38} rx={1.1} ry={0.6} transform="rotate(45 68 38)" />
            <Ellipse cx={45} cy={46} rx={0.95} ry={0.5} transform="rotate(10 45 46)" />
          </G>
        )}
        {season === "winter" && (
          <G fill="#ffffff" opacity={0.95}>
            <Circle cx={30} cy={24} r={0.7} /><Circle cx={42} cy={16} r={0.55} />
            <Circle cx={55} cy={28} r={0.65} /><Circle cx={66} cy={19} r={0.55} />
            <Circle cx={76} cy={33} r={0.6} /><Circle cx={36} cy={40} r={0.5} />
            <Circle cx={62} cy={44} r={0.55} />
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
    </View>
  );
}

const s = StyleSheet.create({
  bg: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
});
