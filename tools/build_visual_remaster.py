from __future__ import annotations

import csv
import json
import math
import os
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4, A5, A6
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path.cwd()
OUT = ROOT / "visual_remaster_package"
PDF = OUT / "01_print_pdf"
SVG = OUT / "02_svg"
ASSETS = OUT / "03_preview_png"
QA = OUT / "_qa"
NODE = Path(r"C:\Users\kimyo\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe")

FONT = "Malgun"
FONT_BOLD = "MalgunBold"

PAL = {
    "paper": "#F7F4EA",
    "cream": "#FFFDF6",
    "ink": "#1F2528",
    "muted": "#65716E",
    "line": "#D8D2C3",
    "teal": "#146C78",
    "blue": "#255C99",
    "gold": "#C4912F",
    "coral": "#D95F45",
    "mint": "#A6D8C2",
    "violet": "#6C5BA7",
    "rose": "#D9798C",
    "green": "#3F8F6B",
}

TYPE_COLORS = {"INT": PAL["teal"], "TRI": PAL["blue"], "DIA": PAL["gold"], "SEV": PAL["coral"]}
TYPE_NAMES = {"INT": "음정층", "TRI": "3화음층", "DIA": "다이아토닉층", "SEV": "7화음층"}
TYPE_ICONS = {"INT": "↕", "TRI": "△", "DIA": "Ⅰ", "SEV": "7"}
WALL_NAMES = {"M3": "장3도", "m3": "단3도", "P5": "완전5도", "d5": "감5도", "A5": "증5도", "m7": "단7도", "M7": "장7도"}


def setup() -> None:
    for folder in [PDF, SVG, ASSETS, QA]:
        folder.mkdir(parents=True, exist_ok=True)
    pdfmetrics.registerFont(TTFont(FONT, r"C:\Windows\Fonts\malgun.ttf"))
    pdfmetrics.registerFont(TTFont(FONT_BOLD, r"C:\Windows\Fonts\malgunbd.ttf"))


def load_data() -> dict:
    node = str(NODE if NODE.exists() else "node")
    raw = subprocess.check_output([node, str(ROOT / "tools" / "export_game_data.mjs")], cwd=ROOT, text=True, encoding="utf-8")
    return json.loads(raw)


def hc(key: str):
    return HexColor(PAL[key] if key in PAL else key)


def stars(card: dict) -> str:
    return "★" * int(card.get("difficulty", 1))


def wall_tokens(walls: str) -> list[str]:
    return [w.strip() for w in walls.split("+") if w.strip()]


def generic_walls(walls: str) -> str:
    tokens = wall_tokens(walls)
    groups = []
    if any(t in ["M3", "m3"] for t in tokens):
        groups.append("3도벽")
    if any(t in ["P5", "d5", "A5"] for t in tokens):
        groups.append("5도벽")
    if any(t in ["m7", "M7"] for t in tokens):
        groups.append("7도벽")
    return " + ".join(groups) if groups else "음정벽 1개"


def wall_desc(walls: str) -> str:
    return ", ".join(f"{t} {WALL_NAMES.get(t, '')}" for t in wall_tokens(walls))


def wrap(c: canvas.Canvas, text: str, width: float, font: str, size: float) -> list[str]:
    words = str(text).split()
    if not words:
        return [""]
    lines, line = [], ""
    for word in words:
        candidate = word if not line else f"{line} {word}"
        if c.stringWidth(candidate, font, size) <= width:
            line = candidate
        else:
            if line:
                lines.append(line)
            if c.stringWidth(word, font, size) <= width:
                line = word
            else:
                piece = ""
                for ch in word:
                    if c.stringWidth(piece + ch, font, size) <= width:
                        piece += ch
                    else:
                        if piece:
                            lines.append(piece)
                        piece = ch
                line = piece
    if line:
        lines.append(line)
    return lines


def draw_text(c, text, x, y, width, size, font=FONT, color=None, align="left", leading=None):
    c.setFont(font, size)
    c.setFillColor(HexColor(color or PAL["ink"]))
    leading = leading or size * 1.35
    for line in wrap(c, text, width, font, size):
        if align == "center":
            c.drawCentredString(x + width / 2, y, line)
        elif align == "right":
            c.drawRightString(x + width, y, line)
        else:
            c.drawString(x, y, line)
        y -= leading
    return y


def staff(c, x, y, w, color=PAL["line"], gap=4 * mm):
    c.setStrokeColor(HexColor(color))
    c.setLineWidth(0.35)
    for i in range(5):
        c.line(x, y + i * gap, x + w, y + i * gap)


def cut_marks(c, x, y, w, h):
    c.setStrokeColor(hc("muted"))
    c.setLineWidth(0.28)
    m = 3 * mm
    for sx in [x, x + w]:
        c.line(sx, y - m, sx, y)
        c.line(sx, y + h, sx, y + h + m)
    for sy in [y, y + h]:
        c.line(x - m, sy, x, sy)
        c.line(x + w, sy, x + w + m, sy)


