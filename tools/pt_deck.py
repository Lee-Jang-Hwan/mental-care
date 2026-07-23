"""교육감 PT — 네이티브 PPTX 조립 v3 (딥리서치 반영: KRDS·컨설팅 문법).

사용: backend/.venv/bin/python tools/pt_deck.py <assets_dir> <out.pptx>
에셋: tools/webshots/pt_assets.js(차트·폰), pt_icons.js(아이콘), pt_home.js(홈 화면).

디자인 규칙 (리서치 근거):
- 본문 16px / 보조 14px 2단계(BCG two-size rule), KRDS 본문 최소 16px·행간 150%
- 액션 타이틀 = 메시지를 담은 완결 문장, 최대 2줄
- 카드 = 흰 배경 + 1px 연회색 테두리 + 부드러운 그림자 + 아이콘 칩
- 슬라이드당 메시지 1개, 하단 전폭 밴드가 결론을 앵커
- 본문 줄바꿈은 어절 단위 수동 지정
"""
import sys

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

PX = 9525
INK = "1A2332"
ACCENT = "1B4965"
WARN = "C0392B"
SUB = "6B7280"
LINE = "E5E7EB"
CARDLINE = "E3E8ED"
GREEN = "5F9268"
GREENTINT = "EFF5F0"
NAVYTINT = "EEF3F6"
BANDBG = "F3F6F8"
FONT = "Pretendard"
MX = 102
CW = 1076
TOP = 140
BAND_Y = 594
BAND_H = 58
SRC_Y = 668

ASSETS = None


def px(v):
    return Emu(int(v * PX))


def T(text, size, color=INK, bold=False, italic=False, sup=False):
    return {"t": text, "s": size, "c": color, "b": bold, "i": italic, "sup": sup}


def _fill_tf(tf, paras, align, line_spacing=None, space_after=None):
    for i, runs in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        if line_spacing:
            p.line_spacing = line_spacing
        p.space_before = Pt(0)
        p.space_after = space_after or Pt(0)
        for r in runs:
            run = p.add_run()
            run.text = r["t"]
            run.font.name = FONT
            run.font.size = Pt(r["s"] * 0.75)
            run.font.bold = r["b"]
            run.font.italic = r["i"]
            run.font.color.rgb = RGBColor.from_string(r["c"])
            rPr = run._r.get_or_add_rPr()
            rPr.append(rPr.makeelement(qn("a:ea"), {"typeface": FONT}))
            if r["sup"]:
                rPr.set("baseline", "30000")


def text(slide, x, y, w, h, paras, align="l", anchor="t", line_spacing=None, space_after=None):
    tb = slide.shapes.add_textbox(px(x), px(y), px(w), px(h))
    tf = tb.text_frame
    tf.word_wrap = True
    for m in ("margin_top", "margin_right", "margin_bottom", "margin_left"):
        setattr(tf, m, Emu(0))
    if anchor == "m":
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    _fill_tf(tf, paras, {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER, "r": PP_ALIGN.RIGHT}[align],
             line_spacing, space_after)
    return tb


def _soft_shadow(sp):
    """부드러운 그림자 — blur 9px·아래 2px·잉크 10% (soft = professional)."""
    spPr = sp._element.spPr
    eff = spPr.makeelement(qn("a:effectLst"), {})
    shd = spPr.makeelement(qn("a:outerShdw"), {
        "blurRad": "114300", "dist": "25400", "dir": "5400000", "rotWithShape": "0"})
    clr = spPr.makeelement(qn("a:srgbClr"), {"val": INK})
    alpha = spPr.makeelement(qn("a:alpha"), {"val": "10000"})
    clr.append(alpha)
    shd.append(clr)
    eff.append(shd)
    spPr.append(eff)


def box(slide, x, y, w, h, fill=None, line=None, line_w=1.0, radius=0, shadow=False):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE
    sp = slide.shapes.add_shape(shape_type, px(x), px(y), px(w), px(h))
    if radius:
        try:
            sp.adjustments[0] = min(0.5, radius / max(1, min(w, h)))
        except (IndexError, ValueError):
            pass
    if fill:
        sp.fill.solid()
        sp.fill.fore_color.rgb = RGBColor.from_string(fill)
    else:
        sp.fill.background()
    if line:
        sp.line.color.rgb = RGBColor.from_string(line)
        sp.line.width = Emu(int(line_w * PX))
    else:
        sp.line.fill.background()
    sp.shadow.inherit = False
    if shadow:
        _soft_shadow(sp)
    return sp


def card(slide, x, y, w, h, radius=14):
    """리서치 반영 카드: 흰 배경 + 1px 연회색 + 소프트 섀도."""
    return box(slide, x, y, w, h, fill="FFFFFF", line=CARDLINE, line_w=1, radius=radius, shadow=True)


def card_text(sp, paras, align="l", pad=(16, 20, 16, 20), anchor="t", line_spacing=None, space_after=None):
    tf = sp.text_frame
    tf.word_wrap = True
    tf.margin_top, tf.margin_right, tf.margin_bottom, tf.margin_left = (px(v) for v in pad)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE if anchor == "m" else MSO_ANCHOR.TOP
    _fill_tf(tf, paras, {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER, "r": PP_ALIGN.RIGHT}[align],
             line_spacing, space_after)


def est_w(s, size):
    return sum(size * (1.05 if ord(ch) > 0x2000 else 0.62) for ch in s)


