"""PT 추출 JSON → 편집 가능한 PPTX 조립.

사용: backend/.venv/bin/python tools/pt_pptx.py <extract_dir> <out.pptx>
1280x720px 슬라이드를 96dpi(1px = 9525EMU)로 그대로 매핑한다.
"""
import glob
import json
import sys

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

PX = 9525  # EMU per px @96dpi
FONT = "Pretendard"
ALIGN = {"left": PP_ALIGN.LEFT, "center": PP_ALIGN.CENTER, "right": PP_ALIGN.RIGHT}


def rgb(hexstr):
    return RGBColor.from_string(hexstr.lstrip("#").upper())


def set_margins(tf, item):
    pt, pr, pb, pl = item.get("pad", [0, 0, 0, 0])
    tf.margin_top = Emu(int(pt * PX))
    tf.margin_right = Emu(int(pr * PX))
    tf.margin_bottom = Emu(int(pb * PX))
    tf.margin_left = Emu(int(pl * PX))


def set_runs(tf, item):
    """런 목록을 문단으로 나눠 채운다 (br → 새 문단)."""
    paras = [[]]
    for r in item["runs"]:
        if r.get("br"):
            paras.append([])
        else:
            paras[-1].append(r)
    paras = [p for p in paras if p] or [[]]
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = ALIGN[item.get("align", "left")]
        if item.get("lineH"):
            p.line_spacing = Pt(item["lineH"] * 0.75)
        p.space_before = Pt(0)
        p.space_after = Pt(0)
        for r in para:
            run = p.add_run()
            run.text = r["text"]
            run.font.name = FONT
            run.font.size = Pt(r["size"] * 0.75)
            run.font.bold = r["bold"]
            run.font.italic = r.get("italic", False)
            run.font.color.rgb = rgb(r["color"])
            rPr = run._r.get_or_add_rPr()
            rPr.rPr = None  # noqa — ensure attrs settable
            ea = rPr.makeelement(qn("a:ea"), {"typeface": FONT})
            rPr.append(ea)
            if r.get("sup"):
                rPr.set("baseline", "30000")


def build(extract_dir, out_path):
    prs = Presentation()
    prs.slide_width = Emu(1280 * PX)
    prs.slide_height = Emu(720 * PX)
    blank = prs.slide_layouts[6]

    for jf in sorted(glob.glob(f"{extract_dir}/s*.json")):
        items = json.load(open(jf))
        slide = prs.slides.add_slide(blank)
        for it in items:
            x, y, w, h = (Emu(int(it[k] * PX)) for k in ("x", "y", "w", "h"))
            if it["type"] == "image":
                slide.shapes.add_picture(it["file"], x, y, w, h)
                continue
            has_text = bool(it["runs"])
            has_fill = it.get("fill") or it.get("line")
            if has_fill:
                shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if it["radius"] > 0 else MSO_SHAPE.RECTANGLE
                sp = slide.shapes.add_shape(shape_type, x, y, w, h)
                if it["radius"] > 0:
                    try:
                        sp.adjustments[0] = min(0.5, it["radius"] / max(1, min(it["w"], it["h"])))
                    except (IndexError, ValueError):
                        pass
                if it.get("fill"):
                    sp.fill.solid()
                    sp.fill.fore_color.rgb = rgb(it["fill"])
                else:
                    sp.fill.background()
                if it.get("line"):
                    sp.line.color.rgb = rgb(it["line"]["color"])
                    sp.line.width = Emu(int(it["line"]["w"] * PX))
                else:
                    sp.line.fill.background()
                sp.shadow.inherit = False
                if has_text:
                    tf = sp.text_frame
                    tf.word_wrap = not it.get("noWrap", False)
                    tf.vertical_anchor = MSO_ANCHOR.TOP
                    set_margins(tf, it)
                    set_runs(tf, it)
            elif has_text:
                pad = 4 if it.get("align", "left") == "left" else 0
                tb = slide.shapes.add_textbox(x, y, Emu(int((it["w"] + pad) * PX)), h)
                tf = tb.text_frame
                tf.word_wrap = not it.get("noWrap", False)
                if it.get("valign") == "middle":
                    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
                set_margins(tf, it)
                set_runs(tf, it)
    prs.save(out_path)
    print("saved", out_path)


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