def chip(c, label, x, y, color):
    c.setFillColor(HexColor(color))
    c.roundRect(x, y, 16 * mm, 7 * mm, 2.4 * mm, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 7)
    c.drawCentredString(x + 8 * mm, y + 2.1 * mm, label)


def draw_icon(c, typ, cx, cy, r):
    color = TYPE_COLORS[typ]
    c.setFillColor(HexColor(color))
    c.circle(cx, cy, r, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, r * 1.55)
    c.drawCentredString(cx, cy - r * 0.5, TYPE_ICONS[typ])


def draw_card_city(c, x, y, w, h, typ):
    color = TYPE_COLORS[typ]
    staff(c, x + 7 * mm, y + 13 * mm, w - 14 * mm, "#E6DFCF", 3.2 * mm)
    c.setStrokeColor(HexColor(color))
    c.setLineWidth(0.9)
    c.bezier(x + 10 * mm, y + 18 * mm, x + 31 * mm, y + 37 * mm, x + 48 * mm, y + 8 * mm, x + 68 * mm, y + 27 * mm)
    for i, bw in enumerate([7, 10, 8, 12]):
        bx = x + w - (32 - i * 8) * mm
        bh = (11 + i * 3) * mm
        c.setFillColor(HexColor("#F1EAD9"))
        c.rect(bx, y + 10 * mm, bw * mm, bh, stroke=0, fill=1)
        c.setStrokeColor(HexColor(color))
        c.rect(bx, y + 10 * mm, bw * mm, bh, stroke=1, fill=0)


def layer_card(c, card, x, y, side="front"):
    w, h = 120 * mm, 72 * mm
    color = TYPE_COLORS[card["type"]]
    c.setFillColor(hc("cream"))
    c.roundRect(x, y, w, h, 4 * mm, stroke=0, fill=1)
    c.setStrokeColor(hc("ink"))
    c.setLineWidth(1.0)
    c.roundRect(x, y, w, h, 4 * mm, stroke=1, fill=0)
    c.setFillColor(HexColor(color if side == "front" else PAL["ink"]))
    c.roundRect(x, y + h - 13 * mm, w, 13 * mm, 4 * mm, stroke=0, fill=1)
    if side == "front":
        draw_icon(c, card["type"], x + 11 * mm, y + h - 6.4 * mm, 4.2 * mm)
        c.setFillColor(white)
        c.setFont(FONT_BOLD, 8.5)
        c.drawString(x + 18 * mm, y + h - 8 * mm, card["id"])
        c.drawCentredString(x + w / 2, y + h - 8 * mm, TYPE_NAMES[card["type"]])
        c.drawRightString(x + w - 6 * mm, y + h - 8 * mm, stars(card))
        draw_card_city(c, x, y, w, h, card["type"])
        draw_text(c, card["problem"], x + 12 * mm, y + h - 28 * mm, w - 24 * mm, 16, FONT_BOLD, PAL["ink"], "center")
        c.setFillColor(HexColor("#EFE8D7"))
        c.roundRect(x + 8 * mm, y + 11 * mm, w - 16 * mm, 12 * mm, 3 * mm, stroke=0, fill=1)
        c.setFont(FONT_BOLD, 8.5)
        c.setFillColor(HexColor(PAL["ink"]))
        c.drawCentredString(x + w / 2, y + 15.3 * mm, f"필요 벽: {generic_walls(card['walls'])}")
        c.setFillColor(hc("muted"))
        c.setFont(FONT, 7.3)
        c.drawCentredString(x + w / 2, y + 5.5 * mm, "정답 시 지식 토큰 +1 · 앞면에는 정답 없음")
    else:
        c.setFillColor(white)
        c.setFont(FONT_BOLD, 8.5)
        c.drawString(x + 6 * mm, y + h - 8 * mm, "정답면")
        c.drawCentredString(x + w / 2, y + h - 8 * mm, card["id"])
        c.drawRightString(x + w - 6 * mm, y + h - 8 * mm, TYPE_NAMES[card["type"]])
        rows = []
        if card["type"] == "INT":
            rows = [("음정명", card["answer"]), ("벽", card["walls"]), ("해설", wall_desc(card["walls"]))]
        elif card["type"] == "SEV":
            rows = [("코드 종류", card["answer"]), ("구성음", card["notes"]), ("벽", card["walls"]), ("해설", wall_desc(card["walls"]))]
        else:
            rows = [("코드명", card["answer"]), ("구성음", card["notes"]), ("벽", card["walls"]), ("해설", wall_desc(card["walls"]))]
        yy = y + h - 23 * mm
        for label, value in rows:
            c.setFillColor(HexColor("#F0E8D7"))
            c.roundRect(x + 8 * mm, yy - 5 * mm, w - 16 * mm, 9 * mm, 2 * mm, stroke=0, fill=1)
            c.setFillColor(hc("muted"))
            c.setFont(FONT_BOLD, 7)
            c.drawString(x + 11 * mm, yy - 1.4 * mm, label)
            c.setFillColor(hc("ink"))
            c.setFont(FONT_BOLD, 8)
            c.drawString(x + 34 * mm, yy - 1.4 * mm, value)
            yy -= 11 * mm
        staff(c, x + 8 * mm, y + 8 * mm, w - 16 * mm, "#E4D9C5", 2.6 * mm)
    cut_marks(c, x, y, w, h)