def chip(slide, x, y, label, bg=ACCENT, size=12.5):
    w = est_w(label, size) + 28
    h = size + 14
    sp = box(slide, x, y, w, h, fill=bg, radius=h / 2)
    card_text(sp, [[T(label, size, "FFFFFF", bold=True)]], align="c", pad=(0, 0, 0, 0), anchor="m")
    return w, h


def pic(slide, name, x, y, w, h):
    slide.shapes.add_picture(f"{ASSETS}/{name}.png", px(x), px(y), px(w), px(h))


def icon_chip(slide, name, x, y, size=46, bg=NAVYTINT):
    """아이콘 칩 — 틴트 배경 라운드 사각 + 라인 아이콘."""
    box(slide, x, y, size, size, fill=bg, radius=13)
    inset = size * 0.2
    pic(slide, name, x + inset, y + inset, size - 2 * inset, size - 2 * inset)


def header(slide, sec, page, runs):
    box(slide, MX, 32, 4, 15, fill=ACCENT)
    text(slide, MX + 14, 30, 400, 20, [[T(sec, 13, SUB, bold=True)]])
    text(slide, 1280 - MX - 200, 30, 200, 20, [[T(f"{page} / 12", 13, SUB)]], align="r")
    text(slide, MX, 58, CW, 48, [runs])
    box(slide, MX, 114, CW, 1, fill=LINE)
    box(slide, MX, 113, 56, 3, fill=ACCENT)


def band(slide, paras, align="l"):
    box(slide, 0, BAND_Y, 1280, BAND_H, fill=BANDBG)
    box(slide, MX, BAND_Y + 14, 4, BAND_H - 28, fill=ACCENT)
    text(slide, MX + 22, BAND_Y, CW - 22, BAND_H, paras, align=align, anchor="m")


def src_line(slide, runs, y=SRC_Y, h=40):
    text(slide, MX, y, CW, h, [runs])


def phone_frame(slide, name, x, y, h, caption=None):
    """폰 목업 — 다크 프레임 + 스크린샷(390:844 비율)."""
    iw = h * (390 / 844)
    fx, fy, fw, fh = x, y, iw + 16, h + 16
    box(slide, fx, fy, fw, fh, fill="2A3240", radius=24, shadow=True)
    pic(slide, name, fx + 8, fy + 8, iw, h)
    if caption:
        text(slide, fx - 40, fy + fh + 10, fw + 80, 22, [caption], align="c")
    return fw


# ── 슬라이드 ──────────────────────────────────────────────


def s01(slide):
    pic(slide, "cover-bars", 810, 315, 470, 300)
    box(slide, MX, 62, 4, 15, fill=ACCENT)
    text(slide, MX + 14, 60, 400, 22, [[T("사 업 제 안 서", 14, SUB, bold=True)]])
    box(slide, MX, 214, 5, 182, fill=ACCENT)
    text(slide, 136, 212, 820, 160, [
        [T("위기학생 ", 50, INK, bold=True), T("마음 돌봄 플랫폼", 50, ACCENT, bold=True)],
        [T("「위미」", 50, GREEN, bold=True), T(" 구축 제안", 50, INK, bold=True)],
    ], line_spacing=Pt(50))
    text(slide, 136, 390, 880, 34, [[
        T("학교폭력 피해·위기청소년을 위한 상시 마음 케어와 위기 신호 조기 감지", 20, SUB)]])
    box(slide, MX, 640, CW, 1, fill=LINE)
    text(slide, MX, 656, 300, 24, [[T("2026. 7.", 15, SUB)]])
    text(slide, 1280 - MX - 400, 656, 400, 24, [[T("강원특별자치도교육청 귀중", 15, INK, bold=True)]], align="r")
    box(slide, 0, 712, 1280, 8, fill=ACCENT)
    box(slide, 0, 712, 240, 8, fill=GREEN)


def s02(slide):
    header(slide, "01 · 문제", 2,
           [T("강원 학폭 피해는 3년 연속 늘어, ", 32), T("매년 전국을 웃돕니다", 32, ACCENT, bold=True)])
    text(slide, MX, 190, 330, 90, [[T("2,604", 76, ACCENT, bold=True), T("명", 30, ACCENT, bold=True)]])
    text(slide, MX, 292, 330, 100, [
        [T("2025년, 학교폭력 피해를 답한", 16)],
        [T("강원 학생 수", 16), T(" — ", 16, SUB), T("1년 새 531명 증가", 16, WARN, bold=True)],
    ], line_spacing=1.4)
    pic(slide, "chart-trend", 448, 168, 330, 270)
    pic(slide, "chart-grade", 812, 168, 420, 270)
    band(slide, [[
        T("전국적으로도 청소년 사망원인 1위는 ", 16.5),
        T("14년째 자살", 22, WARN, bold=True),
        T(", 중·고생 ", 16.5),
        T("27.7%", 22, WARN, bold=True),
        T("가 최근 1년 내 우울감을 경험했습니다.", 16.5),
    ]])
    src_line(slide, [T("출처: 강원특별자치도교육청 「2025년 1차 학교폭력 실태조사」(2025.9.) · 통계청 사망원인통계 · 청소년건강행태조사(2024)", 12.5, SUB)])


