"""코스튬 피팅 미리보기 — PetSprite와 동일한 합성 수식으로 종×코스튬 그리드 생성.

PetSprite.tsx의 FIT 수치를 여기서 눈으로 튜닝한 뒤 그대로 이식한다.
사용: python costume_preview.py /tmp/costume-grid.png
"""
import sys
from PIL import Image

ROOT = "app/assets/pets"
SIZE = 96
SPECIES = ["hamster", "cat", "dog", "rabbit", "penguin", "chick", "redpanda", "snowman", "sunnydoll"]
COSTUMES = ["straw_hat", "ribbon", "worry_doll", "crown", "halo", "flower_crown", "sprout_pin", "party_hat"]

# 기본 배치 (size 비율, y = 코스튬 상단, 높이는 실제 이미지 비율로) — PetSprite와 동일 키
FIT = {
    "straw_hat": {"w": 0.56, "x": 0.24, "y": -0.10},
    "crown": {"w": 0.34, "x": 0.34, "y": -0.06},
    "ribbon": {"w": 0.24, "x": 0.57, "y": 0.05},
    "worry_doll": {"w": 0.30, "x": 0.63, "y": 0.42},
    "halo": {"w": 0.44, "x": 0.29, "y": -0.22, "behind": True},
    "flower_crown": {"w": 0.50, "x": 0.26, "y": -0.08},
    "sprout_pin": {"w": 0.22, "x": 0.58, "y": 0.02},
    "party_hat": {"w": 0.34, "x": 0.34, "y": -0.26},
}
# 종별 오버라이드 — behind=True면 몸 뒤에 그려 귀·머리카락이 앞으로 나온다
OVERRIDE = {
    "rabbit": {
        "straw_hat": {"w": 0.72, "x": 0.14, "y": 0.08, "behind": True},
        "crown": {"w": 0.32, "x": 0.35, "y": 0.12, "behind": True},
        "ribbon": {"x": 0.63, "y": 0.30},
        "worry_doll": {"w": 0.34, "x": 0.62, "y": 0.48},
        "halo": {"y": -0.18},
        "flower_crown": {"w": 0.46, "x": 0.28, "y": 0.10, "behind": True},
        "sprout_pin": {"x": 0.63, "y": 0.30},
        "party_hat": {"w": 0.32, "x": 0.35, "y": -0.10, "behind": True},
    },
    "penguin": {
        "straw_hat": {"y": -0.13},
        "crown": {"y": -0.08},

        "flower_crown": {"y": -0.04},
        "party_hat": {"y": -0.28},
    },
    "chick": {
        "flower_crown": {"w": 0.50, "x": 0.26, "y": -0.02},
    },
    "redpanda": {
        "flower_crown": {"w": 0.50, "x": 0.26, "y": -0.03},
        "worry_doll": {"w": 0.30, "x": 0.56, "y": 0.42},
    },
    "snowman": {
        "straw_hat": {"w": 0.52, "x": 0.26, "y": -0.13},
        "crown": {"w": 0.32, "x": 0.35, "y": -0.09},
        "worry_doll": {"w": 0.34, "x": 0.62, "y": 0.42},
        "flower_crown": {"w": 0.46, "x": 0.28, "y": -0.11},
        "party_hat": {"w": 0.32, "x": 0.35, "y": -0.28},
    },
    "worrydoll_unused": {
        "straw_hat": {"w": 0.62, "x": 0.19, "y": -0.02, "behind": True},
        "crown": {"w": 0.30, "x": 0.36, "y": 0.00, "behind": True},
        "ribbon": {"x": 0.58, "y": 0.16},
        "worry_doll": {"w": 0.34, "x": 0.62, "y": 0.44},
        "halo": {"y": -0.20},
        "flower_crown": {"w": 0.48, "x": 0.27, "y": -0.02, "behind": True},
        "sprout_pin": {"x": 0.58, "y": 0.16},
        "party_hat": {"w": 0.32, "x": 0.35, "y": -0.14, "behind": True},
    },
}


def fit_for(species, costume):
    f = dict(FIT[costume])
    f.update(OVERRIDE.get(species, {}).get(costume, {}))
    return f


def contain(im, box):
    im = im.copy()
    im.thumbnail((box, box))
    canvas = Image.new("RGBA", (box, box), (0, 0, 0, 0))
    canvas.paste(im, ((box - im.width) // 2, (box - im.height) // 2), im)
    return canvas


def cell(species, costume):
    body = contain(Image.open(f"{ROOT}/{species}-neutral.png"), SIZE)
    f = fit_for(species, costume)
    c = Image.open(f"{ROOT}/costume-{costume}.png")
    w = int(SIZE * f["w"])
    h = int(w * c.height / c.width)
    c = c.resize((w, h))
    x, y = int(SIZE * f["x"]), int(SIZE * f["y"])
    out = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    if f.get("behind"):
        out.paste(c, (x, y), c)
        out.alpha_composite(body)
    else:
        out.alpha_composite(body)
        out.paste(c, (x, y), c)
    return out


def main(out_path):
    pad = 8
    W = len(COSTUMES) * (SIZE + pad) + pad
    H = len(SPECIES) * (SIZE + pad) + pad
    grid = Image.new("RGBA", (W, H), (176, 196, 168, 255))
    for r, sp in enumerate(SPECIES):
        for col, cos in enumerate(COSTUMES):
            tile = cell(sp, cos)
            grid.paste(tile, (pad + col * (SIZE + pad), pad + r * (SIZE + pad)), tile)
    grid.save(out_path)
    print(out_path)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/costume-grid.png")