def battle_card(c, card, x, y, side="front"):
    w, h = 63 * mm, 88 * mm
    color = TYPE_COLORS.get(card["type"], PAL["ink"])
    c.setFillColor(hc("cream"))
    c.roundRect(x, y, w, h, 4 * mm, stroke=0, fill=1)
    c.setStrokeColor(hc("ink"))
    c.roundRect(x, y, w, h, 4 * mm, stroke=1, fill=0)
    c.setFillColor(HexColor(color if side == "front" else PAL["ink"]))
    c.roundRect(x, y + h - 13 * mm, w, 13 * mm, 4 * mm, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 7.5)
    c.drawString(x + 5 * mm, y + h - 8 * mm, "BAT")
    c.drawRightString(x + w - 5 * mm, y + h - 8 * mm, card["id"])
    staff(c, x + 6 * mm, y + 14 * mm, w - 12 * mm, "#E4D9C5", 3 * mm)
    if side == "front":
        draw_text(c, card["problem"], x + 6 * mm, y + h - 36 * mm, w - 12 * mm, 13, FONT_BOLD, PAL["ink"], "center")
        chip(c, "10초", x + w / 2 - 8 * mm, y + 8 * mm, color)
    else:
        draw_text(c, card["answer"], x + 6 * mm, y + h - 42 * mm, w - 12 * mm, 14, FONT_BOLD, PAL["ink"], "center")
    cut_marks(c, x, y, w, h)


def paginate_cards(cards, draw_func, path, per_page, card_w, card_h, cols, side):
    c = canvas.Canvas(str(path), pagesize=A4)
    page_w, page_h = A4
    gap_x = 4 * mm
    gap_y = 5 * mm
    x0 = (page_w - cols * card_w - (cols - 1) * gap_x) / 2
    rows = math.ceil(per_page / cols)
    y0 = page_h - 12 * mm - card_h
    for i in range(0, len(cards), per_page):
        for idx, card in enumerate(cards[i : i + per_page]):
            col, row = idx % cols, idx // cols
            draw_func(c, card, x0 + col * (card_w + gap_x), y0 - row * (card_h + gap_y), side)
        c.showPage()
    c.save()


def pdf_layer_cards(data):
    paginate_cards(data["layerCards"], layer_card, PDF / "remastered_layer_cards_front.pdf", 3, 120 * mm, 72 * mm, 1, "front")
    paginate_cards(data["layerCards"], layer_card, PDF / "remastered_layer_cards_back.pdf", 3, 120 * mm, 72 * mm, 1, "back")


def pdf_battle_cards(data):
    paginate_cards(data["battleCards"], battle_card, PDF / "remastered_battle_cards_front.pdf", 9, 63 * mm, 88 * mm, 3, "front")
    paginate_cards(data["battleCards"], battle_card, PDF / "remastered_battle_cards_back.pdf", 9, 63 * mm, 88 * mm, 3, "back")


def board_face(c, board, x, y, side, points):
    size = 140 * mm
    accent = HexColor(board["accent"])
    c.setFillColor(hc("paper"))
    c.roundRect(x, y, size, size, 5 * mm, stroke=0, fill=1)
    c.setStrokeColor(hc("ink"))
    c.roundRect(x, y, size, size, 5 * mm, stroke=1, fill=0)
    for offset in [28, 44, 60, 76, 92]:
        staff(c, x + 12 * mm, y + offset * mm, size - 24 * mm, "#DDD5C5", 2.2 * mm)
    c.setStrokeColor(accent)
    c.setLineWidth(2)
    c.bezier(x + 12 * mm, y + 22 * mm, x + 42 * mm, y + 95 * mm, x + 74 * mm, y + 18 * mm, x + 126 * mm, y + 112 * mm)
    for i in range(7):
        bx = x + (18 + i * 15) * mm
        bh = (12 + (i % 3) * 8) * mm
        c.setFillColor(HexColor("#EFE8D7"))
        c.rect(bx, y + 14 * mm, 9 * mm, bh, stroke=0, fill=1)
    c.setFont(FONT_BOLD, 10)
    c.setFillColor(hc("ink"))
    c.drawString(x + 10 * mm, y + size - 14 * mm, board["front"] if side == "front" else board["back"])
    c.setFont(FONT, 7)
    c.setFillColor(hc("muted"))
    c.drawString(x + 10 * mm, y + size - 24 * mm, "연습면 10개 건설점" if side == "front" else "도전면 5개 건설점")
    for idx, (px, py) in enumerate(points, 1):
        cx, cy = x + px * mm, y + py * mm
        c.setFillColor(white)
        c.setStrokeColor(accent)
        c.setLineWidth(1.2)
        c.circle(cx, cy, 6 * mm, stroke=1, fill=1)
        c.setFillColor(hc("ink"))
        c.setFont(FONT_BOLD, 6)
        c.drawCentredString(cx, cy - 2, str(idx))
    cut_marks(c, x, y, size, size)


