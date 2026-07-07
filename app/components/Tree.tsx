/**
 * 좌우 큰 나무 — 한 그루씩 따로 그린 단독 SVG (숲 씬 좌표 0~100 기준).
 *
 * 폰에서는 씬이 세로로 ~2배 늘어나므로(preserveAspectRatio none),
 * 잎 뭉치는 납작한 타원으로 그려 화면에서 둥글게 보이게 한다.
 * 그늘은 실루엣을 -1,-2.2만큼 어긋나게 겹쳐 만든 가장자리 음영(rim shade)이라
 * 계절·시간대로 관 색이 바뀌어도 원 경계선 없이 자연스럽다.
 */
import { ClipPath, Defs, Ellipse, G, Path, Rect } from "react-native-svg";

type Lobe = readonly [cx: number, cy: number, rx: number, ry: number];

function Lobes({ lobes, fill }: { lobes: readonly Lobe[]; fill?: string }) {
  return (
    <>
      {lobes.map(([cx, cy, rx, ry], i) => (
        <Ellipse key={i} cx={cx} cy={cy} rx={rx} ry={ry} fill={fill} />
      ))}
    </>
  );
}

/** 관 공통 마감 — 실루엣 채움 + 가장자리 음영 + 반짝이는 잎 */
function Canopy({
  id,
  lobes,
  glints,
  canopy,
  night,
}: {
  id: string;
  lobes: readonly Lobe[];
  glints: readonly (readonly [x: number, y: number])[];
  canopy: string;
  night: boolean;
}) {
  return (
    <>
      <Defs>
        <ClipPath id={id}>
          <Lobes lobes={lobes} />
        </ClipPath>
      </Defs>
      <Lobes lobes={lobes} fill={canopy} />
      <G clipPath={`url(#${id})`}>
        <Rect x={-20} y={0} width={140} height={70} fill="#000000" opacity={night ? 0.12 : 0.09} />
        <G transform="translate(-1, -2.2)">
          <Lobes lobes={lobes} fill={canopy} />
        </G>
        <G fill="#ffffff" opacity={night ? 0.1 : 0.24}>
          {glints.map(([x, y], i) => (
            <Ellipse key={i} cx={x} cy={y} rx={0.95} ry={0.55} />
          ))}
        </G>
      </G>
    </>
  );
}

/** 왼쪽 나무 — 둥글고 낮게 퍼진 관 */
const LEFT_LOBES: readonly Lobe[] = [
  [9, 37, 13, 10],
  [2, 43.5, 8, 6],
  [17, 43, 8.5, 6.5],
  [9, 45, 9, 5.5],
  [7, 29.5, 8.5, 6],
];

export function TreeLeft({
  canopy,
  trunk,
  night = false,
}: {
  canopy: string;
  trunk: string;
  night?: boolean;
}) {
  return (
    <G>
      <Path
        d="M6.7,69 C7.1,65.5 7.3,62 7.4,58 C7.5,54.5 7.55,51 7.6,47
           L11.4,47 C11.45,51 11.5,54.5 11.6,58 C11.7,62 11.9,65.5 12.3,69 Z"
        fill={trunk}
      />
      <Path
        d="M10.4,47 C10.5,52 10.6,57 10.8,61 C10.9,64.5 11.1,67 11.6,69
           L10.4,69 C10.1,65 9.9,61 9.8,56 C9.75,52 9.7,49 9.7,47 Z"
        fill="#000000"
        opacity={0.1}
      />
      <Canopy
        id="canopy-left"
        lobes={LEFT_LOBES}
        glints={[[13, 33], [4, 36.5], [9, 41], [6.5, 28.5]]}
        canopy={canopy}
        night={night}
      />
    </G>
  );
}

/** 오른쪽 나무 — 조금 더 크고 위로 봉긋한 관 */
const RIGHT_LOBES: readonly Lobe[] = [
  [90, 34, 13.5, 10.5],
  [97.5, 41.5, 8.5, 6.5],
  [81.5, 41, 8, 6],
  [90, 43, 9.5, 5.5],
  [93, 26.5, 8, 5.5],
];

export function TreeRight({
  canopy,
  trunk,
  night = false,
}: {
  canopy: string;
  trunk: string;
  night?: boolean;
}) {
  return (
    <G>
      <Path
        d="M87.6,69 C88,65.5 88.2,62 88.3,58 C88.4,54 88.45,50 88.5,45
           L92.5,45 C92.55,50 92.6,54 92.7,58 C92.8,62 93,65.5 93.4,69 Z"
        fill={trunk}
      />
      <Path
        d="M91.4,45 C91.5,51 91.6,56 91.8,60.5 C91.9,64 92.1,67 92.6,69
           L91.4,69 C91.1,65 90.9,61 90.8,56 C90.75,52 90.7,48 90.7,45 Z"
        fill="#000000"
        opacity={0.1}
      />
      <Canopy
        id="canopy-right"
        lobes={RIGHT_LOBES}
        glints={[[87, 30], [95.5, 34], [90.5, 38.5], [93, 25.5]]}
        canopy={canopy}
        night={night}
      />
    </G>
  );
}
