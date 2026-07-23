"""교육감 PT — 네이티브 PPTX 조립 (HTML 좌표 복제가 아닌 PPT 전용 레이아웃).

사용: backend/.venv/bin/python tools/pt_deck.py <assets_dir> <out.pptx>
에셋은 tools/webshots/pt_assets.js 로 먼저 추출(차트·폰 화면 2x PNG).

원칙: 텍스트 상자는 항상 여유 폭·높이(폰트 치환에도 안 깨지게), 자동 줄바꿈 ON,
카드 본문은 카드 도형 안 텍스트프레임(같이 움직임), 차트만 이미지.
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
GREEN = "5F9268"
CARD = "F8FAFB"
CARDLINE = "E9EDF1"
FONT = "Pretendard"
MX = 102  # 좌우 여백
CW = 1076  # 본문 폭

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


def box(slide, x, y, w, h, fill=None, line=None, line_w=1.0, radius=0):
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
    return sp


def card_text(sp, paras, align="l", pad=(16, 20, 16, 20), anchor="t", line_spacing=None, space_after=None):
    tf = sp.text_frame
    tf.word_wrap = True
    tf.margin_top, tf.margin_right, tf.margin_bottom, tf.margin_left = (px(v) for v in pad)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE if anchor == "m" else MSO_ANCHOR.TOP
    _fill_tf(tf, paras, {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER, "r": PP_ALIGN.RIGHT}[align],
             line_spacing, space_after)


def est_w(s, size):
    """한글 위주 텍스트 폭 추정(px) — 넉넉하게."""
    w = 0.0
    for ch in s:
        w += size * (1.05 if ord(ch) > 0x2000 else 0.62)
    return w


def chip(slide, x, y, label, bg=ACCENT, size=12):
    w = est_w(label, size) + 26
    h = size + 12
    sp = box(slide, x, y, w, h, fill=bg, radius=h / 2)
    card_text(sp, [[T(label, size, "FFFFFF", bold=True)]], align="c", pad=(0, 0, 0, 0), anchor="m")
    return w, h


def pic(slide, name, x, y, w, h):
    slide.shapes.add_picture(f"{ASSETS}/{name}.png", px(x), px(y), px(w), px(h))


def util(slide, sec, page):
    text(slide, MX, 26, 400, 20, [[T(sec, 13, SUB)]])
    text(slide, 1280 - MX - 200, 26, 200, 20, [[T(f"{page} / 12", 13, SUB)]], align="r")


def headline(slide, runs):
    text(slide, MX, 58, CW, 52, [runs])


def hline(slide, x, y, w, color=LINE, weight=1.0):
    box(slide, x, y, w, weight, fill=color)


def src_line(slide, runs, y=666, h=40):
    text(slide, MX, y, CW, h, [runs])


def s01(slide):
    pic(slide, "cover-bars", 810, 323, 470, 300)
    text(slide, MX, 58, 400, 24, [[T("사 업 제 안 서", 14, SUB, bold=True)]])
    box(slide, MX, 218, 5, 180, fill=ACCENT)
    text(slide, 136, 214, 800, 160, [
        [T("위기학생 ", 50, INK, bold=True), T("마음 돌봄 플랫폼", 50, ACCENT, bold=True)],
        [T("「위미」", 50, GREEN, bold=True), T(" 구축 제안", 50, INK, bold=True)],
    ], line_spacing=Pt(50))
    text(slide, 136, 388, 860, 34, [[
        T("학교폭력 피해·위기청소년을 위한 상시 마음 케어와 위기 신호 조기 감지", 20, SUB)]])
    hline(slide, MX, 644, CW)
    text(slide, MX, 658, 300, 24, [[T("2026. 7.", 15, SUB)]])
    text(slide, 1280 - MX - 400, 658, 400, 24, [[T("강원특별자치도교육청 귀중", 15, INK, bold=True)]], align="r")


def s02(slide):
    util(slide, "01 · 문제", 2)
    headline(slide, [T("위기는 커지고 있습니다 — ", 34), T("강원은 더 가파릅니다", 34, ACCENT, bold=True)])
    text(slide, MX, 168, 320, 90, [[T("2,604", 80, ACCENT, bold=True), T("명", 32, ACCENT, bold=True)]])
    text(slide, MX, 268, 320, 100, [
        [T("2025년, 학교폭력 피해를 답한", 18)],
        [T("강원 학생 수 — ", 18), T("1년 새 531명 증가", 18, WARN, bold=True)],
    ])
    pic(slide, "chart-trend", 445, 162, 330, 270)
    pic(slide, "chart-grade", 810, 162, 420, 270)
    hline(slide, MX, 588, CW)
    text(slide, MX, 604, CW, 44, [[
        T("전국적으로도 청소년 사망원인 1위는 ", 17),
        T("14년째 자살", 24, WARN, bold=True),
        T(", 중·고생 ", 17),
        T("27.7%", 24, WARN, bold=True),
        T("가 최근 1년 내 우울감을 경험했습니다.", 17),
    ]])
    src_line(slide, [T("출처: 강원특별자치도교육청 「2025년 1차 학교폭력 실태조사」(2025.9.) · 통계청 사망원인통계 · 청소년건강행태조사(2024)", 13, SUB)])


def s03(slide):
    util(slide, "01 · 문제", 3)
    headline(slide, [T("아파도, ", 34), T("아무에게도 말하지 않습니다", 34, ACCENT, bold=True)])
    text(slide, MX, 162, 340, 90, [[T("7.6%", 80, WARN, bold=True)]])
    text(slide, MX, 262, 360, 90, [
        [T("피해 응답 중 ", 18), T('"아무에게도 알리지', 18, bold=True)],
        [T('않았다"', 18, bold=True), T(" — 3년 연속 증가", 18)],
    ])
    pic(slide, "chart-mini", MX, 356, 230, 66)
    facts = [
        ("6.6%", [T("피해를 학교상담실(Wee클래스)에 알린 비율 — 상담실은 가장 먼 창구입니다", 14.5)]),
        ("12.1%", [T("피해의 12.1%는 ", 14.5), T("상담실이 닫힌 '하교 이후'", 14.5, bold=True), T("에 일어납니다", 14.5)]),
        ("8 / 10", [T("자살 학생 10명 중 8명은 정서·행동특성검사 관심군 밖 — 연 1회 설문은 숨길 수 있습니다 ", 14.5),
                    T("(언론 보도, 교육부 자료 기반)", 12.5, SUB)]),
        ("44.7%", [T("초등학교 전문상담인력 배치율 — 피해가 가장 많은 초등에 손이 가장 부족합니다", 14.5)]),
    ]
    gx, gy, cw_, ch_, gap = 508, 160, 327, 138, 16
    for i, (num, body) in enumerate(facts):
        x = gx + (i % 2) * (cw_ + gap)
        y = gy + (i // 2) * (ch_ + gap)
        sp = box(slide, x, y, cw_, ch_, fill=CARD, line=CARDLINE, radius=14)
        card_text(sp, [[T(num, 30, ACCENT, bold=True)], body], pad=(14, 18, 12, 18), space_after=Pt(4))
    hline(slide, MX, 588, CW)
    text(slide, MX, 604, CW, 48, [[
        T("위기 신호는 일상에서 새어 나오는데, ", 18),
        T("일상을 지켜보는 장치가 없습니다.", 18, ACCENT, bold=True),
        T(" 가장 아픈 초등 저학년은, 감정을 말로 꺼내기 가장 어려운 나이입니다.", 18),
    ]])
    src_line(slide, [T("출처: 강원특별자치도교육청 「2025년 1차 학교폭력 실태조사」 · 경향신문(2025.10) · 2025 국정감사 보도", 13, SUB)])


def s04(slide):
    util(slide, "02 · 제안", 4)
    headline(slide, [T("제안 — 마음 돌봄 플랫폼 「위미(Wemii)」", 34)])
    text(slide, MX, 132, 960, 110, [
        [T("위기학생을 위한,", 34, INK, bold=True)],
        [T("위기학생처럼 보이지 않는", 34, GREEN, bold=True), T(" 앱을 만듭니다.", 34, INK, bold=True)],
    ], line_spacing=Pt(36))
    pillars = [
        ("01", "낙인이 없는 형식",
         [T("겉모습은 평범한 '펫 키우기' 앱. 대상 학생에게 배포해도 ", 13.5),
          T('누구도 "위기학생용 앱"인 줄 모릅니다.', 13.5, SUB)]),
        ("02", "365일의 위기 신호 감지",
         [T("하루 1분 마음 기록과 펫과의 대화가 일상의 신호가 됩니다. ", 13.5),
          T("연 1회 검사가 놓치는 변화를, 매일 알아차립니다.", 13.5, SUB)]),
        ("03", "사람에게 연결",
         [T("감지는 앱이, 개입은 사람이. 위기 신호는 담당 상담 체계로 연결되어 ", 13.5),
          T("전문적 위기 관리로 이어집니다.", 13.5, SUB)]),
    ]
    pw, ph_, gap, py = 345, 148, 20, 262
    for i, (no, title, body) in enumerate(pillars):
        x = MX + i * (pw + gap)
        sp = box(slide, x, py, pw, ph_, fill=CARD, line=CARDLINE, radius=14)
        box(slide, x + 6, py, pw - 12, 4, fill=GREEN)
        card_text(sp, [[T(title, 18, INK, bold=True)], body], pad=(38, 20, 12, 20), space_after=Pt(5))
        chip(slide, x + 20, py + 12, no, bg=GREEN)
    ty = 448
    cols = [(MX, 96), (MX + 110, 430), (MX + 560, 516)]
    text(slide, cols[1][0], ty, cols[1][1], 24, [[T("기존 정서 검사·설문 방식", 13.5, INK, bold=True)]])
    text(slide, cols[2][0], ty, cols[2][1], 24, [[T("위미", 13.5, GREEN, bold=True)]])
    hline(slide, MX, ty + 28, CW, color=INK, weight=1.5)
    rows = [
        ("주기", "연 1회 — 다음 검사까지 공백", "365일, 매일의 일상 기록"),
        ("방식", '자기보고 설문 — "아니요"에 체크하면 숨겨집니다', "무의식적 일상 대화에서 새어 나오는 자연 신호"),
        ("닿는 범위", "검사 시점 · 학교 시간", "하교 이후, 말이 서툰 저학년까지"),
    ]
    ry = ty + 38
    for k, old, new in rows:
        text(slide, cols[0][0], ry, cols[0][1], 24, [[T(k, 13, SUB, bold=True)]])
        text(slide, cols[1][0], ry, cols[1][1], 24, [[T(old, 14.5, SUB)]])
        text(slide, cols[2][0], ry, cols[2][1], 24, [[T(new, 14.5, INK, bold=True)]])
        hline(slide, MX, ry + 30, CW)
        ry += 40
    src_line(slide, [T("기존 검사·상담 체계를 대체하지 않습니다 — 검사와 검사 사이의 공백을 메우는 보완 장치입니다", 13, SUB)])


def s05(slide):
    util(slide, "02 · 제안", 5)
    text(slide, 1280 - MX - 300, 60, 300, 20, [[T("※ 개발 중 설계 화면", 13, SUB)]], align="r")
    headline(slide, [T("학생은 이렇게 만납니다 — ", 34), T("상담이 아니라, 일상으로", 34, ACCENT, bold=True)])
    caps = [
        ([T("① 하루 1분, ", 17, bold=True), T("마음 날씨", 17, GREEN, bold=True)],
         [T("말이 서툰 초등학생도 감정 격자에서 고르는 것으로 충분합니다", 13.5, SUB)]),
        ([T("② 펫과의 ", 17, bold=True), T("판단 없는 대화", 17, GREEN, bold=True)],
         [T("나를 닮은 펫이 반응하고 되묻습니다 — 근거 기반 심리 기법이 대화에 내장", 13.5, SUB)]),
        ([T("③ 위기 신호엔 ", 17, bold=True), T("즉시 안전 안내", 17, WARN, bold=True)],
         [T("AI를 거치지 않는 고정 안내(109 등 24시간 창구) + 담당 상담 체계로 신호 연결", 13.5, SUB)]),
    ]
    centers = [264, 640, 1016]
    for i, (cap1, cap2) in enumerate(caps):
        cx = centers[i]
        pic(slide, f"phone-{i + 1}", cx - 112, 118, 224, 484)
        text(slide, cx - 160, 616, 320, 26, [cap1], align="c")
        text(slide, cx - 160, 646, 320, 48, [cap2], align="c")


def s06(slide):
    util(slide, "02 · 제안", 6)
    headline(slide, [T("어떻게 알아차리는가 — ", 34), T("세 겹의 신호", 34, ACCENT, bold=True), T("를 봅니다", 34)])
    layers = [
        ("신호 1", "순간의 표현", "위기 표현 사전",
         [T("마음 기록·대화 속 위기 표현을 ", 13.5), T("규칙", 13.5, bold=True),
          T("으로 판정합니다. AI가 아니라 사람이 만든 사전이 먼저 — ", 13.5),
          T("판정 기준을 설명하고 감사(監査)할 수 있습니다. 명백 신호는 즉시, 모호 신호는 집계로.", 13.5, SUB)]),
        ("신호 2", "반복의 패턴", "빈도·추세",
         [T("한 번의 표현이 아니라 ", 13.5), T("반복과 흐름", 13.5, bold=True),
          T("을 봅니다. ", 13.5),
          T("단발성 오탐은 거르고, 며칠째 이어지는 가라앉음 — 사람 눈에 잘 안 보이는 변화를 붙잡습니다.", 13.5, SUB)]),
        ("신호 3", "주기적 측정", "검증된 척도",
         [T("WHO-5 웰빙 척도", 13.5, bold=True),
          T(" — 세계보건기구가 개발하고 국제적으로 타당성이 검증된 도구*를 앱 안에서 주기적으로. ", 13.5),
          T("연 1회 검사 사이의 공백을 메웁니다.", 13.5, SUB)]),
    ]
    lw, lh_, gap, ly = 330, 212, 43, 182
    for i, (no, title, sub, body) in enumerate(layers):
        x = MX + i * (lw + gap)
        sp = box(slide, x, ly, lw, lh_, fill=CARD, line=CARDLINE, radius=16)
        box(slide, x + 6, ly, lw - 12, 4, fill=ACCENT)
        card_text(sp, [
            [T(title, 19, INK, bold=True), T("  " + sub, 13, SUB, bold=True)],
            body,
        ], pad=(44, 22, 14, 22), space_after=Pt(6))
        chip(slide, x + 20, ly + 14, no, bg=ACCENT)
        if i < 2:
            text(slide, x + lw, ly, gap, lh_, [[T("+", 24, "9CA3AF")]], align="c", anchor="m")
    ry = 436
    text(slide, MX, ry, 300, 28, [[T("세 신호를 겹쳐   →", 16)]], align="r", anchor="m")
    pill = box(slide, MX + 316, ry - 5, 220, 38, fill="F0F5F8", line=ACCENT, line_w=1.5, radius=19)
    card_text(pill, [[T("위기 신호 등급 판정", 15, ACCENT, bold=True)]], align="c", pad=(0, 0, 0, 0), anchor="m")
    text(slide, MX + 552, ry, 420, 28, [[T("→   담당 상담 체계로 연결 ", 16), T("(8장)", 14, SUB)]], anchor="m")
    hline(slide, MX, 588, CW)
    text(slide, MX, 604, CW, 44, [[
        T("위기 표현 사전과 판정 기준은 ", 16.5),
        T("임상 전문가 검수", 16.5, ACCENT, bold=True),
        T("를 거쳐 확정하고, 감지 성능은 ", 16.5),
        T("시범사업 결과 보고서", 16.5, ACCENT, bold=True),
        T("로 검증해 제출합니다.", 16.5),
    ]])
    src_line(slide, [
        T("* Topp CW et al. (2015). The WHO-5 Well-Being Index: A Systematic Review of the Literature. ", 12.5, SUB),
        T("Psychotherapy and Psychosomatics", 12.5, SUB, italic=True), T(", 84(3).", 12.5, SUB)])


def s07(slide):
    util(slide, "02 · 제안", 7)
    headline(slide, [T("왜 효과가 있는가 — ", 34), T("근거 기반 심리 기법", 34, ACCENT, bold=True),
                     T("이 내장되어 있습니다", 34)])
    rows = [
        ("마음 날씨", "감정 라벨링",
         [T("감정에 이름을 붙이는 것만으로 뇌의 정서 반응이 낮아집니다 ", 14.5),
          T("— fMRI 연구", 14.5, SUB), T("1", 14.5, ACCENT, bold=True, sup=True)]),
        ("오늘의 미션", "행동활성화",
         [T("실패할 수 없는 크기의 작은 행동 과제가 우울을 낮춥니다 ", 14.5),
          T("— 16개 임상시험 메타분석", 14.5, SUB), T("2", 14.5, ACCENT, bold=True, sup=True)]),
        ("펫과 함께 숨쉬기", "페이스드 브리딩",
         [T("펫이 이끄는 느린 호흡이 스트레스·불안을 낮춥니다 ", 14.5),
          T("— 무작위 대조시험 메타분석", 14.5, SUB), T("3", 14.5, ACCENT, bold=True, sup=True)]),
        ("펫의 말투", "자기자비",
         [T("스스로에게 친절할수록 심리적 고통이 낮습니다 ", 14.5),
          T("— 청소년 7,049명 연구, 위미 대상 연령과 직접 겹침", 14.5, SUB),
          T("4", 14.5, ACCENT, bold=True, sup=True)]),
        ("펫과의 대화", "대화형 CBT 전달",
         [T("대화형 에이전트로 심리 기법을 전달하는 방식 자체가 임상시험으로 검증되었습니다", 14.5),
          T("5", 14.5, ACCENT, bold=True, sup=True)]),
    ]
    ry, rh, gap = 144, 66, 14
    for feat, tech, ev in rows:
        sp = box(slide, MX, ry, CW, rh, fill=CARD, line=CARDLINE, radius=12)
        chip(slide, MX + 22, ry + (rh - 25) / 2, feat, bg=GREEN, size=12.5)
        card_text(sp, [[T(tech, 16.5, INK, bold=True)]], pad=(0, 0, 0, 230), anchor="m")
        tb = text(slide, MX + 440, ry, CW - 460, rh, [ev], anchor="m")
        ry += rh + gap
    hline(slide, MX, 566, CW)
    text(slide, MX, 580, CW, 46, [[
        T("모든 케어 기능은 ", 15.5), T("근거 기반 프로토콜 문서", 15.5, ACCENT, bold=True),
        T("(기법별 효과크기·금기 명시)를 기준으로 설계·검수합니다 — 'AI 펫'이라는 전달 형태의 효과는 시범사업에서 검증합니다.", 15.5),
    ]])
    src_line(slide, [
        T("1 Lieberman et al. 2007, ", 12, SUB), T("Psychological Science", 12, SUB, italic=True),
        T(" (d=0.87) · 2 Cuijpers et al. 2007, ", 12, SUB), T("Clinical Psychology Review", 12, SUB, italic=True),
        T(" (d=0.87) · 3 Fincham et al. 2023, ", 12, SUB), T("Scientific Reports", 12, SUB, italic=True),
        T(" (g=0.35) · 4 Marsh, Chan & MacBeth 2018, ", 12, SUB), T("Mindfulness", 12, SUB, italic=True),
        T(" (r=−0.55) · 5 Fitzpatrick, Darcy & Vierhile 2017, ", 12, SUB),
        T("JMIR Mental Health", 12, SUB, italic=True), T(" (Woebot RCT, d=0.44)", 12, SUB)], y=636, h=52)


def s08(slide):
    util(slide, "02 · 제안", 8)
    headline(slide, [T("감지된 신호는 ", 34), T("사람에게 연결됩니다", 34, ACCENT, bold=True),
                     T(" — 내용이 아니라, 신호만", 34)])
    steps = [
        ("STEP 1", "학생의 일상 기록", [T("마음 날씨 · 펫과의 대화 (원문은 암호화, 본인만 열람)", 13, SUB)], False),
        ("STEP 2", "위기 신호 감지", [T("규칙 기반 등급 분류 — 명백 신호 / 모호 신호", 13, SUB)], False),
        ("STEP 3", "담당 상담교사 알림",
         [T("대화 내용은 전달되지 않습니다", 13.5, WARN, True), T(" — 신호 등급·시각·빈도만", 13, SUB)], True),
        ("STEP 4", "상담 개입 · 위기 관리", [T("학교 상담 체계(Wee클래스)와 전문기관 연계", 13, SUB)], False),
    ]
    bw, bh, ay = 244, 132, 176
    xs = [MX, MX + 278, MX + 556, MX + 834]
    for i, (no, title, body, hot) in enumerate(steps):
        x = xs[i]
        sp = box(slide, x, ay, bw, bh,
                 fill="F0F5F8" if hot else CARD,
                 line=ACCENT if hot else CARDLINE, line_w=2 if hot else 1, radius=14)
        card_text(sp, [
            [T(no, 11.5, ACCENT if hot else SUB, bold=True)],
            [T(title, 17, INK, bold=True)],
            body,
        ], pad=(16, 18, 12, 18), space_after=Pt(5))
        if i < 3:
            text(slide, x + bw, ay, xs[i + 1] - x - bw, bh, [[T("→", 20, "9CA3AF")]], align="c", anchor="m")
    text(slide, MX, 396, 300, 24, [[T("운영 구조", 14, INK, bold=True)]])
    nodes = ["교육청", "학교", "학급", "학생"]
    nx = MX
    for i, n in enumerate(nodes):
        w = est_w(n, 15.5) + 44
        sp = box(slide, nx, 430, w, 40, fill=ACCENT if i == 0 else None,
                 line=None if i == 0 else LINE, line_w=1.5, radius=20)
        card_text(sp, [[T(n, 15.5, "FFFFFF" if i == 0 else INK, bold=True)]],
                  align="c", pad=(0, 0, 0, 0), anchor="m")
        nx += w
        if i < 3:
            text(slide, nx, 430, 30, 40, [[T("—", 15, "9CA3AF")]], align="c", anchor="m")
            nx += 30
    notes = [
        ("최소 수집 연결", "학생은 학교가 발급한 가입코드로만 연결 — 실명·명부를 수집하지 않습니다"),
        ("권한 격리", "상담교사는 자기 학교만, 교육청은 통계만 · 모든 열람은 감사 기록"),
        ("알림 절제", "즉시 알림은 명백 신호만 — 모호 신호는 집계로 (오탐 피로 방지)"),
    ]
    nx0, nw, ngap, ny = 560, 196, 14, 402
    for i, (title, body) in enumerate(notes):
        x = nx0 + i * (nw + ngap)
        box(slide, x, ny, 3, 96, fill=LINE)
        text(slide, x + 14, ny, nw - 14, 100, [
            [T(title, 13.5, INK, bold=True)], [T(body, 13, SUB)],
        ], space_after=Pt(3))
    src_line(slide, [T("신호 데이터는 기록 원문과 물리적으로 분리 저장됩니다", 13, SUB)])


def s09(slide):
    util(slide, "03 · 신뢰", 9)
    headline(slide, [T("학생의 마음 기록은 ", 34), T("교육청 밖으로 나가지 않습니다", 34, ACCENT, bold=True)])
    fx, fy, fw, fh = MX, 240, 520, 170
    box(slide, fx, fy, fw, fh, line=ACCENT, line_w=2.5, radius=18)
    lbl = "강원특별자치도교육청 자체 서버"
    lw = est_w(lbl, 14) + 20
    sp = box(slide, fx + 24, fy - 12, lw, 24, fill="FFFFFF")
    card_text(sp, [[T(lbl, 14, ACCENT, bold=True)]], align="c", pad=(0, 0, 0, 0), anchor="m")
    inner = [
        ("마음 기록", "감정·대화 원문 필드 단위 암호화"),
        ("AI 엔진", "서버 안에서 자체 구동 외부 전송 없음"),
        ("신호", "상담 연계용 등급·빈도만"),
    ]
    iw, ih_, igap = 150, 118, 14
    ix = fx + 28
    for title, body in inner:
        sp = box(slide, ix, fy + 26, iw, ih_, fill="F5F8FA", radius=12)
        card_text(sp, [[T(title, 15, INK, bold=True)], [T(body, 12.5, SUB)]],
                  align="c", pad=(16, 12, 12, 12), space_after=Pt(5))
        ix += iw + igap
    text(slide, fx, fy + fh + 16, fw, 26, [[
        T("외부 클라우드 ", 14, SUB), T("✕", 14, WARN, bold=True),
        T("    외부 AI 기업 ", 14, SUB), T("✕", 14, WARN, bold=True),
        T("    제3자 제공 ", 14, SUB), T("✕", 14, WARN, bold=True)]], align="c")
    pts = [
        ([T("원문은 ", 18, bold=True), T("학생 본인만", 18, ACCENT, bold=True), T(" 열람합니다", 18, bold=True)],
         "암호화 저장으로 운영자·교사·교육청 누구도 기록 원문을 볼 수 없습니다 — 학생이 안심하고 솔직해지는 전제"),
        ([T("상담교사에게는 ", 18, bold=True), T("신호만", 18, ACCENT, bold=True)],
         "위기 등급·시각·빈도만 전달 — 무엇을 썼는지는 전달되지 않습니다"),
        ([T("접근은 ", 18, bold=True), T("전부 기록", 18, ACCENT, bold=True), T("됩니다", 18, bold=True)],
         "권한 격리(학교 단위) · 전 열람 감사 로그 · 자동 백업과 즉시 파기 정책"),
    ]
    py_, px_ = 214, 690
    for title_runs, body in pts:
        box(slide, px_, py_, 3, 78, fill=LINE)
        text(slide, px_ + 18, py_, 1178 - px_ - 18, 86, [
            title_runs, [T(body, 14.5, SUB)],
        ], space_after=Pt(4))
        py_ += 96


def s10(slide):
    util(slide, "03 · 신뢰", 10)
    headline(slide, [T("AI는 ", 34), T("안전 규칙 아래에서만", 34, ACCENT, bold=True), T(" 말합니다", 34)])
    sp = box(slide, MX, 300, 120, 96, line=LINE, line_w=1.5, radius=12)
    card_text(sp, [[T("학생 입력", 17, INK, bold=True)], [T("기록 · 대화", 13.5, SUB)]],
              align="c", pad=(18, 8, 12, 8), space_after=Pt(4))
    text(slide, 222, 300, 36, 96, [[T("→", 20, "9CA3AF")]], align="c", anchor="m")
    sp = box(slide, 258, 292, 210, 112, fill="F5F8FA", line=ACCENT, line_w=1.5, radius=12)
    card_text(sp, [
        [T("① 위기 신호 판정", 17, INK, bold=True)],
        [T("앞서 본 세 겹의 신호(6장) — AI보다 먼저 규칙이 판정", 13.5, SUB)],
    ], align="c", pad=(16, 14, 12, 14), space_after=Pt(4))
    text(slide, 468, 292, 36, 112, [[T("→", 20, "9CA3AF")]], align="c", anchor="m")
    text(slide, 504, 246, 76, 90, [[T("위기 신호", 13.5, WARN, bold=True)]], align="r", anchor="m")
    sp = box(slide, 590, 248, 588, 88, fill="FDF6F5", line=WARN, line_w=1.2, radius=12)
    card_text(sp, [
        [T("AI를 거치지 않는 고정 안전 안내", 17, WARN, bold=True)],
        [T("사전 확정 문구 + 전문기관(109) 연결 — 오작동 여지 원천 차단 · 상담 연계 신호 발신", 13.5, SUB)],
    ], align="c", pad=(14, 16, 10, 16), space_after=Pt(4))
    text(slide, 504, 352, 76, 84, [[T("일반 대화", 13.5, SUB, bold=True)]], align="r", anchor="m")
    sp = box(slide, 590, 352, 588, 84, line=LINE, line_w=1.5, radius=12)
    card_text(sp, [
        [T("서버 내 AI 응답 → ② 후처리 재검증", 17, INK, bold=True)],
        [T("길이·금칙어·어투를 한 번 더 걸러서 전달", 13.5, SUB)],
    ], align="c", pad=(14, 16, 10, 16), space_after=Pt(4))
    hline(slide, MX, 600, CW)
    notes = [
        ([T("비의료 경계", 15, ACCENT, bold=True), T(" — 진단·치료를 표방하지 않습니다", 15)], MX),
        ([T("임상 전문가 검수", 15, ACCENT, bold=True), T(" — 위기 문구·사전은 검수 후 도입", 15)], 462),
        ([T("한국어 특화 LLM", 15, ACCENT, bold=True), T(" — 자체 서버 구동·외부 미전송", 15)], 822),
    ]
    for runs, x in notes:
        text(slide, x, 618, 350, 26, [runs])


def s11(slide):
    util(slide, "04 · 실행", 11)
    headline(slide, [T("시범사업 — ", 34), T("결과 보고서로 검증합니다", 34, ACCENT, bold=True)])
    steps = [
        ("STEP 1", "기준선 측정", "시범 1~2개교 · 동의 학급 — 시작 시 마음 상태 측정"),
        ("STEP 2", "앱 사용 안착", "상시 마음 케어 가동, 위기 시 전문기관 안내"),
        ("STEP 3", "상담 연계 가동", "학교·보호자 동의 아래 신호 → 상담교사 연결"),
        ("STEP 4", "학기말 결과 보고", "기준선 대비 변화와 연계 성과 보고서 제출"),
    ]
    sw, sgap, sy = 250, 25, 152
    for i, (no, title, body) in enumerate(steps):
        x = MX + i * (sw + sgap)
        box(slide, x, sy, sw, 3, fill=ACCENT)
        text(slide, x, sy + 14, sw, 110, [
            [T(no, 13, ACCENT, bold=True)],
            [T(title, 17, INK, bold=True)],
            [T(body, 13.5, SUB)],
        ], space_after=Pt(4))
    dx, dy, dw, dh = MX, 320, 620, 210
    box(slide, dx, dy, dw, dh, line=LINE, line_w=1.5, radius=14)
    text(slide, dx + 20, dy + 16, dw - 40, 22, [[T("결과 검증 대시보드 (설계 시안 — 수치는 예시)", 13.5, SUB, bold=True)]])
    widgets = [("참여 · 기록 지속률", "widget-1"), ("신호 → 연계 → 조치", "widget-2"), ("심리 지표 추이 (집단 평균)", "widget-3")]
    wx = dx + 20
    for label, img in widgets:
        box(slide, wx, dy + 48, 186, 140, fill="FAFBFC", radius=10)
        text(slide, wx + 12, dy + 58, 170, 20, [[T(label, 11.5, SUB, bold=True)]])
        pic(slide, img, wx + 13, dy + 84, 160, 70)
        wx += 200
    notes = [
        [T("개인 식별·원문 없는", 15.5, ACCENT, bold=True), T(" 집단 통계만 — 표본 하한을 지켜 산출합니다", 15.5)],
        [T("주기적 마음 상태 측정으로 ", 15.5), T("기준선 대비 추이", 15.5, ACCENT, bold=True), T("를 관찰합니다", 15.5)],
        [T("분기·학기말 ", 15.5), T("보고서(PDF)", 15.5, ACCENT, bold=True), T("로 제출 — 대시보드에서 즉시 발급", 15.5)],
    ]
    ny = 332
    for runs in notes:
        box(slide, 758, ny, 3, 48, fill=LINE)
        text(slide, 776, ny, 402, 56, [runs])
        ny += 68


def s12(slide):
    util(slide, "04 · 실행", 12)
    headline(slide, [T("추진 체계와 일정", 34)])
    text(slide, MX, 140, 300, 24, [[T("역할 분담", 16, ACCENT, bold=True)]])
    roles = [
        ("교육청", "발주 · 개인정보처리자 · 서버 소유"),
        ("수급사", "개발 · 수탁 운영 · 유지보수(SLA) · 상시 모니터링 · 분기 보고"),
        ("학교", "대상 학생·보호자 동의 · 상담교사 연계"),
    ]
    ry = 174
    for k, v in roles:
        sp = box(slide, MX, ry, 110, 46, fill="F5F8FA")
        card_text(sp, [[T(k, 15, INK, bold=True)]], pad=(0, 12, 0, 12), anchor="m")
        text(slide, MX + 124, ry, 350, 46, [[T(v, 14.5, INK)]], anchor="m")
        hline(slide, MX, ry + 46, 474)
        ry += 50
    text(slide, 622, 140, 300, 24, [[T("추진 일정", 16, ACCENT, bold=True)]])
    tsteps = [
        ("계약", "용역 범위·보안 협의", True),
        ("개발·검수", "학교 에디션 구축, 임상 전문가 검수", True),
        ("시범 운영", "1~2개교 · 1학기", False),
        ("결과 보고", "검증 보고서 제출", False),
        ("확대", "도내 단계적 확대", False),
    ]
    tw, tgap, ty = 104, 8, 178
    for i, (title, body, on) in enumerate(tsteps):
        x = 622 + i * (tw + tgap)
        box(slide, x, ty, tw - 6, 4, fill=ACCENT if on else LINE)
        text(slide, x, ty + 14, tw, 100, [
            [T(title, 14.5, INK, bold=True)], [T(body, 12, SUB)],
        ], space_after=Pt(3))
    text(slide, MX, 350, 300, 24, [[T("기대 효과", 16, ACCENT, bold=True)]])
    effects = [
        ("사각지대 커버", "상담실이 닫힌 하교 이후의 시간과, 말이 서툰 저학년의 신호까지 닿습니다"),
        ("조기 개입 기회", "연 1회 검사 사이의 공백을 365일 상시 관찰로 — 위기를 하루라도 먼저 상담으로 연결합니다"),
        ("정책 근거 축적", "시범사업 결과 보고서가 데이터 기반의 확대·예산 판단 근거가 됩니다"),
    ]
    ew, egap, ey = 345, 20, 382
    for i, (title, body) in enumerate(effects):
        x = MX + i * (ew + egap)
        sp = box(slide, x, ey, ew, 104, fill=CARD, line=CARDLINE, radius=12)
        card_text(sp, [[T(title, 15, INK, bold=True)], [T(body, 13.5, SUB)]],
                  pad=(14, 16, 10, 16), space_after=Pt(4))
    hline(slide, MX, 522, CW)
    text(slide, MX, 538, CW, 26, [[
        T('"학교 현장에서 체감할 수 있는 실질적 예방 시스템" (도교육청, 2025 실태조사 발표) — 그 시스템의 눈과 손이 되겠습니다.', 15, SUB)]])
    text(slide, MX, 572, CW, 46, [[
        T("한 명의 위기라도, ", 30, INK, bold=True),
        T("하루라도 먼저", 30, ACCENT, bold=True),
        T(" 알아차리겠습니다.", 30, INK, bold=True)]])
    src_line(slide, [T("위미(Wemii) · 제안자 이장환", 13, SUB)])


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