def pdf_boards(data):
    c = canvas.Canvas(str(PDF / "remastered_boards_key_modules.pdf"), pagesize=A4)
    page_w, page_h = A4
    x = (page_w - 140 * mm) / 2
    for board in data["game"]["boards"]:
        board_face(c, board, x, page_h - 7 * mm - 140 * mm, "front", data["game"]["practicePoints"])
        board_face(c, board, x, 7 * mm, "back", data["game"]["challengePoints"])
        c.showPage()
    c.save()


def wall_card(c, wall, x, y):
    w, h = 80 * mm, (62 if wall["size"] == "short" else 92) * mm
    c.setFillColor(hc("cream"))
    c.roundRect(x, y, w, h, 4 * mm, stroke=0, fill=1)
    c.setStrokeColor(hc("ink"))
    c.roundRect(x, y, w, h, 4 * mm, stroke=1, fill=0)
    c.setStrokeColor(hc("muted"))
    c.setDash(3, 3)
    c.line(x + w / 2, y + 5 * mm, x + w / 2, y + h - 5 * mm)
    c.setDash()
    color = PAL["teal"] if wall["size"] == "short" else PAL["blue"]
    c.setFillColor(HexColor(color))
    c.roundRect(x + 8 * mm, y + h - 24 * mm, w - 16 * mm, 15 * mm, 4 * mm, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 24)
    c.drawCentredString(x + w / 2, y + h - 20 * mm, wall["id"])
    c.setFillColor(hc("ink"))
    c.setFont(FONT_BOLD, 14)
    c.drawCentredString(x + w / 2, y + h / 2, wall["name"])
    staff(c, x + 10 * mm, y + 14 * mm, w - 20 * mm, "#E3DBC9", 3 * mm)
    c.setFillColor(hc("muted"))
    c.setFont(FONT, 8)
    c.drawCentredString(x + w / 2, y + 8 * mm, f"{wall['semitones']}반음 · {'짧은 벽' if wall['size'] == 'short' else '긴 벽'}")
    cut_marks(c, x, y, w, h)


def pdf_walls(data):
    c = canvas.Canvas(str(PDF / "remastered_interval_walls.pdf"), pagesize=A4)
    page_w, page_h = A4
    short, long = [], []
    for wall in data["game"]["intervalWalls"]:
        (short if wall["size"] == "short" else long).extend([wall] * int(wall["count"]))

    def pages(walls, rows, h_mm):
        w, h = 80 * mm, h_mm * mm
        x0 = (page_w - 2 * w - 6 * mm) / 2
        y0 = page_h - 12 * mm - h
        for chunk in [walls[i : i + rows * 2] for i in range(0, len(walls), rows * 2)]:
            for idx, wall in enumerate(chunk):
                col, row = idx % 2, idx // 2
                wall_card(c, wall, x0 + col * (w + 6 * mm), y0 - row * (h + 4 * mm))
            c.showPage()

    pages(short, 4, 62)
    pages(long, 3, 92)
    c.save()


def hero(c, name, x, y, color, icon):
    w, h = 36 * mm, 52 * mm
    c.setFillColor(HexColor(color))
    c.roundRect(x, y, w, h, 7 * mm, stroke=0, fill=1)
    c.setStrokeColor(hc("ink"))
    c.setLineWidth(1)
    c.roundRect(x, y, w, h, 7 * mm, stroke=1, fill=0)
    c.setFillColor(white)
    c.circle(x + w / 2, y + 34 * mm, 8 * mm, stroke=0, fill=1)
    c.setStrokeColor(hc("ink"))
    c.circle(x + w / 2, y + 34 * mm, 8 * mm, stroke=1, fill=0)
    c.setFillColor(hc("ink"))
    c.setFont(FONT_BOLD, 14)
    c.drawCentredString(x + w / 2, y + 29.5 * mm, icon)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 7.5)
    c.drawCentredString(x + w / 2, y + 10 * mm, name)
    cut_marks(c, x, y, w, h)