def s03(slide):
    header(slide, "01 · 문제", 3,
           [T("아파도 ", 32), T("아무에게도 말하지 않는 학생", 32, ACCENT, bold=True),
            T("이 3년째 늘고 있습니다", 32)])
    text(slide, MX, 190, 340, 90, [[T("7.6%", 76, WARN, bold=True)]])
    text(slide, MX, 288, 360, 90, [
        [T("피해 응답 중 ", 16), T('"아무에게도', 16, bold=True)],
        [T('알리지 않았다"', 16, bold=True), T(" — 3년 연속 증가", 16)],
    ], line_spacing=1.4)
    pic(slide, "chart-mini", MX, 384, 230, 66)
    facts = [
        ("6.6%", [
            [T("피해를 학교상담실(Wee클래스)에 알린 비율", 14)],
            [T("— 상담실은 가장 먼 창구입니다", 14, SUB)]]),
        ("12.1%", [
            [T("피해의 12.1%는 ", 14), T("상담실이 닫힌", 14, bold=True)],
            [T("'하교 이후'", 14, bold=True), T("에 일어납니다", 14)]]),
        ("8 / 10", [
            [T("자살 학생 10명 중 8명은 관심군 밖", 14)],
            [T("— 연 1회 설문은 숨길 수 있습니다 ", 14, SUB)],
            [T("(언론 보도, 교육부 자료 기반)", 12, SUB)]]),
        ("44.7%", [
            [T("초등학교 전문상담인력 배치율 —", 14)],
            [T("피해가 가장 많은 초등에", 14)],
            [T("손이 가장 부족합니다", 14, SUB)]]),
    ]
    gx, gy, cw_, ch_, gap = 508, 166, 330, 160, 18
    for i, (num, body) in enumerate(facts):
        x = gx + (i % 2) * (cw_ + gap)
        y = gy + (i // 2) * (ch_ + gap)
        sp = card(slide, x, y, cw_, ch_)
        card_text(sp, [[T(num, 29, ACCENT, bold=True)]] + body,
                  pad=(16, 20, 12, 20), space_after=Pt(3), line_spacing=1.25)
    band(slide, [[
        T("위기 신호는 일상에서 새어 나오는데, ", 17),
        T("일상을 지켜보는 장치가 없습니다.", 17, ACCENT, bold=True),
    ]])
    src_line(slide, [T("출처: 강원특별자치도교육청 「2025년 1차 학교폭력 실태조사」 · 경향신문(2025.10) · 2025 국정감사 보도", 12.5, SUB)])


def s04(slide):
    header(slide, "02 · 제안", 4,
           [T("위기학생을 위한, ", 32), T("위기학생처럼 보이지 않는", 32, GREEN, bold=True),
            T(" 앱 「위미」", 32)])
    pillars = [
        ("ic-pet", "낙인이 없는 형식",
         [[T("겉모습은 평범한 '펫 키우기' 앱 — ", 14.5),
           T('누구도 "위기학생용 앱"인 줄 모릅니다', 14.5, SUB)]]),
        ("ic-calendar", "365일의 위기 신호 감지",
         [[T("하루 1분 마음 기록과 펫과의 대화가 일상의 신호가 됩니다", 14.5, SUB)]]),
        ("ic-connect", "사람에게 연결",
         [[T("감지는 앱이, 개입은 사람이 — 위기 신호는 담당 상담 체계로", 14.5, SUB)]]),
    ]
    py = 148
    for icon, title, body in pillars:
        sp = card(slide, MX, py, 790, 76)
        icon_chip(slide, icon, MX + 18, py + 15, 46, bg=GREENTINT)
        card_text(sp, [[T(title, 17.5, INK, bold=True)]] + body,
                  pad=(13, 20, 10, 84), space_after=Pt(3))
        py += 90
    ty = 428
    col_k, col_old, col_new = MX, MX + 96, MX + 460
    box(slide, col_new - 14, ty - 4, MX + 790 - (col_new - 14), 140, fill="F2F7F3", radius=10)
    text(slide, col_old, ty, 340, 22, [[T("기존 정서 검사·설문", 13.5, SUB, bold=True)]])
    text(slide, col_new, ty, 430, 22, [[T("위미", 13.5, GREEN, bold=True)]])
    box(slide, MX, ty + 26, 790, 1.5, fill=INK)
    rows = [
        ("주기", "연 1회 — 검사 사이 공백", "365일, 매일의 일상 기록"),
        ("방식", "자기보고 설문 — 숨기기 쉬움", "일상 대화에서 새는 자연 신호"),
        ("범위", "검사 시점 · 학교 시간", "하교 이후, 말이 서툰 저학년까지"),
    ]
    ry = ty + 36
    for k, old, new in rows:
        text(slide, col_k, ry, 90, 22, [[T(k, 12.5, SUB, bold=True)]])
        text(slide, col_old, ry, 350, 22, [[T(old, 14, SUB)]])
        text(slide, col_new, ry, 430, 22, [[T(new, 14, INK, bold=True)]])
        box(slide, MX, ry + 27, 790, 1, fill=LINE)
        ry += 36
    fw = phone_frame(slide, "phone-home", 960, 142, 400,
                     caption=[T("개발 중인 실제 앱 화면 — 홈(숲)", 12.5, SUB)])
    band(slide, [[
        T("기존 검사·상담 체계를 대체하지 않습니다", 16.5, ACCENT, bold=True),
        T(" — 검사와 검사 사이의 공백을 메우는 보완 장치입니다.", 16.5),
    ]])


def s05(slide):
    header(slide, "02 · 제안", 5,
           [T("학생은 ", 32), T("상담이 아니라 일상으로", 32, ACCENT, bold=True), T(" 위미를 만납니다", 32)])
    text(slide, 1280 - MX - 300, 84, 300, 20, [[T("※ 개발 중 설계 화면", 12.5, SUB)]], align="r")
    caps = [
        ([T("① 하루 1분, ", 17, bold=True), T("마음 날씨", 17, GREEN, bold=True)],
         [[T("말이 서툰 초등학생도 감정 격자에서", 13.5, SUB)], [T("고르는 것으로 충분합니다", 13.5, SUB)]]),
        ([T("② 펫과의 ", 17, bold=True), T("판단 없는 대화", 17, GREEN, bold=True)],
         [[T("나를 닮은 펫이 반응하고 되묻습니다", 13.5, SUB)], [T("— 근거 기반 심리 기법이 대화에 내장", 13.5, SUB)]]),
        ([T("③ 위기 신호엔 ", 17, bold=True), T("즉시 안전 안내", 17, WARN, bold=True)],
         [[T("AI를 거치지 않는 고정 안내(109 등)", 13.5, SUB)], [T("+ 담당 상담 체계로 신호 연결", 13.5, SUB)]]),
    ]
    centers = [264, 640, 1016]
    for i, (cap1, cap2) in enumerate(caps):
        cx = centers[i]
        phone_frame(slide, f"phone-{i + 1}", cx - 106, 128, 440)
        text(slide, cx - 170, 606, 340, 26, [cap1], align="c")
        text(slide, cx - 170, 636, 340, 44, cap2, align="c", space_after=Pt(2), line_spacing=1.2)


def s06(slide):
    header(slide, "02 · 제안", 6,
           [T("세 겹의 신호", 32, ACCENT, bold=True), T("를 겹쳐 위기를 알아차립니다", 32)])
    layers = [
        ("ic-bubble", "신호 1", "순간의 표현", [
            [T("마음 기록·대화 속 위기 표현을", 14.5)],
            [T("사람이 만든 규칙 사전", 14.5, bold=True), T("이 먼저 판정", 14.5)],
            [T("— 판정 기준을 설명·감사할 수 있습니다", 14, SUB)],
            [T("명백 신호는 즉시, 모호 신호는 집계로", 14, SUB)]]),
        ("ic-wave", "신호 2", "반복의 패턴", [
            [T("한 번의 표현이 아니라", 14.5)],
            [T("반복과 흐름", 14.5, bold=True), T("을 봅니다", 14.5)],
            [T("— 단발 오탐은 거르고, 며칠째 이어지는", 14, SUB)],
            [T("가라앉음 같은 변화를 붙잡습니다", 14, SUB)]]),
        ("ic-scale", "신호 3", "주기적 측정", [
            [T("WHO-5 웰빙 척도", 14.5, bold=True), T(" — 세계보건기구가", 14.5)],
            [T("개발한 국제 검증 도구*를 주기적으로", 14.5)],
            [T("— 연 1회 검사 사이의 공백을", 14, SUB)],
            [T("앱 안에서 메웁니다", 14, SUB)]]),
    ]
    lw, lh_, gap, ly = 332, 224, 40, 156
    for i, (icon, no, title, body) in enumerate(layers):
        x = MX + i * (lw + gap)
        sp = card(slide, x, ly, lw, lh_, radius=16)
        icon_chip(slide, icon, x + 22, ly + 20, 46)
        text(slide, x + 84, ly + 22, lw - 100, 20, [[T(no, 12.5, ACCENT, bold=True)]])
        text(slide, x + 84, ly + 42, lw - 100, 26, [[T(title, 19, INK, bold=True)]])
        card_text(sp, body, pad=(84, 22, 14, 22), space_after=Pt(3), line_spacing=1.3)
        if i < 2:
            text(slide, x + lw, ly, gap, lh_, [[T("+", 24, "9CA3AF")]], align="c", anchor="m")
    ry = 462
    text(slide, MX, ry, 316, 38, [[T("세 신호를 겹쳐   →", 16)]], align="r", anchor="m")
    pill = box(slide, MX + 332, ry, 224, 38, fill="F0F5F8", line=ACCENT, line_w=1.5, radius=19)
    card_text(pill, [[T("위기 신호 등급 판정", 15, ACCENT, bold=True)]], align="c", pad=(0, 0, 0, 0), anchor="m")
    text(slide, MX + 572, ry, 420, 38, [[T("→   담당 상담 체계로 연결 ", 16), T("(8장)", 14, SUB)]], anchor="m")
    band(slide, [[
        T("판정 기준은 ", 16.5), T("임상 전문가 검수", 16.5, ACCENT, bold=True),
        T("로 확정하고, 감지 성능은 ", 16.5), T("시범사업 결과 보고서", 16.5, ACCENT, bold=True),
        T("로 검증합니다.", 16.5),
    ]])
    src_line(slide, [
        T("* Topp CW et al. (2015). The WHO-5 Well-Being Index: A Systematic Review of the Literature. ", 12, SUB),
        T("Psychotherapy and Psychosomatics", 12, SUB, italic=True), T(", 84(3).", 12, SUB)])


def s07(slide):
    header(slide, "02 · 제안", 7,
           [T("모든 케어 기능에 ", 32), T("근거 기반 심리 기법", 32, ACCENT, bold=True),
            T("이 내장되어 있습니다", 32)])
    rows = [
        ("ic-note", "마음 날씨", "감정 라벨링",
         [T("감정에 이름을 붙이는 것만으로 뇌의 정서 반응이 낮아집니다 ", 15),
          T("— fMRI 연구", 15, SUB), T(" 1", 13, ACCENT, bold=True, sup=True)]),
        ("ic-calendar", "오늘의 미션", "행동활성화",
         [T("실패할 수 없는 크기의 작은 행동 과제가 우울을 낮춥니다 ", 15),
          T("— 16개 임상시험 메타분석", 15, SUB), T(" 2", 13, ACCENT, bold=True, sup=True)]),
        ("ic-wave", "펫과 함께 숨쉬기", "페이스드 브리딩",
         [T("펫이 이끄는 느린 호흡이 스트레스·불안을 낮춥니다 ", 15),
          T("— RCT 메타분석", 15, SUB), T(" 3", 13, ACCENT, bold=True, sup=True)]),
        ("ic-pet", "펫의 말투", "자기자비",
         [T("스스로에게 친절할수록 심리적 고통이 낮습니다 ", 15),
          T("— 청소년 7,049명 연구", 15, SUB), T(" 4", 13, ACCENT, bold=True, sup=True)]),
        ("ic-counsel", "펫과의 대화", "대화형 CBT 전달",
         [T("대화형 에이전트라는 전달 방식 자체가 임상시험으로 검증 ", 15),
          T(" 5", 13, ACCENT, bold=True, sup=True)]),
    ]
    ry, rh, gap = 138, 72, 14
    for icon, feat, tech, ev in rows:
        sp = card(slide, MX, ry, CW, rh, radius=12)
        icon_chip(slide, icon, MX + 18, ry + 13, 46, bg=GREENTINT)
        text(slide, MX + 84, ry, 130, rh, [[T(feat, 14, GREEN, bold=True)]], anchor="m")
        text(slide, MX + 230, ry, 200, rh, [[T(tech, 17, INK, bold=True)]], anchor="m")
        text(slide, MX + 450, ry, CW - 470, rh, [ev], anchor="m")
        ry += rh + gap
    band(slide, [[
        T("근거 기반 프로토콜 문서", 16.5, ACCENT, bold=True),
        T("(기법별 효과크기·금기 명시) 기준으로 설계·검수 — 'AI 펫' 전달 형태는 시범사업에서 검증합니다.", 16.5),
    ]])
    src_line(slide, [
        T("1 Lieberman et al. 2007, ", 11.5, SUB), T("Psychological Science", 11.5, SUB, italic=True),
        T(" (d=0.87) · 2 Cuijpers et al. 2007, ", 11.5, SUB), T("Clinical Psychology Review", 11.5, SUB, italic=True),
        T(" (d=0.87) · 3 Fincham et al. 2023, ", 11.5, SUB), T("Scientific Reports", 11.5, SUB, italic=True),
        T(" (g=0.35) · 4 Marsh et al. 2018, ", 11.5, SUB), T("Mindfulness", 11.5, SUB, italic=True),
        T(" (r=−0.55) · 5 Fitzpatrick et al. 2017, ", 11.5, SUB),
        T("JMIR Mental Health", 11.5, SUB, italic=True), T(" (Woebot RCT, d=0.44)", 11.5, SUB)], y=664, h=48)


def s08(slide):
    header(slide, "02 · 제안", 8,
           [T("신호는 ", 32), T("사람에게 연결", 32, ACCENT, bold=True),
            T("됩니다 — 내용이 아니라, 신호만", 32)])
    steps = [
        ("ic-note", "STEP 1", "학생의 일상 기록", [
            [T("마음 날씨 · 펫과의 대화", 13.5, SUB)],
            [T("(원문은 암호화, 본인만 열람)", 13.5, SUB)]], False),
        ("ic-radar", "STEP 2", "위기 신호 감지", [
            [T("규칙 기반 등급 분류", 13.5, SUB)],
            [T("명백 신호 / 모호 신호", 13.5, SUB)]], False),
        ("ic-bell", "STEP 3", "담당 상담교사 알림", [
            [T("대화 내용은 전달되지 않습니다", 14, WARN, True)],
            [T("신호 등급·시각·빈도만", 13.5, SUB)]], True),
        ("ic-counsel", "STEP 4", "상담 개입 · 위기 관리", [
            [T("학교 상담 체계(Wee클래스)와", 13.5, SUB)],
            [T("전문기관 연계", 13.5, SUB)]], False),
    ]
    bw, bh, ay = 244, 150, 152
    xs = [MX, MX + 278, MX + 556, MX + 834]
    for i, (icon, no, title, body, hot) in enumerate(steps):
        x = xs[i]
        if hot:
            sp = box(slide, x, ay, bw, bh, fill="F0F5F8", line=ACCENT, line_w=2, radius=14, shadow=True)
        else:
            sp = card(slide, x, ay, bw, bh)
        icon_chip(slide, icon, x + 18, ay + 16, 40)
        text(slide, x + 68, ay + 18, bw - 80, 20, [[T(no, 11.5, ACCENT if hot else SUB, bold=True)]])
        card_text(sp, [[T(title, 17, INK, bold=True)]] + body,
                  pad=(64, 18, 12, 18), space_after=Pt(4), line_spacing=1.25)
        if i < 3:
            text(slide, x + bw, ay, xs[i + 1] - x - bw, bh, [[T("→", 20, "9CA3AF")]], align="c", anchor="m")
    text(slide, MX, 414, 300, 24, [[T("운영 구조", 15, INK, bold=True)]])
    nodes = ["교육청", "학교", "학급", "학생"]
    nx = MX
    for i, n in enumerate(nodes):
        w = est_w(n, 15.5) + 44
        sp = box(slide, nx, 448, w, 42, fill=ACCENT if i == 0 else "FFFFFF",
                 line=None if i == 0 else LINE, line_w=1.5, radius=21)
        card_text(sp, [[T(n, 15.5, "FFFFFF" if i == 0 else INK, bold=True)]],
                  align="c", pad=(0, 0, 0, 0), anchor="m")
        nx += w
        if i < 3:
            text(slide, nx, 448, 30, 42, [[T("—", 15, "9CA3AF")]], align="c", anchor="m")
            nx += 30
    notes = [
        ("최소 수집 연결", [
            [T("학교가 발급한 가입코드로만 연결 —", 13.5, SUB)],
            [T("실명·명부를 수집하지 않습니다", 13.5, SUB)]]),
        ("권한 격리", [
            [T("상담교사는 자기 학교만, 교육청은", 13.5, SUB)],
            [T("통계만 · 모든 열람은 감사 기록", 13.5, SUB)]]),
        ("알림 절제", [
            [T("즉시 알림은 명백 신호만,", 13.5, SUB)],
            [T("모호 신호는 집계로 (오탐 피로 방지)", 13.5, SUB)]]),
    ]
    nx0, nw, ngap, ny = 556, 202, 9, 420
    for i, (title, body) in enumerate(notes):
        x = nx0 + i * (nw + ngap)
        box(slide, x, ny, 3, 84, fill=LINE)
        text(slide, x + 14, ny, nw - 10, 92, [[T(title, 14, INK, bold=True)]] + body,
             space_after=Pt(3), line_spacing=1.25)
    band(slide, [[
        T("신호 데이터는 기록 원문과 물리적으로 분리 저장", 16.5, ACCENT, bold=True),
        T(" — 연계에 필요한 최소한만 만들어집니다.", 16.5),
    ]])


def s09(slide):
    header(slide, "03 · 신뢰", 9,
           [T("학생의 마음 기록은 ", 32), T("교육청 밖으로 나가지 않습니다", 32, ACCENT, bold=True)])
    fx, fy, fw, fh = MX, 200, 560, 258
    box(slide, fx, fy, fw, fh, fill="FFFFFF", line=ACCENT, line_w=2.5, radius=18, shadow=True)
    lbl = "강원특별자치도교육청 자체 서버"
    lw = est_w(lbl, 14.5) + 40
    sp = box(slide, fx + 26, fy - 14, lw, 28, fill=ACCENT, radius=14)
    card_text(sp, [[T(lbl, 14.5, "FFFFFF", bold=True)]], align="c", pad=(0, 0, 0, 0), anchor="m")
    inner = [
        ("ic-lock", "마음 기록", [[T("감정·대화 원문", 13, SUB)], [T("필드 단위 암호화", 13, SUB)]]),
        ("ic-chip", "AI 엔진", [[T("서버 안에서 자체 구동", 13, SUB)], [T("외부 전송 없음", 13, SUB)]]),
        ("ic-signal", "신호", [[T("상담 연계용", 13, SUB)], [T("등급·빈도만", 13, SUB)]]),
    ]
    iw, ih_, igap = 162, 172, 14
    ix = fx + 30
    for icon, title, body in inner:
        sp = box(slide, ix, fy + 40, iw, ih_, fill="F5F8FA", radius=12)
        icon_chip(slide, icon, ix + (iw - 46) / 2, fy + 62, 46, bg="FFFFFF")
        card_text(sp, [[T(title, 15.5, INK, bold=True)]] + body,
                  align="c", pad=(84, 12, 12, 12), space_after=Pt(4), line_spacing=1.25)
        ix += iw + igap
    text(slide, fx, fy + fh + 18, fw, 28, [[
        T("외부 클라우드 ", 14.5, SUB), T("✕", 14.5, WARN, bold=True),
        T("      외부 AI 기업 ", 14.5, SUB), T("✕", 14.5, WARN, bold=True),
        T("      제3자 제공 ", 14.5, SUB), T("✕", 14.5, WARN, bold=True)]], align="c")
    pts = [
        ([T("원문은 ", 18, bold=True), T("학생 본인만", 18, ACCENT, bold=True), T(" 열람합니다", 18, bold=True)], [
            [T("암호화 저장으로 운영자·교사·교육청 누구도", 14.5, SUB)],
            [T("원문을 볼 수 없습니다 — 학생이 솔직해지는 전제", 14.5, SUB)]]),
        ([T("상담교사에게는 ", 18, bold=True), T("신호만", 18, ACCENT, bold=True)], [
            [T("위기 등급·시각·빈도만 전달 —", 14.5, SUB)],
            [T("무엇을 썼는지는 전달되지 않습니다", 14.5, SUB)]]),
        ([T("접근은 ", 18, bold=True), T("전부 기록", 18, ACCENT, bold=True), T("됩니다", 18, bold=True)], [
            [T("권한 격리(학교 단위) · 전 열람 감사 로그", 14.5, SUB)],
            [T("자동 백업과 즉시 파기 정책", 14.5, SUB)]]),
    ]
    py_, px_ = 196, 730
    for title_runs, body in pts:
        box(slide, px_, py_, 3, 88, fill=LINE)
        text(slide, px_ + 18, py_, 1178 - px_ - 18, 96, [title_runs] + body,
             space_after=Pt(4), line_spacing=1.3)
        py_ += 114
    band(slide, [[
        T("서버도, 데이터도, AI도 교육청 안에 있습니다", 16.5, ACCENT, bold=True),
        T(" — 데이터 주권을 전제로 한 설계입니다.", 16.5),
    ]])


def s10(slide):
    header(slide, "03 · 신뢰", 10,
           [T("AI는 ", 32), T("안전 규칙 아래에서만", 32, ACCENT, bold=True), T(" 말합니다", 32)])
    sp = card(slide, MX, 292, 130, 110, radius=12)
    card_text(sp, [[T("학생 입력", 17, INK, bold=True)], [T("기록 · 대화", 14, SUB)]],
              align="c", pad=(28, 8, 12, 8), space_after=Pt(4))
    text(slide, 232, 292, 36, 110, [[T("→", 20, "9CA3AF")]], align="c", anchor="m")
    sp = box(slide, 268, 284, 224, 126, fill="F5F8FA", line=ACCENT, line_w=1.5, radius=12, shadow=True)
    card_text(sp, [
        [T("① 위기 신호 판정", 17, INK, bold=True)],
        [T("세 겹의 신호(6장) —", 14, SUB)],
        [T("AI보다 먼저 규칙이 판정", 14, SUB)],
    ], align="c", pad=(24, 14, 12, 14), space_after=Pt(4))
    text(slide, 492, 284, 36, 126, [[T("→", 20, "9CA3AF")]], align="c", anchor="m")
    text(slide, 528, 240, 70, 92, [[T("위기 신호", 14, WARN, bold=True)]], align="r", anchor="m")
    sp = box(slide, 610, 240, 568, 96, fill="FDF6F5", line=WARN, line_w=1.2, radius=12, shadow=True)
    card_text(sp, [
        [T("AI를 거치지 않는 고정 안전 안내", 17.5, WARN, bold=True)],
        [T("사전 확정 문구 + 전문기관(109) 연결 — 오작동 여지 원천 차단", 14, SUB)],
    ], align="c", pad=(18, 16, 10, 16), space_after=Pt(4))
    text(slide, 528, 356, 70, 92, [[T("일반 대화", 14, SUB, bold=True)]], align="r", anchor="m")
    sp = card(slide, 610, 356, 568, 92, radius=12)
    card_text(sp, [
        [T("서버 내 AI 응답 → ② 후처리 재검증", 17.5, INK, bold=True)],
        [T("길이·금칙어·어투를 한 번 더 걸러서 전달", 14, SUB)],
    ], align="c", pad=(18, 16, 10, 16), space_after=Pt(4))
    notes = [
        ([T("비의료 경계", 15, ACCENT, bold=True), T(" — 진단·치료를 표방하지 않습니다", 15)], MX + 22),
        ([T("임상 전문가 검수", 15, ACCENT, bold=True), T(" — 위기 문구·사전은 검수 후 도입", 15)], 468),
        ([T("한국어 특화 LLM", 15, ACCENT, bold=True), T(" — 자체 서버 구동·외부 미전송", 15)], 852),
    ]
    box(slide, 0, BAND_Y, 1280, BAND_H, fill=BANDBG)
    box(slide, MX, BAND_Y + 14, 4, BAND_H - 28, fill=ACCENT)
    for runs, x in notes:
        text(slide, x, BAND_Y, 360, BAND_H, [runs], anchor="m")


def s11(slide):
    header(slide, "04 · 실행", 11,
           [T("시범사업의 성과는 ", 32), T("결과 보고서로 검증", 32, ACCENT, bold=True), T("합니다", 32)])
    steps = [
        ("STEP 1", "기준선 측정", [
            [T("시범 1~2개교 · 동의 학급", 13.5, SUB)], [T("시작 시 마음 상태 측정", 13.5, SUB)]]),
        ("STEP 2", "앱 사용 안착", [
            [T("상시 마음 케어 가동", 13.5, SUB)], [T("위기 시 전문기관 안내", 13.5, SUB)]]),
        ("STEP 3", "상담 연계 가동", [
            [T("학교·보호자 동의 아래", 13.5, SUB)], [T("신호 → 상담교사 연결", 13.5, SUB)]]),
        ("STEP 4", "학기말 결과 보고", [
            [T("기준선 대비 변화와", 13.5, SUB)], [T("연계 성과 보고서 제출", 13.5, SUB)]]),
    ]
    sw, sgap, sy = 250, 25, 148
    for i, (no, title, body) in enumerate(steps):
        x = MX + i * (sw + sgap)
        box(slide, x, sy, sw, 3, fill=ACCENT)
        text(slide, x, sy + 14, sw, 110, [[T(no, 13, ACCENT, bold=True)],
                                          [T(title, 17, INK, bold=True)]] + body,
             space_after=Pt(4), line_spacing=1.25)
    dx, dy, dw, dh = MX, 300, 640, 252
    card(slide, dx, dy, dw, dh)
    text(slide, dx + 22, dy + 18, dw - 44, 22, [[T("결과 검증 대시보드 (설계 시안 — 수치는 예시)", 14, SUB, bold=True)]])
    widgets = [("참여 · 기록 지속률", "widget-1"), ("신호 → 연계 → 조치", "widget-2"), ("심리 지표 추이 (집단)", "widget-3")]
    wx = dx + 22
    for label, img in widgets:
        box(slide, wx, dy + 52, 192, 170, fill="FAFBFC", line=CARDLINE, line_w=1, radius=10)
        text(slide, wx + 13, dy + 64, 176, 20, [[T(label, 12, SUB, bold=True)]])
        pic(slide, img, wx + 14, dy + 98, 164, 72)
        wx += 202
    notes = [
        ([T("개인 식별·원문 없는", 15.5, ACCENT, bold=True), T(" 집단 통계만", 15.5)], [
            [T("표본 하한을 지켜 산출합니다", 14, SUB)]]),
        ([T("기준선 대비 추이", 15.5, ACCENT, bold=True), T("를 관찰합니다", 15.5)], [
            [T("주기적 마음 상태 측정으로 변화를 봅니다", 14, SUB)]]),
    ]
    ny = 330
    for title_runs, body in notes:
        box(slide, 780, ny, 3, 60, fill=LINE)
        text(slide, 798, ny, 380, 66, [title_runs] + body, space_after=Pt(4), line_spacing=1.3)
        ny += 100
    band(slide, [[
        T("분기·학기말 보고서(PDF)로 제출", 16.5, ACCENT, bold=True),
        T(" — 대시보드에서 즉시 발급, 확대 판단의 근거가 됩니다.", 16.5),
    ]])


def s12(slide):
    header(slide, "04 · 실행", 12, [T("추진 체계와 일정 — ", 32),
                                    T("시범 1학기, 검증 후 도내 확대", 32, ACCENT, bold=True)])
    text(slide, MX, 134, 300, 24, [[T("역할 분담", 15.5, ACCENT, bold=True)]])
    roles = [
        ("교육청", [[T("발주 · 개인정보처리자 · 서버 소유", 14.5)]]),
        ("수급사", [[T("개발 · 수탁 운영 · 유지보수(SLA)", 14.5)], [T("상시 모니터링 · 분기 보고", 14.5)]]),
        ("학교", [[T("대상 학생·보호자 동의 · 상담교사 연계", 14.5)]]),
    ]
    ry = 166
    for k, v in roles:
        sp = box(slide, MX, ry, 110, 52, fill="F5F8FA")
        card_text(sp, [[T(k, 15, INK, bold=True)]], pad=(0, 12, 0, 12), anchor="m")
        text(slide, MX + 124, ry, 360, 52, v, anchor="m", space_after=Pt(2), line_spacing=1.25)
        box(slide, MX, ry + 52, 486, 1, fill=LINE)
        ry += 56
    text(slide, 634, 134, 300, 24, [[T("추진 일정", 15.5, ACCENT, bold=True)]])
    tsteps = [
        ("계약", [[T("용역 범위·", 12.5, SUB)], [T("보안 협의", 12.5, SUB)]], True),
        ("개발·검수", [[T("학교 에디션 구축", 12.5, SUB)], [T("임상 전문가 검수", 12.5, SUB)]], True),
        ("시범 운영", [[T("1~2개교", 12.5, SUB)], [T("1학기", 12.5, SUB)]], False),
        ("결과 보고", [[T("검증 보고서", 12.5, SUB)], [T("제출", 12.5, SUB)]], False),
        ("확대", [[T("도내 단계적", 12.5, SUB)], [T("확대", 12.5, SUB)]], False),
    ]
    tw, tgap, ty = 102, 8, 170
    for i, (title, body, on) in enumerate(tsteps):
        x = 634 + i * (tw + tgap)
        box(slide, x, ty, tw - 6, 4, fill=ACCENT if on else LINE)
        text(slide, x, ty + 14, tw + 2, 100, [[T(title, 14, INK, bold=True)]] + body,
             space_after=Pt(3), line_spacing=1.25)
    text(slide, MX, 350, 300, 24, [[T("기대 효과", 15.5, ACCENT, bold=True)]])
    effects = [
        ("ic-umbrella", "사각지대 커버", [
            [T("상담실이 닫힌 하교 이후의 시간과,", 13.5, SUB)],
            [T("말이 서툰 저학년의 신호까지 닿습니다", 13.5, SUB)]]),
        ("ic-clock", "조기 개입 기회", [
            [T("연 1회 검사 사이 공백을 365일 관찰로", 13.5, SUB)],
            [T("— 하루라도 먼저 상담으로 연결", 13.5, SUB)]]),
        ("ic-report", "정책 근거 축적", [
            [T("시범 결과 보고서가 데이터 기반의", 13.5, SUB)],
            [T("확대·예산 판단 근거가 됩니다", 13.5, SUB)]]),
    ]
    ew, egap, ey = 345, 20, 382
    for i, (icon, title, body) in enumerate(effects):
        x = MX + i * (ew + egap)
        sp = card(slide, x, ey, ew, 106, radius=12)
        icon_chip(slide, icon, x + 16, ey + 15, 42, bg=GREENTINT)
        card_text(sp, [[T(title, 15.5, INK, bold=True)]] + body,
                  pad=(14, 16, 10, 74), space_after=Pt(3), line_spacing=1.25)
    box(slide, 0, 548, 1280, 108, fill=BANDBG)
    box(slide, MX, 562, 4, 80, fill=ACCENT)
    text(slide, MX + 22, 560, CW - 22, 30, [[
        T('"학교 현장에서 체감할 수 있는 실질적 예방 시스템" (도교육청, 2025 실태조사 발표) — 그 시스템의 눈과 손이 되겠습니다.', 13.5, SUB)]])
    text(slide, MX + 22, 592, CW - 22, 52, [[
        T("한 명의 위기라도, ", 29, INK, bold=True),
        T("하루라도 먼저", 29, ACCENT, bold=True),
        T(" 알아차리겠습니다.", 29, INK, bold=True)]])
    src_line(slide, [T("위미(Wemii) · 제안자 이장환", 12.5, SUB)], y=674)


SLIDES = [s01, s02, s03, s04, s05, s06, s07, s08, s09, s10, s11, s12]


def build(assets_dir, out_path, only=None):
    global ASSETS
    ASSETS = assets_dir
    prs = Presentation()
    prs.slide_width = px(1280)
    prs.slide_height = px(720)
    blank = prs.slide_layouts[6]
    for i, fn in enumerate(SLIDES):
        if only is not None and i != only:
            continue
        fn(prs.slides.add_slide(blank))
    prs.save(out_path)
    print("saved", out_path)


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
