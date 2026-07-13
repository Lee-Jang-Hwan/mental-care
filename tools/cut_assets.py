"""스프라이트 시트 컷팅 — 흰 배경 AI 시안을 개별 투명 PNG로 분리.

방식: 테두리에서 근백색 BFS 플러드필로 배경 마스크 → 전경 연결요소 라벨링 →
가까운 박스 병합(더듬이·불똥 등 분리 파트) → 크롭 + 알파(배경 0, 가장자리
근백색은 부드럽게) → 번호 PNG 저장 + 컨택트 시트.

사용: python cut_assets.py <sheet.jpg> <outdir> [prefix] [tol]
이름 매핑은 눈으로 확인 후 별도 rename (레이아웃 순서가 시안마다 달라서).
tol: 근백색 판정 임계 (기본 233 — 글로우 있는 시안은 247로 올려 후광 보존).
"""
import sys
from collections import deque
from pathlib import Path

from PIL import Image

TOL = 233          # 근백색 판정 (min channel)
MERGE_GAP = 28     # 이 거리 안의 박스는 한 오브젝트로 병합
MIN_AREA = 700     # 노이즈 컴포넌트 버림


def near_white(p):
    return p[0] > TOL and p[1] > TOL and p[2] > TOL - 5


def main(sheet, outdir, prefix="obj", tol=None):
    global TOL
    if tol:
        TOL = int(tol)
    im = Image.open(sheet).convert("RGB")
    W, H = im.size
    px = im.load()

    # ① 배경 마스크 — 테두리에서 이어진 근백색만 배경 (그림 속 흰색은 보존)
    bg = bytearray(W * H)
    dq = deque()
    for x in range(W):
        for y in (0, H - 1):
            if near_white(px[x, y]) and not bg[y * W + x]:
                bg[y * W + x] = 1
                dq.append((x, y))
    for y in range(H):
        for x in (0, W - 1):
            if near_white(px[x, y]) and not bg[y * W + x]:
                bg[y * W + x] = 1
                dq.append((x, y))
    while dq:
        x, y = dq.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < W and 0 <= ny < H and not bg[ny * W + nx] and near_white(px[nx, ny]):
                bg[ny * W + nx] = 1
                dq.append((nx, ny))

    # ② 전경 연결요소 → 바운딩 박스
    seen = bytearray(W * H)
    boxes = []
    for y0 in range(H):
        for x0 in range(W):
            i = y0 * W + x0
            if bg[i] or seen[i]:
                continue
            q = deque([(x0, y0)])
            seen[i] = 1
            minx = maxx = x0
            miny = maxy = y0
            area = 0
            while q:
                x, y = q.popleft()
                area += 1
                minx, maxx = min(minx, x), max(maxx, x)
                miny, maxy = min(miny, y), max(maxy, y)
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    j = ny * W + nx
                    if 0 <= nx < W and 0 <= ny < H and not bg[j] and not seen[j]:
                        seen[j] = 1
                        q.append((nx, ny))
            if area >= MIN_AREA:
                boxes.append([minx, miny, maxx, maxy])

    # ③ 근접 박스 병합
    def close(a, b):
        return not (
            a[2] + MERGE_GAP < b[0] or b[2] + MERGE_GAP < a[0]
            or a[3] + MERGE_GAP < b[1] or b[3] + MERGE_GAP < a[1]
        )

    merged = True
    while merged:
        merged = False
        out = []
        while boxes:
            a = boxes.pop()
            for b in boxes:
                if close(a, b):
                    b[0] = min(a[0], b[0]); b[1] = min(a[1], b[1])
                    b[2] = max(a[2], b[2]); b[3] = max(a[3], b[3])
                    merged = True
                    break
            else:
                out.append(a)
        boxes = out

    # 읽기 순서 정렬 (행 우선 — 행 판정은 세로 중심 80px 버킷)
    boxes.sort(key=lambda b: ((b[1] + b[3]) // 2 // 160, b[0]))

    # ④ 크롭 + 알파
    outdir = Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    pad = 4
    for n, (x1, y1, x2, y2) in enumerate(boxes, 1):
        x1, y1 = max(0, x1 - pad), max(0, y1 - pad)
        x2, y2 = min(W - 1, x2 + pad), min(H - 1, y2 + pad)
        w, h = x2 - x1 + 1, y2 - y1 + 1
        crop = Image.new("RGBA", (w, h))
        cp = crop.load()
        for y in range(y1, y2 + 1):
            for x in range(x1, x2 + 1):
                r, g, b = px[x, y]
                if bg[y * W + x]:
                    cp[x - x1, y - y1] = (r, g, b, 0)
                else:
                    # 배경에 붙은 근백색 가장자리는 부드럽게
                    edge = any(
                        0 <= nx < W and 0 <= ny < H and bg[ny * W + nx]
                        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1))
                    )
                    a = 255
                    mn = min(r, g, b)
                    if edge and mn > 212:
                        a = max(40, min(255, int(255 * (250 - mn) / 38)))
                    cp[x - x1, y - y1] = (r, g, b, a)
        crop.save(outdir / f"{prefix}-{n:02d}.png")
        print(f"{prefix}-{n:02d}.png  {w}x{h}")

    # ⑤ 컨택트 시트 (확인용)
    cell = 170
    cols = 6
    rows = (len(boxes) + cols - 1) // cols
    sheet_im = Image.new("RGBA", (cols * cell, rows * cell), (180, 200, 170, 255))
    for n in range(len(boxes)):
        t = Image.open(outdir / f"{prefix}-{n+1:02d}.png")
        t.thumbnail((cell - 14, cell - 14))
        sheet_im.paste(t, ((n % cols) * cell + 7, (n // cols) * cell + 7), t)
    sheet_im.save(outdir / f"{prefix}-contact.png")
    print(f"→ {outdir}/{prefix}-contact.png (초록 배경 컨택트 시트)")


if __name__ == "__main__":
    main(
        sys.argv[1], sys.argv[2],
        sys.argv[3] if len(sys.argv) > 3 else "obj",
        sys.argv[4] if len(sys.argv) > 4 else None,
    )