def pdf_tokens(data):
    c = canvas.Canvas(str(PDF / "remastered_tokens_reference_hero_standees.pdf"), pagesize=A4)
    page_w, page_h = A4
    c.setFillColor(hc("ink"))
    c.setFont(FONT_BOLD, 15)
    c.drawString(14 * mm, page_h - 16 * mm, "토큰·히어로 말·참고 카드")
    # Tokens
    y = page_h - 34 * mm
    for label, count, dia, color in [("♪", 40, 15, PAL["teal"]), ("≈", 8, 25, PAL["coral"]), ("지휘", 1, 35, PAL["gold"])]:
        for i in range(count):
            col, row = i % 12, i // 12
            cx = 15 * mm + col * (dia + 4) * mm + dia * mm / 2
            cy = y - row * (dia + 4) * mm - dia * mm / 2
            c.setStrokeColor(HexColor(color))
            c.circle(cx, cy, dia * mm / 2, stroke=1, fill=0)
            c.setFillColor(HexColor(color))
            c.setFont(FONT_BOLD, 7 if dia == 15 else 9)
            c.drawCentredString(cx, cy - 3, label)
        y -= (math.ceil(count / 12) * (dia + 4) + 8) * mm
    c.showPage()
    positions = [(18, 220), (62, 220), (106, 220), (150, 220)]
    heroes = [("Treble", PAL["teal"], "𝄞"), ("Bass", PAL["blue"], "𝄢"), ("Chord", PAL["gold"], "△"), ("Beat", PAL["coral"], "♪")]
    for (x, y), (name, color, icon) in zip(positions, heroes):
        hero(c, name, x * mm, y * mm, color, icon)
    for i in range(4):
        x = (18 + (i % 2) * 96) * mm
        y = (70 - (i // 2) * 56) * mm
        c.setFillColor(hc("cream"))
        c.roundRect(x, y, 82 * mm, 48 * mm, 3 * mm, stroke=1, fill=1)
        c.setFillColor(hc("ink"))
        c.setFont(FONT_BOLD, 9)
        c.drawString(x + 5 * mm, y + 38 * mm, "참고 카드")
        draw_text(c, "M3 장3도 · m3 단3도 · P5 완전5도 · d5 감5도 · A5 증5도 · m7 단7도 · M7 장7도", x + 5 * mm, y + 30 * mm, 72 * mm, 6.5, FONT, PAL["ink"])
        draw_text(c, "장3화음 M3+P5 / 단3화음 m3+P5 / 7화음은 3도+5도+7도", x + 5 * mm, y + 17 * mm, 72 * mm, 6.5, FONT, PAL["ink"])
    c.showPage()
    c.save()


def pdf_box_cover():
    c = canvas.Canvas(str(PDF / "remastered_box_cover_concept.pdf"), pagesize=A4)
    page_w, page_h = A4
    c.setFillColor(hc("paper"))
    c.rect(0, 0, page_w, page_h, stroke=0, fill=1)
    x, y, w, h = 15 * mm, 50 * mm, 180 * mm, 190 * mm
    c.setFillColor(hc("cream"))
    c.roundRect(x, y, w, h, 8 * mm, stroke=0, fill=1)
    c.setStrokeColor(hc("ink"))
    c.roundRect(x, y, w, h, 8 * mm, stroke=1, fill=0)
    c.setFillColor(hc("teal"))
    c.roundRect(x + 12 * mm, y + h - 42 * mm, w - 24 * mm, 28 * mm, 5 * mm, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 24)
    c.drawCentredString(x + w / 2, y + h - 27 * mm, "하모니 타워")
    c.setFont(FONT_BOLD, 13)
    c.drawCentredString(x + w / 2, y + h - 37 * mm, "코드 히어로 배틀")
    staff(c, x + 20 * mm, y + 102 * mm, w - 40 * mm, "#DDD5C5", 5 * mm)
    c.setStrokeColor(hc("ink"))
    c.setLineWidth(1.2)
    for i, (bx, by, col) in enumerate([(72, 88, PAL["teal"]), (94, 111, PAL["blue"]), (117, 135, PAL["gold"]), (140, 158, PAL["coral"])]):
        c.setFillColor(HexColor(col))
        c.roundRect(x + bx * mm - 18 * mm, y + by * mm - 24 * mm, 24 * mm, 36 * mm, 3 * mm, stroke=1, fill=1)
        c.setFillColor(white)
        c.setFont(FONT_BOLD, 12)
        c.drawCentredString(x + bx * mm - 6 * mm, y + by * mm - 6 * mm, ["M3", "P5", "m7", "DIA"][i])
    for i, (name, col, icon) in enumerate([("Treble", PAL["teal"], "𝄞"), ("Bass", PAL["blue"], "𝄢"), ("Chord", PAL["gold"], "△"), ("Beat", PAL["coral"], "♪")]):
        hx = x + (38 + i * 28) * mm
        hy = y + 34 * mm
        c.setFillColor(HexColor(col))
        c.circle(hx, hy + 13 * mm, 10 * mm, stroke=0, fill=1)
        c.setFillColor(white)
        c.setFont(FONT_BOLD, 12)
        c.drawCentredString(hx, hy + 9 * mm, icon)
        c.setFillColor(hc("ink"))
        c.setFont(FONT_BOLD, 6.5)
        c.drawCentredString(hx, hy - 1 * mm, name)
    c.setFillColor(hc("ink"))
    c.setFont(FONT_BOLD, 11)
    c.drawCentredString(x + w / 2, y + 20 * mm, "음정 벽을 세우고 코드 층을 올려라")
    c.setFillColor(hc("muted"))
    c.setFont(FONT, 8.5)
    c.drawCentredString(x + w / 2, y + 10 * mm, "2~4명 · 20~35분 · 초등 고학년 이상")
    c.showPage()
    c.save()


def pdf_rulebook_answer(data):
    # Remastered A5 rulebook
    c = canvas.Canvas(str(PDF / "remastered_rulebook_a5.pdf"), pagesize=A5)
    page_w, page_h = A5
    sections = [
        ("게임 소개", ["음정 벽을 고르고 코드 층을 올리며 타워를 오르는 음악이론 배틀.", "기본판 학습 범위: 음정, 3화음, 7화음, 다이아토닉 코드."]),
        ("턴 순서", data["game"]["turnSteps"]),
        ("정답 판정", ["완전 정답: 이름, 구성음, 벽 선택이 모두 맞음.", "부분 정답: 3개 중 2개가 맞음.", "오답: 모드에 따라 흔들림 토큰 또는 건설 실패."]),
        ("배틀", ["같은 레벨에 도착하면 배틀 카드 1장을 공개한다.", "완전 정답 +2, 부분 정답 +1, 오답 +0.", "동점이면 방어자가 이긴다."]),
    ]
    for title, bullets in sections:
        c.setFillColor(hc("teal"))
        c.rect(0, page_h - 22 * mm, page_w, 22 * mm, stroke=0, fill=1)
        c.setFillColor(white)
        c.setFont(FONT_BOLD, 17)
        c.drawString(12 * mm, page_h - 14 * mm, title)
        y = page_h - 34 * mm
        for bullet in bullets:
            c.setFillColor(hc("gold"))
            c.circle(15 * mm, y + 2, 1.4 * mm, stroke=0, fill=1)
            y = draw_text(c, bullet, 21 * mm, y, page_w - 33 * mm, 9, FONT, PAL["ink"])
            y -= 4 * mm
            if y < 18 * mm:
                c.showPage()
                y = page_h - 20 * mm
        c.showPage()
    c.save()
    # A6 answer book, compact
    c = canvas.Canvas(str(PDF / "remastered_answer_book_a6.pdf"), pagesize=A6)
    page_w, page_h = A6
    all_cards = data["layerCards"] + [{"id": b["id"], "problem": b["problem"], "answer": b["answer"], "walls": ""} for b in data["battleCards"]]
    for card in all_cards:
        c.setFillColor(hc("teal"))
        c.rect(0, page_h - 12 * mm, page_w, 12 * mm, stroke=0, fill=1)
        c.setFillColor(white)
        c.setFont(FONT_BOLD, 8)
        c.drawString(7 * mm, page_h - 8 * mm, card["id"])
        y = page_h - 22 * mm
        y = draw_text(c, card["problem"], 7 * mm, y, page_w - 14 * mm, 7.5, FONT, PAL["ink"])
        y -= 4 * mm
        ans = card["answer"] if "notes" not in card else f"{card['answer']} / {card.get('notes','')}"
        y = draw_text(c, f"정답: {ans}", 7 * mm, y, page_w - 14 * mm, 8, FONT_BOLD, PAL["ink"])
        if card.get("walls"):
            draw_text(c, f"벽: {card['walls']}", 7 * mm, y - 2 * mm, page_w - 14 * mm, 7.5, FONT, PAL["muted"])
        c.showPage()
    c.save()


def svg_page(path, body, w=210, h=297):
    path.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}mm" height="{h}mm" viewBox="0 0 {w} {h}"><rect width="100%" height="100%" fill="{PAL["paper"]}"/>{body}</svg>', encoding="utf-8")


def svg_card(card, x, y, side):
    color = TYPE_COLORS[card["type"]]
    out = [f'<rect x="{x}" y="{y}" width="120" height="72" rx="4" fill="{PAL["cream"]}" stroke="{PAL["ink"]}" stroke-width=".6"/>']
    out.append(f'<rect x="{x}" y="{y}" width="120" height="13" rx="4" fill="{color if side=="front" else PAL["ink"]}"/>')
    out.append(f'<text x="{x+7}" y="{y+8}" font-size="4" font-weight="700" fill="white" font-family="Malgun Gothic">{card["id"]}</text>')
    if side == "front":
        out.append(f'<text x="{x+60}" y="{y+33}" text-anchor="middle" font-size="7" font-weight="800" fill="{PAL["ink"]}" font-family="Malgun Gothic">{card["problem"]}</text>')
        out.append(f'<rect x="{x+8}" y="{y+49}" width="104" height="12" rx="3" fill="#EFE8D7"/>')
        out.append(f'<text x="{x+60}" y="{y+57}" text-anchor="middle" font-size="4" font-weight="700" fill="{PAL["ink"]}" font-family="Malgun Gothic">필요 벽: {generic_walls(card["walls"])}</text>')
    else:
        ans = card["answer"] if card["type"] == "INT" else f'{card["answer"]} / {card.get("notes","")}'
        out.append(f'<text x="{x+10}" y="{y+28}" font-size="4.5" font-weight="700" fill="{PAL["ink"]}" font-family="Malgun Gothic">정답: {ans}</text>')
        out.append(f'<text x="{x+10}" y="{y+42}" font-size="4.5" font-weight="700" fill="{PAL["ink"]}" font-family="Malgun Gothic">벽: {card["walls"]}</text>')
    return "".join(out)


def create_svgs(data):
    for side in ["front", "back"]:
        for page, chunk in enumerate([data["layerCards"][i : i + 3] for i in range(0, len(data["layerCards"]), 3)], 1):
            body = "".join(svg_card(card, 45, 12 + idx * 88, side) for idx, card in enumerate(chunk))
            svg_page(SVG / f"remastered_layer_cards_{side}_page_{page:02d}.svg", body)
    for side in ["front", "back"]:
        for page, chunk in enumerate([data["battleCards"][i : i + 9] for i in range(0, len(data["battleCards"]), 9)], 1):
            body = ""
            for idx, card in enumerate(chunk):
                col, row = idx % 3, idx // 3
                x, y = 7 + col * 67, 12 + row * 92
                color = TYPE_COLORS.get(card["type"], PAL["ink"])
                body += f'<rect x="{x}" y="{y}" width="63" height="88" rx="4" fill="{PAL["cream"]}" stroke="{PAL["ink"]}" stroke-width=".6"/>'
                body += f'<rect x="{x}" y="{y}" width="63" height="13" rx="4" fill="{color if side=="front" else PAL["ink"]}"/>'
                body += f'<text x="{x+4}" y="{y+8}" font-size="3.5" font-weight="700" fill="white" font-family="Malgun Gothic">BAT</text>'
                body += f'<text x="{x+59}" y="{y+8}" text-anchor="end" font-size="3.5" font-weight="700" fill="white" font-family="Malgun Gothic">{card["id"]}</text>'
                text = card["problem"] if side == "front" else card["answer"]
                body += f'<text x="{x+31.5}" y="{y+43}" text-anchor="middle" font-size="4.8" font-weight="800" fill="{PAL["ink"]}" font-family="Malgun Gothic">{text}</text>'
            svg_page(SVG / f"remastered_battle_cards_{side}_page_{page:02d}.svg", body)
    cover_body = f'''
<rect x="15" y="50" width="180" height="190" rx="8" fill="{PAL["cream"]}" stroke="{PAL["ink"]}"/>
<rect x="27" y="64" width="156" height="28" rx="5" fill="{PAL["teal"]}"/>
<text x="105" y="82" text-anchor="middle" font-size="12" font-weight="800" fill="white" font-family="Malgun Gothic">하모니 타워</text>
<text x="105" y="91" text-anchor="middle" font-size="6" font-weight="800" fill="white" font-family="Malgun Gothic">코드 히어로 배틀</text>
<text x="105" y="215" text-anchor="middle" font-size="5" font-weight="700" fill="{PAL["ink"]}" font-family="Malgun Gothic">음정 벽을 세우고 코드 층을 올려라</text>
'''
    svg_page(SVG / "remastered_box_cover_concept.svg", cover_body)
    icon_body = ""
    for idx, (typ, name) in enumerate(TYPE_NAMES.items()):
        x, y = 22 + idx * 43, 30
        icon_body += f'<circle cx="{x}" cy="{y}" r="12" fill="{TYPE_COLORS[typ]}"/>'
        icon_body += f'<text x="{x}" y="{y+4}" text-anchor="middle" font-size="10" font-weight="800" fill="white" font-family="Malgun Gothic">{TYPE_ICONS[typ]}</text>'
        icon_body += f'<text x="{x}" y="{y+22}" text-anchor="middle" font-size="4" font-weight="700" fill="{PAL["ink"]}" font-family="Malgun Gothic">{name}</text>'
    for idx, wall in enumerate(data["game"]["intervalWalls"]):
        x, y = 18 + (idx % 7) * 26, 88 + (idx // 7) * 32
        icon_body += f'<rect x="{x}" y="{y}" width="20" height="24" rx="3" fill="{PAL["cream"]}" stroke="{PAL["ink"]}"/>'
        icon_body += f'<text x="{x+10}" y="{y+11}" text-anchor="middle" font-size="6" font-weight="800" fill="{PAL["teal"]}" font-family="Malgun Gothic">{wall["id"]}</text>'
        icon_body += f'<text x="{x+10}" y="{y+19}" text-anchor="middle" font-size="3" fill="{PAL["ink"]}" font-family="Malgun Gothic">{wall["name"]}</text>'
    svg_page(SVG / "remastered_icon_system_and_walls.svg", icon_body)
    hero_body = ""
    for idx, (name, color, icon) in enumerate([("Treble", PAL["teal"], "𝄞"), ("Bass", PAL["blue"], "𝄢"), ("Chord", PAL["gold"], "△"), ("Beat", PAL["coral"], "♪")]):
        x, y = 22 + idx * 46, 38
        hero_body += f'<rect x="{x}" y="{y}" width="36" height="52" rx="7" fill="{color}" stroke="{PAL["ink"]}"/>'
        hero_body += f'<circle cx="{x+18}" cy="{y+17}" r="9" fill="white" stroke="{PAL["ink"]}"/>'
        hero_body += f'<text x="{x+18}" y="{y+21}" text-anchor="middle" font-size="11" font-weight="800" fill="{PAL["ink"]}" font-family="Malgun Gothic">{icon}</text>'
        hero_body += f'<text x="{x+18}" y="{y+42}" text-anchor="middle" font-size="4" font-weight="800" fill="white" font-family="Malgun Gothic">{name}</text>'
    svg_page(SVG / "remastered_hero_standees.svg", hero_body, 210, 120)
    board_body = ""
    for idx, board in enumerate(data["game"]["boards"]):
        x, y = 12 + idx * 66, 20
        board_body += f'<rect x="{x}" y="{y}" width="58" height="58" rx="4" fill="{PAL["paper"]}" stroke="{PAL["ink"]}"/>'
        board_body += f'<text x="{x+5}" y="{y+9}" font-size="4" font-weight="800" fill="{PAL["ink"]}" font-family="Malgun Gothic">{board["key"]}</text>'
        for px, py in data["game"]["practicePoints"][:10]:
            board_body += f'<circle cx="{x + px*0.38}" cy="{y + 58 - py*0.38}" r="2.1" fill="white" stroke="{board["accent"]}" stroke-width=".8"/>'
    svg_page(SVG / "remastered_board_faces_overview.svg", board_body, 210, 100)


def png_preview():
    font_b = ImageFont.truetype(r"C:\Windows\Fonts\malgunbd.ttf", 44)
    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 22)
    img = Image.new("RGB", (1200, 800), PAL["paper"])
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((70, 55, 1130, 745), radius=35, fill=PAL["cream"], outline=PAL["ink"], width=4)
    d.rounded_rectangle((140, 110, 1060, 230), radius=20, fill=PAL["teal"])
    d.text((600, 150), "하모니 타워", fill="white", font=font_b, anchor="mm")
    d.text((600, 202), "코드 히어로 배틀", fill="white", font=font, anchor="mm")
    for i, (x, y, color, label) in enumerate([(400, 400, PAL["teal"], "M3"), (530, 330, PAL["blue"], "P5"), (660, 430, PAL["gold"], "m7"), (790, 350, PAL["coral"], "DIA")]):
        d.rounded_rectangle((x - 48, y - 82, x + 48, y + 82), radius=15, fill=color, outline=PAL["ink"], width=3)
        d.text((x, y), label, fill="white", font=font_b, anchor="mm")
    d.text((600, 660), "음정 벽을 고르고 코드 층을 올리는 음악이론 배틀", fill=PAL["ink"], font=font, anchor="mm")
    img.save(ASSETS / "remastered_box_cover_preview.png")
    card = Image.new("RGB", (1200, 720), PAL["paper"])
    d = ImageDraw.Draw(card)
    d.rounded_rectangle((80, 70, 1120, 650), radius=42, fill=PAL["cream"], outline=PAL["ink"], width=5)
    d.rounded_rectangle((80, 70, 1120, 175), radius=42, fill=PAL["teal"])
    d.ellipse((126, 92, 206, 172), fill="white")
    d.text((166, 132), "↕", fill=PAL["teal"], font=font_b, anchor="mm")
    d.text((245, 130), "INT-01", fill="white", font=font, anchor="lm")
    d.text((600, 130), "음정층", fill="white", font=font, anchor="mm")
    d.text((1045, 130), "★", fill="white", font=font_b, anchor="mm")
    d.text((600, 335), "C에서 E까지의 음정은?", fill=PAL["ink"], font=font_b, anchor="mm")
    d.rounded_rectangle((180, 490, 1020, 585), radius=24, fill="#EFE8D7")
    d.text((600, 540), "필요 벽: 음정벽 1개", fill=PAL["ink"], font=font, anchor="mm")
    d.text((600, 625), "정답 시 지식 토큰 +1 · 앞면에는 정답 없음", fill=PAL["muted"], font=font, anchor="mm")
    card.save(ASSETS / "remastered_layer_card_sample.png")


def validate(data):
    files = [p for p in OUT.rglob("*") if p.is_file() and p.name != "manifest.json"]
    with (QA / "visual_remaster_validation.csv").open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(["file", "ext", "bytes", "status"])
        for p in files:
            writer.writerow([str(p.relative_to(OUT)).replace("\\", "/"), p.suffix, p.stat().st_size, "OK" if p.stat().st_size > 0 else "FAIL"])
    manifest = {
        "title": "하모니 타워: 코드 히어로 배틀 visual remaster",
        "source_principle": "원작 고유 요소 배제, 가독성 원리만 음악 도시 테마로 전이",
        "counts": {
            "layer_cards": len(data["layerCards"]),
            "battle_cards": len(data["battleCards"]),
            "walls": sum(int(w["count"]) for w in data["game"]["intervalWalls"]),
            "pdf_files": len(list(PDF.glob("*.pdf"))),
            "svg_files": len(list(SVG.glob("*.svg"))),
            "png_files": len(list(ASSETS.glob("*.png"))),
        },
        "files": [str(p.relative_to(OUT)).replace("\\", "/") for p in files],
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest


def main():
    setup()
    data = load_data()
    pdf_layer_cards(data)
    pdf_battle_cards(data)
    pdf_boards(data)
    pdf_walls(data)
    pdf_tokens(data)
    pdf_box_cover()
    pdf_rulebook_answer(data)
    create_svgs(data)
    png_preview()
    manifest = validate(data)
    print(json.dumps(manifest["counts"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
