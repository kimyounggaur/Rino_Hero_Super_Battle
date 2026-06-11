from __future__ import annotations

import csv
import html
import json
import math
import os
import subprocess
from pathlib import Path

from reportlab.lib.colors import HexColor, black, white
from reportlab.lib.pagesizes import A4, A5, A6
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path.cwd()
OUT = ROOT / "production_package"
PDF_DIR = OUT / "01_print_pdf"
SVG_DIR = OUT / "02_svg"
DATA_DIR = OUT / "03_excel_csv"
DOC_DIR = OUT / "04_documents"
MFG_DIR = OUT / "05_manufacturer"
QA_DIR = OUT / "_qa"

NODE_EXE = Path(
    os.environ.get(
        "CODEX_NODE",
        r"C:\Users\kimyo\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe",
    )
)

FONT_REG = "Malgun"
FONT_BOLD = "MalgunBold"

COLORS = {
    "ink": HexColor("#1D211F"),
    "muted": HexColor("#66706B"),
    "line": HexColor("#D7DED8"),
    "paper": HexColor("#FFFFFF"),
    "wash": HexColor("#F4F6F5"),
    "INT": HexColor("#2F8F83"),
    "TRI": HexColor("#2F65B0"),
    "DIA": HexColor("#B98519"),
    "SEV": HexColor("#B95536"),
    "BAT": HexColor("#1D211F"),
    "red": HexColor("#B54848"),
    "blue": HexColor("#2F65B0"),
    "gold": HexColor("#B98519"),
}

TYPE_LABELS = {
    "INT": "음정층",
    "TRI": "3화음층",
    "DIA": "다이아토닉층",
    "SEV": "7화음층",
}

WALL_NAMES = {
    "M3": "장3도",
    "m3": "단3도",
    "P5": "완전5도",
    "d5": "감5도",
    "A5": "증5도",
    "m7": "단7도",
    "M7": "장7도",
}


def ensure_dirs() -> None:
    for folder in [OUT, PDF_DIR, SVG_DIR, DATA_DIR, DOC_DIR, MFG_DIR, QA_DIR]:
        folder.mkdir(parents=True, exist_ok=True)


def register_fonts() -> None:
    regular = Path(r"C:\Windows\Fonts\malgun.ttf")
    bold = Path(r"C:\Windows\Fonts\malgunbd.ttf")
    pdfmetrics.registerFont(TTFont(FONT_REG, str(regular)))
    pdfmetrics.registerFont(TTFont(FONT_BOLD, str(bold)))


def load_data() -> dict:
    node = str(NODE_EXE if NODE_EXE.exists() else "node")
    raw = subprocess.check_output(
        [node, str(ROOT / "tools" / "export_game_data.mjs")],
        cwd=ROOT,
        text=True,
        encoding="utf-8",
    )
    data = json.loads(raw)
    (DATA_DIR / "game_data.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return data


def difficulty(card: dict) -> str:
    return "★" * int(card.get("difficulty", 1))


def wall_tokens(walls: str) -> list[str]:
    return [token.strip() for token in walls.split("+") if token.strip()]


def generic_wall_label(walls: str) -> str:
    tokens = wall_tokens(walls)
    groups = []
    if any(token in {"M3", "m3"} for token in tokens):
        groups.append("3도벽")
    if any(token in {"P5", "d5", "A5"} for token in tokens):
        groups.append("5도벽")
    if any(token in {"m7", "M7"} for token in tokens):
        groups.append("7도벽")
    return " + ".join(groups) if groups else "음정벽 1개"


def wall_explanation(walls: str) -> str:
    return ", ".join(f"{token} {WALL_NAMES.get(token, '')}".strip() for token in wall_tokens(walls))


def card_answer_name(card: dict) -> str:
    if card["type"] == "INT":
        return card["answer"]
    return card["answer"]


def chunked(items: list, size: int) -> list[list]:
    return [items[index : index + size] for index in range(0, len(items), size)]


def wrap_pdf(c: canvas.Canvas, text: str, width: float, font: str, size: float) -> list[str]:
    words = str(text).split()
    if not words:
        return [""]
    lines = []
    current = ""
    for word in words:
        candidate = word if not current else f"{current} {word}"
        if c.stringWidth(candidate, font, size) <= width:
            current = candidate
        else:
            if current:
                lines.append(current)
            if c.stringWidth(word, font, size) <= width:
                current = word
            else:
                current = ""
                piece = ""
                for char in word:
                    candidate_piece = f"{piece}{char}"
                    if c.stringWidth(candidate_piece, font, size) <= width:
                        piece = candidate_piece
                    else:
                        if piece:
                            lines.append(piece)
                        piece = char
                current = piece
    if current:
        lines.append(current)
    return lines


def draw_wrapped(
    c: canvas.Canvas,
    text: str,
    x: float,
    top: float,
    width: float,
    size: float,
    font: str = FONT_REG,
    leading: float | None = None,
    align: str = "left",
    color=COLORS["ink"],
) -> float:
    c.setFont(font, size)
    c.setFillColor(color)
    leading = leading or size * 1.35
    y = top
    for line in wrap_pdf(c, text, width, font, size):
        if align == "center":
            c.drawCentredString(x + width / 2, y, line)
        elif align == "right":
            c.drawRightString(x + width, y, line)
        else:
            c.drawString(x, y, line)
        y -= leading
    return y


def draw_badge(c: canvas.Canvas, text: str, x: float, y: float, w: float, h: float, fill) -> None:
    c.setFillColor(fill)
    c.roundRect(x, y, w, h, 4, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 7)
    c.drawCentredString(x + w / 2, y + h / 2 - 2, text)


def draw_cut_mark(c: canvas.Canvas, x: float, y: float, w: float, h: float) -> None:
    c.setStrokeColor(COLORS["muted"])
    c.setLineWidth(0.35)
    mark = 4 * mm
    for sx in [x, x + w]:
        c.line(sx, y - mark, sx, y)
        c.line(sx, y + h, sx, y + h + mark)
    for sy in [y, y + h]:
        c.line(x - mark, sy, x, sy)
        c.line(x + w, sy, x + w + mark, sy)


def draw_layer_card_front(c: canvas.Canvas, card: dict, x: float, y: float, w: float, h: float) -> None:
    color = COLORS[card["type"]]
    c.setStrokeColor(COLORS["ink"])
    c.setLineWidth(1.2)
    c.roundRect(x, y, w, h, 4, stroke=1, fill=0)
    c.setFillColor(color)
    c.roundRect(x, y + h - 8 * mm, w, 8 * mm, 4, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 8)
    c.drawString(x + 5 * mm, y + h - 5.3 * mm, card["id"])
    c.drawCentredString(x + w / 2, y + h - 5.3 * mm, TYPE_LABELS[card["type"]])
    c.drawRightString(x + w - 5 * mm, y + h - 5.3 * mm, difficulty(card))

    draw_wrapped(c, card["problem"], x + 10 * mm, y + h - 25 * mm, w - 20 * mm, 17, FONT_BOLD, align="center")
    c.setFillColor(HexColor("#F7FAF8"))
    c.roundRect(x + 8 * mm, y + 14 * mm, w - 16 * mm, 12 * mm, 3, stroke=0, fill=1)
    c.setFillColor(COLORS["ink"])
    c.setFont(FONT_BOLD, 9)
    c.drawCentredString(x + w / 2, y + 18.1 * mm, f"필요 벽: {generic_wall_label(card['walls'])}")
    c.setFillColor(COLORS["muted"])
    c.setFont(FONT_REG, 8)
    c.drawCentredString(x + w / 2, y + 6 * mm, "정답 시 지식 토큰 +1")
    draw_cut_mark(c, x, y, w, h)


def draw_layer_card_back(c: canvas.Canvas, card: dict, x: float, y: float, w: float, h: float) -> None:
    c.setStrokeColor(COLORS["ink"])
    c.setLineWidth(1.2)
    c.roundRect(x, y, w, h, 4, stroke=1, fill=0)
    c.setFillColor(COLORS["ink"])
    c.roundRect(x, y + h - 8 * mm, w, 8 * mm, 4, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 8)
    c.drawString(x + 5 * mm, y + h - 5.3 * mm, "정답")
    c.drawCentredString(x + w / 2, y + h - 5.3 * mm, card["id"])
    c.drawRightString(x + w - 5 * mm, y + h - 5.3 * mm, TYPE_LABELS[card["type"]])

    rows = []
    if card["type"] == "INT":
        rows = [("음정명", card["answer"]), ("벽", card["walls"]), ("해설", wall_explanation(card["walls"]))]
    elif card["type"] == "SEV":
        rows = [
            ("코드 종류", card["answer"]),
            ("구성음", card["notes"]),
            ("벽", card["walls"]),
            ("해설", wall_explanation(card["walls"])),
        ]
    else:
        rows = [
            ("코드명", card["answer"]),
            ("구성음", card["notes"]),
            ("벽", card["walls"]),
            ("해설", wall_explanation(card["walls"])),
        ]

    row_h = 10.5 * mm
    top = y + h - 17 * mm
    for label, value in rows:
        c.setFillColor(HexColor("#F7FAF8"))
        c.roundRect(x + 7 * mm, top - row_h + 1.5 * mm, w - 14 * mm, row_h - 2 * mm, 2.5, stroke=0, fill=1)
        c.setFillColor(COLORS["muted"])
        c.setFont(FONT_BOLD, 7)
        c.drawString(x + 10 * mm, top - 5.5 * mm, label)
        c.setFillColor(COLORS["ink"])
        c.setFont(FONT_BOLD, 8.5)
        draw_wrapped(c, value, x + 33 * mm, top - 5.5 * mm, w - 43 * mm, 8.5, FONT_BOLD)
        top -= row_h
    draw_cut_mark(c, x, y, w, h)


def create_layer_pdf(cards: list[dict], side: str) -> Path:
    path = PDF_DIR / f"layer_cards_{side}.pdf"
    c = canvas.Canvas(str(path), pagesize=A4)
    page_w, page_h = A4
    card_w, card_h = 120 * mm, 72 * mm
    gap = 7 * mm
    x = (page_w - card_w) / 2
    for page_cards in chunked(cards, 3):
        c.setTitle(f"코드 층 카드 {side}")
        for row, card in enumerate(page_cards):
            y = page_h - 16 * mm - card_h - row * (card_h + gap)
            if side == "front":
                draw_layer_card_front(c, card, x, y, card_w, card_h)
            else:
                draw_layer_card_back(c, card, x, y, card_w, card_h)
        footer(c, f"코드 층 카드 {side} · 120mm x 72mm")
        c.showPage()
    c.save()
    return path


def draw_battle_card(c: canvas.Canvas, card: dict, x: float, y: float, w: float, h: float, side: str) -> None:
    color = COLORS.get(card["type"], COLORS["BAT"]) if side == "front" else COLORS["ink"]
    c.setStrokeColor(COLORS["ink"])
    c.setLineWidth(1.0)
    c.roundRect(x, y, w, h, 4, stroke=1, fill=0)
    c.setFillColor(color)
    c.roundRect(x, y + h - 8 * mm, w, 8 * mm, 4, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 7.5)
    c.drawString(x + 4 * mm, y + h - 5.3 * mm, "BAT")
    c.drawRightString(x + w - 4 * mm, y + h - 5.3 * mm, card["id"])
    if side == "front":
        draw_wrapped(c, card["problem"], x + 6 * mm, y + h - 30 * mm, w - 12 * mm, 14, FONT_BOLD, align="center")
        c.setFillColor(COLORS["muted"])
        c.setFont(FONT_REG, 7)
        c.drawCentredString(x + w / 2, y + 6 * mm, "10초 안에 답하기")
    else:
        draw_wrapped(c, card["answer"], x + 6 * mm, y + h - 42 * mm, w - 12 * mm, 15, FONT_BOLD, align="center")
    draw_cut_mark(c, x, y, w, h)


def create_battle_pdf(cards: list[dict], side: str) -> Path:
    path = PDF_DIR / f"battle_cards_{side}.pdf"
    c = canvas.Canvas(str(path), pagesize=A4)
    page_w, page_h = A4
    card_w, card_h = 63 * mm, 88 * mm
    gap_x, gap_y = 3 * mm, 4 * mm
    x0 = (page_w - card_w * 3 - gap_x * 2) / 2
    y0 = page_h - 10 * mm - card_h
    for page_cards in chunked(cards, 9):
        for index, card in enumerate(page_cards):
            col, row = index % 3, index // 3
            x = x0 + col * (card_w + gap_x)
            y = y0 - row * (card_h + gap_y)
            draw_battle_card(c, card, x, y, card_w, card_h, side)
        footer(c, f"배틀 카드 {side} · 63mm x 88mm")
        c.showPage()
    c.save()
    return path


def footer(c: canvas.Canvas, text: str) -> None:
    page_w, _ = c._pagesize
    c.setFillColor(COLORS["muted"])
    c.setFont(FONT_REG, 7)
    c.drawCentredString(page_w / 2, 5 * mm, text)


def draw_board_face(c: canvas.Canvas, board: dict, x: float, y: float, side: str) -> None:
    size = 140 * mm
    accent = HexColor(board["accent"])
    title = board["front"] if side == "front" else board["back"]
    subtitle = "연습면 10개 건설점" if side == "front" else "도전면 5개 건설점"
    points = DATA["game"]["practicePoints"] if side == "front" else DATA["game"]["challengePoints"]

    c.setStrokeColor(accent)
    c.setLineWidth(1.4)
    c.setFillColor(HexColor("#FBFCFB"))
    c.roundRect(x, y, size, size, 5, stroke=1, fill=1)
    c.setStrokeColor(HexColor("#CDD5D0"))
    for offset in [40, 54, 68, 82, 96]:
        yy = y + size - offset * mm
        c.line(x + 10 * mm, yy, x + size - 10 * mm, yy)
    c.setStrokeColor(accent)
    c.setLineWidth(1.8)
    c.bezier(x + 16 * mm, y + 28 * mm, x + 42 * mm, y + 60 * mm, x + 52 * mm, y + 12 * mm, x + 78 * mm, y + 48 * mm)
    c.bezier(x + 78 * mm, y + 48 * mm, x + 93 * mm, y + 70 * mm, x + 104 * mm, y + 82 * mm, x + 124 * mm, y + 112 * mm)
    c.setFillColor(COLORS["ink"])
    c.setFont(FONT_BOLD, 10)
    c.drawString(x + 10 * mm, y + size - 14 * mm, title)
    c.setFont(FONT_REG, 7)
    c.setFillColor(COLORS["muted"])
    c.drawString(x + 10 * mm, y + size - 25 * mm, subtitle)
    c.setFont(FONT_BOLD, 6)
    for index, (px, py) in enumerate(points, start=1):
        cx = x + px * mm
        cy = y + py * mm
        c.setFillColor(white)
        c.setStrokeColor(accent)
        c.setLineWidth(1.2)
        c.circle(cx, cy, 6 * mm, stroke=1, fill=1)
        c.setFillColor(COLORS["ink"])
        c.drawCentredString(cx, cy - 2, str(index))
    draw_cut_mark(c, x, y, size, size)


def create_boards_pdf() -> Path:
    path = PDF_DIR / "boards_key_modules.pdf"
    c = canvas.Canvas(str(path), pagesize=A4)
    page_w, page_h = A4
    x = (page_w - 140 * mm) / 2
    for board in DATA["game"]["boards"]:
        draw_board_face(c, board, x, page_h - 7 * mm - 140 * mm, "front")
        draw_board_face(c, board, x, 7 * mm, "back")
        footer(c, f"{board['key']} 보드 · 앞면/뒷면 · 140mm x 140mm")
        c.showPage()
    c.save()
    return path


def draw_wall_card(c: canvas.Canvas, wall: dict, x: float, y: float, w: float, h: float) -> None:
    c.setStrokeColor(COLORS["ink"])
    c.setLineWidth(1.0)
    c.roundRect(x, y, w, h, 4, stroke=1, fill=0)
    c.setStrokeColor(COLORS["muted"])
    c.setDash(3, 3)
    c.line(x + w / 2, y + 4 * mm, x + w / 2, y + h - 4 * mm)
    c.setDash()
    c.setFillColor(COLORS["ink"])
    c.setFont(FONT_BOLD, 28)
    c.drawCentredString(x + w / 2, y + h / 2 + 10 * mm, wall["id"])
    c.setFont(FONT_BOLD, 13)
    c.drawCentredString(x + w / 2, y + h / 2 - 4 * mm, wall["name"])
    c.setFont(FONT_REG, 8)
    c.setFillColor(COLORS["muted"])
    label = f"{wall['semitones']}반음 · {'짧은 벽' if wall['size'] == 'short' else '긴 벽'}"
    c.drawCentredString(x + w / 2, y + 8 * mm, label)
    draw_cut_mark(c, x, y, w, h)


def create_walls_pdf() -> Path:
    path = PDF_DIR / "interval_walls.pdf"
    c = canvas.Canvas(str(path), pagesize=A4)
    page_w, page_h = A4
    short = []
    long = []
    for wall in DATA["game"]["intervalWalls"]:
        target = short if wall["size"] == "short" else long
        target.extend([wall] * int(wall["count"]))

    def draw_wall_pages(walls: list[dict], card_w_mm: int, card_h_mm: int, rows: int, label: str) -> None:
        card_w, card_h = card_w_mm * mm, card_h_mm * mm
        gap_x, gap_y = 5 * mm, 4 * mm
        per_page = rows * 2
        x0 = (page_w - card_w * 2 - gap_x) / 2
        y0 = page_h - 12 * mm - card_h
        for page_walls in chunked(walls, per_page):
            for index, wall in enumerate(page_walls):
                col, row = index % 2, index // 2
                draw_wall_card(c, wall, x0 + col * (card_w + gap_x), y0 - row * (card_h + gap_y), card_w, card_h)
            footer(c, f"{label} · {card_w_mm}mm x {card_h_mm}mm")
            c.showPage()

    draw_wall_pages(short, 80, 62, 4, "짧은 음정 벽")
    draw_wall_pages(long, 80, 92, 3, "긴 음정 벽")
    c.save()
    return path


def draw_token_sheet(c: canvas.Canvas) -> None:
    page_w, page_h = A4
    c.setFont(FONT_BOLD, 14)
    c.setFillColor(COLORS["ink"])
    c.drawString(14 * mm, page_h - 16 * mm, "토큰·주사위 라벨")

    def circle_tokens(label: str, count: int, diameter_mm: int, x0: float, y0: float, color, per_row: int) -> float:
        d = diameter_mm * mm
        gap = 3 * mm
        for index in range(count):
            col, row = index % per_row, index // per_row
            cx = x0 + col * (d + gap) + d / 2
            cy = y0 - row * (d + gap) - d / 2
            c.setStrokeColor(color)
            c.setLineWidth(1.0)
            c.circle(cx, cy, d / 2, stroke=1, fill=0)
            c.setFillColor(color)
            c.setFont(FONT_BOLD, 8 if diameter_mm < 25 else 10)
            c.drawCentredString(cx, cy - 3, label)
        return y0 - math.ceil(count / per_row) * (d + gap)

    y = page_h - 28 * mm
    c.setFillColor(COLORS["muted"])
    c.setFont(FONT_BOLD, 9)
    c.drawString(14 * mm, y + 5 * mm, "지식 토큰 40개 · 15mm")
    y = circle_tokens("지", 40, 15, 14 * mm, y, COLORS["INT"], 10) - 6 * mm
    c.drawString(14 * mm, y + 5 * mm, "흔들림 토큰 8개 · 25mm")
    y = circle_tokens("흔", 8, 25, 14 * mm, y, COLORS["red"], 6) - 6 * mm
    c.drawString(14 * mm, y + 5 * mm, "하모니 배지 1개 · 35mm")
    y = circle_tokens("하모니", 1, 35, 14 * mm, y, COLORS["gold"], 4) - 6 * mm
    c.drawString(70 * mm, y + 41 * mm, "플레이어 말 라벨 4개")
    for index, label in enumerate(["1P", "2P", "3P", "4P"]):
        x = 70 * mm + index * 24 * mm
        c.setStrokeColor(COLORS["ink"])
        c.roundRect(x, y + 13 * mm, 20 * mm, 25 * mm, 4, stroke=1, fill=0)
        c.setFillColor(COLORS["ink"])
        c.setFont(FONT_BOLD, 10)
        c.drawCentredString(x + 10 * mm, y + 25 * mm, label)

    c.setFillColor(COLORS["muted"])
    c.setFont(FONT_BOLD, 9)
    c.drawString(14 * mm, 38 * mm, "멜로디 이동 주사위 라벨")
    dice_labels = ["-1", "0", "+1", "+1", "+2", "+3"]
    for index, label in enumerate(dice_labels):
        x = 14 * mm + index * 18 * mm
        c.setStrokeColor(COLORS["ink"])
        c.rect(x, 18 * mm, 16 * mm, 16 * mm)
        c.setFillColor(COLORS["ink"])
        c.setFont(FONT_BOLD, 10)
        c.drawCentredString(x + 8 * mm, 24 * mm, label)
    footer(c, "토큰·주사위 라벨")


def draw_reference_card(c: canvas.Canvas, x: float, y: float, index: int) -> None:
    w, h = 90 * mm, 120 * mm
    c.setStrokeColor(COLORS["ink"])
    c.roundRect(x, y, w, h, 4, stroke=1, fill=0)
    c.setFillColor(COLORS["ink"])
    c.roundRect(x, y + h - 8 * mm, w, 8 * mm, 4, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 8)
    c.drawString(x + 4 * mm, y + h - 5.3 * mm, "참고 카드")
    c.drawRightString(x + w - 4 * mm, y + h - 5.3 * mm, f"{index}/4")
    top = y + h - 16 * mm
    sections = [
        ("음정 벽", "M3 장3도 · m3 단3도 · P5 완전5도 · d5 감5도 · A5 증5도 · m7 단7도 · M7 장7도"),
        ("3화음", "장3화음 M3+P5 / 단3화음 m3+P5 / 감3화음 m3+d5 / 증3화음 M3+A5"),
        ("7화음", "Major7 M3+P5+M7 / Dominant7 M3+P5+m7 / Minor7 m3+P5+m7 / Half-dim7 m3+d5+m7"),
        ("장조 다이아토닉", "I Major, ii minor, iii minor, IV Major, V Major, vi minor, vii° diminished"),
    ]
    for title, body in sections:
        c.setFillColor(COLORS["ink"])
        c.setFont(FONT_BOLD, 9)
        c.drawString(x + 5 * mm, top, title)
        top -= 5 * mm
        top = draw_wrapped(c, body, x + 5 * mm, top, w - 10 * mm, 7.5, FONT_REG) - 3 * mm
    draw_cut_mark(c, x, y, w, h)


def create_tokens_reference_pdf() -> Path:
    path = PDF_DIR / "tokens_dice_reference_cards.pdf"
    c = canvas.Canvas(str(path), pagesize=A4)
    draw_token_sheet(c)
    c.showPage()
    page_w, page_h = A4
    positions = [
        (12 * mm, page_h - 12 * mm - 120 * mm),
        (108 * mm, page_h - 12 * mm - 120 * mm),
        (12 * mm, 20 * mm),
        (108 * mm, 20 * mm),
    ]
    for index, (x, y) in enumerate(positions, start=1):
        draw_reference_card(c, x, y, index)
    footer(c, "플레이어 참고 카드 · 90mm x 120mm")
    c.showPage()
    c.save()
    return path


def make_rulebook_pages() -> list[tuple[str, list[str]]]:
    return [
        ("게임 소개", ["음정 벽을 고르고 코드 층을 올리며 타워를 오르는 교육형 덱스터리티 보드게임.", "인원 2~4명, 시간 20~35분, 대상은 초등 고학년 이상 또는 기초 음악이론 학습자."]),
        ("구성품", [f"{name}: {count} ({size})" for name, count, size in [(row[0], row[1], row[2]) for row in DATA['game']['components']]]),
        ("게임 준비", ["조성 보드판 3장을 중앙에 놓고 첫 게임은 연습면을 사용한다.", "코드 층 카드 48장을 섞어 각 플레이어에게 3장씩 나누고 공개 시장 3장을 펼친다.", "음정 벽, 토큰, 주사위, 말, 하모니 배지를 모두가 닿는 곳에 둔다."]),
        ("한 턴의 순서", DATA["game"]["turnSteps"]),
        ("정답 판정", ["완전 정답: 이름, 구성음, 벽 선택이 모두 맞음. 건설 가능, 지식 토큰 1개.", "부분 정답: 3개 중 2개가 맞음. 건설 가능, 지식 토큰 없음.", "오답: 모드에 따라 건설 불가 또는 흔들림 토큰 추가."]),
        ("벽 세우기", ["보드 위에서는 건설점에 닿게 세운다.", "이미 놓인 층 카드 위에는 자유롭게 벽을 세울 수 있다.", "층 카드는 가능한 한 수평으로 놓고 다른 층 카드 자체를 지지대로 삼지 않는다.", "기본 모드는 양손, 대회 모드는 한 손만 사용한다."]),
        ("멜로디 이동", [f"{face['face']}: {face['text']}" for face in DATA["game"]["melodyDie"]]),
        ("코드 배틀", ["같은 레벨에 다른 말이 있으면 배틀이 발생한다.", "공격자와 방어자는 주사위를 굴리고 배틀 카드 1장을 10초 안에 답한다.", "완전 정답 +2, 부분 정답 +1, 오답 +0. 동점이면 방어자가 이긴다."]),
        ("종료와 승리", ["타워 붕괴, 카드 더미 소진, 지식 토큰 10개, 수업 시간 종료 중 하나가 발생하면 게임이 끝난다.", "기본 승리는 하모니 배지 보유자. 배지 보유자가 직접 무너뜨리면 나머지 플레이어 전원이 공동 승리."]),
        ("난이도 모드", [f"{mode['name']}: {mode['cards']}" for key, mode in DATA["game"]["modes"].items() if key != "all"]),
    ]


def create_rulebook_pdf() -> Path:
    path = PDF_DIR / "rulebook_a5.pdf"
    c = canvas.Canvas(str(path), pagesize=A5)
    page_w, page_h = A5
    pages = make_rulebook_pages()
    for title, bullets in pages:
        c.setFillColor(COLORS["ink"])
        c.setFont(FONT_BOLD, 17)
        c.drawString(14 * mm, page_h - 18 * mm, title)
        c.setStrokeColor(COLORS["INT"])
        c.setLineWidth(1.4)
        c.line(14 * mm, page_h - 23 * mm, page_w - 14 * mm, page_h - 23 * mm)
        y = page_h - 35 * mm
        for bullet in bullets:
            c.setFillColor(COLORS["INT"])
            c.circle(17 * mm, y + 2, 1.3 * mm, stroke=0, fill=1)
            y = draw_wrapped(c, bullet, 22 * mm, y, page_w - 36 * mm, 9, FONT_REG)
            y -= 4 * mm
            if y < 18 * mm:
                footer(c, "룰북 v0.1")
                c.showPage()
                y = page_h - 18 * mm
        footer(c, "룰북 v0.1")
        c.showPage()
    c.save()
    return path


def create_answer_book_pdf() -> Path:
    path = PDF_DIR / "answer_book_a6.pdf"
    c = canvas.Canvas(str(path), pagesize=A6)
    page_w, page_h = A6
    all_rows = []
    for card in DATA["layerCards"]:
        answer = card["answer"] if card["type"] == "INT" else f"{card['answer']} / {card['notes']}"
        all_rows.append((card["id"], card["problem"], answer, card["walls"]))
    for card in DATA["battleCards"]:
        all_rows.append((card["id"], card["problem"], card["answer"], ""))
    for row in all_rows:
        c.setFillColor(COLORS["ink"])
        c.setFont(FONT_BOLD, 9)
        c.drawString(8 * mm, page_h - 10 * mm, row[0])
        c.setFont(FONT_REG, 7.5)
        y = draw_wrapped(c, row[1], 8 * mm, page_h - 20 * mm, page_w - 16 * mm, 7.5, FONT_REG)
        c.setFillColor(COLORS["INT"])
        c.setFont(FONT_BOLD, 8)
        y -= 3 * mm
        y = draw_wrapped(c, f"정답: {row[2]}", 8 * mm, y, page_w - 16 * mm, 8, FONT_BOLD)
        if row[3]:
            y -= 2 * mm
            c.setFillColor(COLORS["muted"])
            draw_wrapped(c, f"벽: {row[3]}", 8 * mm, y, page_w - 16 * mm, 7.5, FONT_REG)
        footer(c, "정답 소책자")
        c.showPage()
    c.save()
    return path


def create_playtest_pdf() -> Path:
    path = PDF_DIR / "playtest_protocol.pdf"
    c = canvas.Canvas(str(path), pagesize=A4)
    page_w, page_h = A4
    c.setFont(FONT_BOLD, 18)
    c.setFillColor(COLORS["ink"])
    c.drawString(14 * mm, page_h - 16 * mm, "플레이테스트 프로토콜")
    y = page_h - 30 * mm
    c.setFont(FONT_BOLD, 11)
    c.drawString(14 * mm, y, "1차 테스트 목표")
    y -= 8 * mm
    for item, target in DATA["game"]["testTargets"]:
        c.setFont(FONT_REG, 9)
        c.drawString(18 * mm, y, f"{item}: {target}")
        y -= 6 * mm
    y -= 4 * mm
    c.setFont(FONT_BOLD, 11)
    c.drawString(14 * mm, y, "기록지")
    y -= 8 * mm
    for row in DATA["game"]["playtestRows"]:
        c.setStrokeColor(COLORS["line"])
        c.rect(14 * mm, y - 4 * mm, page_w - 28 * mm, 8 * mm)
        c.setFillColor(COLORS["ink"])
        c.setFont(FONT_REG, 8.5)
        c.drawString(17 * mm, y - 1 * mm, row)
        y -= 8 * mm
        if y < 18 * mm:
            footer(c, "플레이테스트 기록지")
            c.showPage()
            y = page_h - 16 * mm
    footer(c, "플레이테스트 기록지")
    c.showPage()
    c.save()
    return path


def create_box_cover_pdf() -> Path:
    path = PDF_DIR / "box_cover_concept.pdf"
    c = canvas.Canvas(str(path), pagesize=A4)
    page_w, page_h = A4
    x, y, w, h = 15 * mm, 55 * mm, 180 * mm, 180 * mm
    c.setFillColor(HexColor("#F6F8F7"))
    c.rect(0, 0, page_w, page_h, stroke=0, fill=1)
    c.setFillColor(white)
    c.roundRect(x, y, w, h, 8, stroke=0, fill=1)
    c.setStrokeColor(COLORS["ink"])
    c.setLineWidth(1.6)
    c.roundRect(x, y, w, h, 8, stroke=1, fill=0)
    c.setFillColor(COLORS["INT"])
    c.roundRect(x + 10 * mm, y + h - 42 * mm, w - 20 * mm, 26 * mm, 5, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont(FONT_BOLD, 23)
    c.drawCentredString(x + w / 2, y + h - 28 * mm, "하모니 타워")
    c.setFont(FONT_BOLD, 14)
    c.drawCentredString(x + w / 2, y + h - 37 * mm, "코드 히어로 배틀")
    c.setFillColor(COLORS["ink"])
    c.setFont(FONT_BOLD, 13)
    c.drawCentredString(x + w / 2, y + h - 58 * mm, "음정 벽을 세우고 코드 층을 올려라")
    c.setStrokeColor(COLORS["line"])
    for offset in range(72, 132, 12):
        c.line(x + 22 * mm, y + h - offset * mm, x + w - 22 * mm, y + h - offset * mm)
    c.setStrokeColor(COLORS["INT"])
    c.setLineWidth(2)
    c.line(x + 40 * mm, y + 58 * mm, x + 140 * mm, y + 102 * mm)
    for idx, label in enumerate(["M3", "P5", "m7"]):
        bx = x + 44 * mm + idx * 34 * mm
        by = y + 48 * mm + idx * 15 * mm
        c.setStrokeColor(COLORS["ink"])
        c.roundRect(bx, by, 24 * mm, 34 * mm, 3, stroke=1, fill=0)
        c.setFillColor(COLORS["ink"])
        c.setFont(FONT_BOLD, 14)
        c.drawCentredString(bx + 12 * mm, by + 16 * mm, label)
    c.setFillColor(COLORS["muted"])
    c.setFont(FONT_REG, 9)
    c.drawCentredString(x + w / 2, y + 18 * mm, "2~4명 · 20~35분 · 초등 고학년 이상")
    footer(c, "박스 표지 시안 · 독자 그래픽")
    c.showPage()
    c.save()
    return path


def svg_text(x, y, text, size=4, weight="400", fill="#1D211F", anchor="start") -> str:
    return (
        f'<text x="{x:.2f}" y="{y:.2f}" font-size="{size}" font-weight="{weight}" '
        f'fill="{fill}" text-anchor="{anchor}" font-family="Malgun Gothic, Arial">{html.escape(str(text))}</text>'
    )


def svg_wrapped(x, y, text, width_chars=28, size=4, weight="400", fill="#1D211F", anchor="start") -> str:
    chunks = []
    line = ""
    for word in str(text).split():
        candidate = word if not line else f"{line} {word}"
        if len(candidate) <= width_chars:
            line = candidate
        else:
            chunks.append(line)
            line = word
    if line:
        chunks.append(line)
    return "\n".join(svg_text(x, y + index * size * 1.35, chunk, size, weight, fill, anchor) for index, chunk in enumerate(chunks))


def write_svg_page(path: Path, width_mm: float, height_mm: float, body: str) -> None:
    path.write_text(
        f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width_mm}mm" height="{height_mm}mm" viewBox="0 0 {width_mm} {height_mm}">
<rect width="100%" height="100%" fill="#FFFFFF"/>
{body}
</svg>
''',
        encoding="utf-8",
    )


def svg_layer_card(card: dict, x: float, y: float, side: str) -> str:
    w, h = 120, 72
    color = {"INT": "#2F8F83", "TRI": "#2F65B0", "DIA": "#B98519", "SEV": "#B95536"}[card["type"]]
    body = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="#FFFFFF" stroke="#1D211F" stroke-width="0.7"/>']
    body.append(f'<rect x="{x}" y="{y}" width="{w}" height="8" rx="4" fill="{color if side == "front" else "#1D211F"}"/>')
    if side == "front":
        body.append(svg_text(x + 5, y + 5.4, card["id"], 3.2, "700", "#FFFFFF"))
        body.append(svg_text(x + w / 2, y + 5.4, TYPE_LABELS[card["type"]], 3.2, "700", "#FFFFFF", "middle"))
        body.append(svg_text(x + w - 5, y + 5.4, difficulty(card), 3.2, "700", "#FFFFFF", "end"))
        body.append(svg_wrapped(x + w / 2, y + 28, card["problem"], 22, 7, "800", "#1D211F", "middle"))
        body.append(f'<rect x="{x + 9}" y="{y + 47}" width="{w - 18}" height="12" rx="2" fill="#F4F6F5"/>')
        body.append(svg_text(x + w / 2, y + 55, f"필요 벽: {generic_wall_label(card['walls'])}", 4, "700", "#1D211F", "middle"))
        body.append(svg_text(x + w / 2, y + 67, "정답 시 지식 토큰 +1", 3.2, "400", "#66706B", "middle"))
    else:
        body.append(svg_text(x + 5, y + 5.4, "정답", 3.2, "700", "#FFFFFF"))
        rows = [("정답", card_answer_name(card)), ("구성음", card.get("notes", "")), ("벽", card["walls"]), ("해설", wall_explanation(card["walls"]))]
        yy = y + 18
        for label, value in rows:
            if value:
                body.append(f'<rect x="{x + 8}" y="{yy - 6}" width="{w - 16}" height="9" rx="2" fill="#F4F6F5"/>')
                body.append(svg_text(x + 11, yy, label, 3, "700", "#66706B"))
                body.append(svg_text(x + 34, yy, value, 3.3, "700", "#1D211F"))
                yy += 12
    return "\n".join(body)


def create_layer_svgs(cards: list[dict], side: str) -> list[Path]:
    paths = []
    for page_no, page_cards in enumerate(chunked(cards, 3), start=1):
        body = []
        for row, card in enumerate(page_cards):
            body.append(svg_layer_card(card, 45, 12 + row * 88, side))
        path = SVG_DIR / f"layer_cards_{side}_page_{page_no:02d}.svg"
        write_svg_page(path, 210, 297, "\n".join(body))
        paths.append(path)
    return paths


def svg_battle_card(card: dict, x: float, y: float, side: str) -> str:
    w, h = 63, 88
    color = {"INT": "#2F8F83", "TRI": "#2F65B0", "DIA": "#B98519", "SEV": "#B95536"}.get(card["type"], "#1D211F")
    body = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="#FFFFFF" stroke="#1D211F" stroke-width="0.7"/>']
    body.append(f'<rect x="{x}" y="{y}" width="{w}" height="8" rx="4" fill="{color if side == "front" else "#1D211F"}"/>')
    body.append(svg_text(x + 4, y + 5.4, "BAT", 3, "700", "#FFFFFF"))
    body.append(svg_text(x + w - 4, y + 5.4, card["id"], 3, "700", "#FFFFFF", "end"))
    if side == "front":
        body.append(svg_wrapped(x + w / 2, y + 40, card["problem"], 15, 5.2, "800", "#1D211F", "middle"))
        body.append(svg_text(x + w / 2, y + 80, "10초 안에 답하기", 3, "400", "#66706B", "middle"))
    else:
        body.append(svg_wrapped(x + w / 2, y + 43, card["answer"], 14, 5.2, "800", "#1D211F", "middle"))
    return "\n".join(body)


def create_battle_svgs(cards: list[dict], side: str) -> list[Path]:
    paths = []
    for page_no, page_cards in enumerate(chunked(cards, 9), start=1):
        body = []
        for index, card in enumerate(page_cards):
            col, row = index % 3, index // 3
            body.append(svg_battle_card(card, 7 + col * 67, 12 + row * 92, side))
        path = SVG_DIR / f"battle_cards_{side}_page_{page_no:02d}.svg"
        write_svg_page(path, 210, 297, "\n".join(body))
        paths.append(path)
    return paths


def create_simple_svgs() -> list[Path]:
    paths = []
    cover = []
    cover.append('<rect x="15" y="55" width="180" height="180" rx="8" fill="#FFFFFF" stroke="#1D211F"/>')
    cover.append('<rect x="25" y="70" width="160" height="26" rx="5" fill="#2F8F83"/>')
    cover.append(svg_text(105, 86, "하모니 타워", 11, "800", "#FFFFFF", "middle"))
    cover.append(svg_text(105, 94, "코드 히어로 배틀", 6, "800", "#FFFFFF", "middle"))
    cover.append(svg_text(105, 118, "음정 벽을 세우고 코드 층을 올려라", 5.2, "700", "#1D211F", "middle"))
    for index, label in enumerate(["M3", "P5", "m7"]):
        cover.append(f'<rect x="{65 + index * 28}" y="{145 + index * 10}" width="22" height="34" rx="3" fill="#FFFFFF" stroke="#1D211F"/>')
        cover.append(svg_text(76 + index * 28, 164 + index * 10, label, 7, "800", "#1D211F", "middle"))
    cover.append(svg_text(105, 218, "2~4명 · 20~35분 · 초등 고학년 이상", 4, "400", "#66706B", "middle"))
    path = SVG_DIR / "box_cover_concept.svg"
    write_svg_page(path, 210, 297, "\n".join(cover))
    paths.append(path)
    return paths


def write_csv_file(path: Path, headers: list[str], rows: list[list]) -> Path:
    with path.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        writer.writerow(headers)
        writer.writerows(rows)
    return path


def create_csv_data() -> list[Path]:
    paths = []
    layer_rows = []
    for card in DATA["layerCards"]:
        layer_rows.append(
            [
                card["id"],
                TYPE_LABELS[card["type"]],
                card["type"],
                card["problem"],
                card["answer"],
                card.get("notes", ""),
                card["walls"],
                generic_wall_label(card["walls"]),
                difficulty(card),
                wall_explanation(card["walls"]),
            ]
        )
    paths.append(
        write_csv_file(
            DATA_DIR / "card_master_layer_cards.csv",
            ["ID", "카드종류", "유형", "앞면문제", "정답/코드명", "구성음", "필요벽", "앞면벽표시", "난이도", "해설"],
            layer_rows,
        )
    )
    battle_rows = [[card["id"], card["type"], card["problem"], card["answer"]] for card in DATA["battleCards"]]
    paths.append(write_csv_file(DATA_DIR / "card_master_battle_cards.csv", ["ID", "유형", "문제", "정답"], battle_rows))

    bom_rows = []
    for name, count, size in DATA["game"]["components"]:
        material = "300g~350g 무광 카드지" if "카드" in name or "벽" in name else "보드지/목재/아크릴"
        bom_rows.append([name, count, size, material, "기본판 필수"])
    paths.append(write_csv_file(DATA_DIR / "bom_parts_list.csv", ["구성품", "수량", "권장크기", "권장재질", "비고"], bom_rows))

    wall_rows = [[wall["id"], wall["name"], wall["semitones"], wall["size"], wall["count"]] for wall in DATA["game"]["intervalWalls"]]
    paths.append(write_csv_file(DATA_DIR / "wall_inventory.csv", ["벽기호", "이름", "반음수", "물리분류", "수량"], wall_rows))

    paths.append(
        write_csv_file(
            DATA_DIR / "playtest_record_sheet.csv",
            ["항목", "기록"],
            [[row, ""] for row in DATA["game"]["playtestRows"]],
        )
    )
    paths.append(
        write_csv_file(
            DATA_DIR / "production_checklist.csv",
            ["검수항목", "상태", "메모"],
            [[item, "미검수", ""] for item in DATA["game"]["productionChecklist"]],
        )
    )
    edge_cases = [
        ["벽 부족", "기본 모드", "같은 물리 크기의 빈 벽을 가져와 해당 음정으로 선언한다."],
        ["벽 부족", "대회 모드", "벽이 부족하면 그 카드는 사용할 수 없다."],
        ["구성음은 맞고 벽은 틀림", "기본 모드", "부분 정답으로 처리하고 지식 토큰은 주지 않는다."],
        ["이명동음 표기", "초급 수업", "선생님 판단으로 허용 가능하나 다이아토닉 학습에서는 조표 표기를 우선한다."],
        ["7화음이 너무 어려움", "입문/기본", "처음에는 제외하거나 Cmaj7, G7, Am7만 먼저 넣는다."],
        ["타워 조기 붕괴", "전체", "연습면 사용, 130mm x 80mm 층 카드, 흔들림 토큰 제거로 보정한다."],
    ]
    paths.append(write_csv_file(DATA_DIR / "edge_case_rulings.csv", ["상황", "적용모드", "판정"], edge_cases))
    return paths


def create_docs() -> list[Path]:
    docs = []
    readme = f"""# 하모니 타워: 코드 히어로 배틀 제작 패키지

생성 목적: 설계서와 단계별 개발 문서를 기준으로 실물 보드게임 제작에 필요한 문서, 엑셀형 데이터, PDF, SVG를 한 번에 제공한다.

## 폴더 구조

- `01_print_pdf`: A4/A5/A6 인쇄용 PDF
- `02_svg`: 재편집 가능한 SVG 시트
- `03_excel_csv`: 카드 마스터, BOM, 검수표, 테스트 기록 CSV와 XLSX
- `04_documents`: 제품 정의, 규칙, 테스트, 출시 문서
- `05_manufacturer`: 제조업체 전달용 치수·공차·패키지 문서

## 기본판 범위

포함: 음정, 3화음, 7화음, 다이아토닉 코드  
제외: 기능화성, 종지, 리듬, 전위, 9화음 이상 텐션 코드

## 바로 제작할 것

1. `layer_cards_front/back.pdf`를 300g~350g 무광 카드지에 인쇄한다.
2. `interval_walls.pdf`를 300g 무광 카드지에 인쇄하고 중앙 점선을 접는다.
3. `boards_key_modules.pdf`를 1.5mm~2mm 보드지에 부착한다.
4. `tokens_dice_reference_cards.pdf`에서 토큰, 주사위 라벨, 참고 카드를 제작한다.
5. `rulebook_a5.pdf`와 `answer_book_a6.pdf`를 함께 사용한다.
"""
    docs.append(write_text(DOC_DIR / "README.md", readme))

    product = """# 21단계 제품 정의서 확정

## 제품명

하모니 타워: 코드 히어로 배틀

## 제품 정의

플레이어가 음악 히어로가 되어 음정 벽을 선택하고 코드 층 카드를 쌓으며 타워를 오르는 교육형 덱스터리티 보드게임이다.

## 핵심 가치

- 화음은 음정으로 쌓인다는 개념을 손으로 체험한다.
- 정답 발화, 물리 건설, 말 이동, 배틀이 하나의 턴 안에서 반복된다.
- 수업 시간 40분 안에 설명과 플레이를 함께 운영할 수 있다.

## MVP 구성

코드 층 카드 48장, 배틀 카드 36장, 짧은 음정 벽 32장, 긴 음정 벽 40장, 보드판 3장, 말 4개, 하모니 배지 1개, 지식 토큰 40개, 주사위 3개, 참고 카드 4장, 룰북 1부, 정답지 1부.
"""
    docs.append(write_text(DOC_DIR / "21_product_definition.md", product))

    rules = """# 9~13단계 규칙·판정·점수·예시 확정

## 게임 준비

보드판 3장, 코드 층 카드 덱, 공개 시장 3장, 음정 벽, 토큰, 말, 배지를 준비한다.

## 한 턴 진행

카드 선택 → 답 말하기 → 음정 벽 선택 → 벽 세우기 → 층 카드 올리기 → 흔들림 토큰 확인 → 멜로디 이동 → 코드 배틀 확인 → 하모니 배지 확인 → 카드 보충.

## 성공·실패 판정

완전 정답은 이름, 구성음, 벽 선택을 모두 맞힌 경우다. 부분 정답은 3개 중 2개가 맞은 경우다. 오답은 모드에 따라 건설 불가 또는 흔들림 토큰으로 처리한다.

## 점수

지식 토큰 1점, 하모니 배지 3점, 코드 배틀 승리 1점, 7화음 완전 정답 추가 1점, 다이아토닉 완전 정답 추가 1점, 타워 붕괴 유발 -2점, 배지 보유자 붕괴 유발 -4점.
"""
    docs.append(write_text(DOC_DIR / "09_13_rules_scoring_examples.md", rules))

    lesson = """# 14단계 수업용 진행안

## 40분 수업안

| 시간 | 활동 | 목표 |
|---:|---|---|
| 5분 | 오늘의 공식 설명 | M3, m3, P5 복습 |
| 5분 | 예시 카드 3장 풀이 | 답변 형식 익히기 |
| 20분 | 게임 플레이 | 반복 적용 |
| 5분 | 내가 만든 코드 3개 적기 | 기억 고정 |
| 5분 | 오답 카드 다시 풀기 | 피드백 |

## 4주 커리큘럼

1주차: 장3도, 단3도, 완전5도  
2주차: 감5도, 증5도, 감/증화음  
3주차: C/G/F 장조 다이아토닉 코드  
4주차: 7화음 기본
"""
    docs.append(write_text(DOC_DIR / "14_lesson_plan.md", lesson))

    rhythm = """# 24단계 리듬 정답 사전 제작 판정

## 기본판 판정

설계서 0-1에 따라 리듬은 기본판에서 제외한다. 따라서 기본판 생산 패키지에는 리듬 카드와 리듬 정답 사전을 넣지 않는다.

## 확장팩 보류안

리듬 확장팩을 만들 때는 박자표, 음가, 쉼표, 리듬 패턴 읽기, 리듬 배틀 카드를 별도 덱으로 설계한다. 기본판 카드 마스터와 혼합하지 않는다.
"""
    docs.append(write_text(DOC_DIR / "24_rhythm_answer_dictionary_deferred.md", rhythm))

    launch = """# 31~37단계 출시 전략·게이트·체크리스트

## 가격·구성 전략

수업용 PnP, 소량 제작 키트, 완제품 기본판의 3단계로 구분한다. 초판은 좁고 명확한 기본판만 판매한다.

## 출시 게이트

- 카드 오류 0개
- 기본 모드 35분 이하
- 평균 8층 이상 쌓임
- 배틀 1판당 3회 이상
- 룰북만 읽고 플레이 가능
- 상표/그래픽 혼동 없음

## 홍보 메시지

음악이론을 손으로 쌓는 코드 배틀. 장3도와 단3도, 3화음과 7화음이 타워가 되는 수업용 보드게임.
"""
    docs.append(write_text(DOC_DIR / "31_37_launch_strategy_gate_checklist.md", launch))

    mfg = """# 25·29단계 생산용 치수·공차 및 제조업체 전달 문서

## 카드 치수

- 코드 층 카드: 120mm x 72mm, 권장 공차 ±0.5mm
- 배틀 카드: 63mm x 88mm, 권장 공차 ±0.4mm
- 짧은 음정 벽: 80mm x 62mm, 중앙 세로 접기선
- 긴 음정 벽: 80mm x 92mm, 중앙 세로 접기선
- 보드판: 140mm x 140mm, 건설점 지름 12mm

## 재질

층 카드 300g~350g 무광 카드지, 벽 카드 300g 무광 카드지, 보드판 1.5mm~2mm 보드지, 토큰 1.5mm 보드지 또는 목재.

## 후가공

카드 모서리 라운딩, 벽 카드 중앙 오시선, 보드판 양면 합지, 토큰 도무송, 주사위 스티커 부착.

## 납품 검수

카드 수량, 앞뒤 매칭, 색상 구분, 벽 수량, 보드 건설점 위치, 접기선 위치, 룰북/정답지 포함 여부를 확인한다.
"""
    docs.append(write_text(MFG_DIR / "25_29_manufacturer_brief_dimensions_tolerance.md", mfg))

    package = """# 28단계 박스·트레이·상세페이지·고객지원 정책

## 박스

표지 전면은 독자적인 음악 도시와 음정 벽 이미지를 사용한다. 원작 캐릭터, 로고, 삽화, 문구는 사용하지 않는다.

## 트레이

큰 카드 슬롯 1개, 배틀 카드 슬롯 1개, 벽 카드 슬롯 2개, 토큰/주사위 소형 칸 2개, 보드판 수납 공간 1개로 구성한다.

## 상세페이지 핵심 문구

화음을 외우는 대신 쌓아 보세요. 음정 벽을 고르고 코드 층을 올리며 음악이론을 몸으로 익히는 수업용 보드게임.

## 고객지원

카드 오류 신고, 누락 부품 요청, 룰 FAQ, 수업 운영 자료 다운로드를 제공한다.
"""
    docs.append(write_text(MFG_DIR / "28_box_tray_detail_page_support.md", package))
    return docs


def write_text(path: Path, content: str) -> Path:
    path.write_text(content.strip() + "\n", encoding="utf-8")
    return path


def create_svgs() -> list[Path]:
    paths = []
    paths += create_layer_svgs(DATA["layerCards"], "front")
    paths += create_layer_svgs(DATA["layerCards"], "back")
    paths += create_battle_svgs(DATA["battleCards"], "front")
    paths += create_battle_svgs(DATA["battleCards"], "back")
    paths += create_simple_svgs()
    return paths


def create_pdfs() -> list[Path]:
    pdfs = [
        create_layer_pdf(DATA["layerCards"], "front"),
        create_layer_pdf(DATA["layerCards"], "back"),
        create_battle_pdf(DATA["battleCards"], "front"),
        create_battle_pdf(DATA["battleCards"], "back"),
        create_boards_pdf(),
        create_walls_pdf(),
        create_tokens_reference_pdf(),
        create_rulebook_pdf(),
        create_answer_book_pdf(),
        create_playtest_pdf(),
        create_box_cover_pdf(),
    ]
    return pdfs


def write_manifest(files: list[Path]) -> Path:
    manifest = {
        "title": DATA["game"]["title"],
        "version": DATA["game"]["version"],
        "counts": {
            "layer_cards": len(DATA["layerCards"]),
            "battle_cards": len(DATA["battleCards"]),
            "walls": sum(int(wall["count"]) for wall in DATA["game"]["intervalWalls"]),
            "boards": len(DATA["game"]["boards"]),
            "pdf_files": len([path for path in files if path.suffix.lower() == ".pdf"]),
            "svg_files": len([path for path in files if path.suffix.lower() == ".svg"]),
            "csv_files": len([path for path in files if path.suffix.lower() == ".csv"]),
        },
        "files": [str(path.relative_to(OUT)).replace("\\", "/") for path in files if path.exists()],
    }
    path = OUT / "manifest.json"
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def validate_outputs(files: list[Path]) -> Path:
    rows = []
    for path in files:
        rows.append([str(path.relative_to(OUT)), path.suffix, path.stat().st_size if path.exists() else 0, "OK" if path.exists() and path.stat().st_size > 0 else "FAIL"])
    validation = write_csv_file(QA_DIR / "package_validation.csv", ["파일", "확장자", "바이트", "상태"], rows)
    failures = [row for row in rows if row[-1] != "OK"]
    if failures:
        raise RuntimeError(f"Output validation failed: {failures[:3]}")
    return validation


def main() -> None:
    ensure_dirs()
    register_fonts()
    global DATA
    DATA = load_data()

    files = []
    files.extend(create_csv_data())
    files.extend(create_docs())
    files.extend(create_svgs())
    files.extend(create_pdfs())
    validation = validate_outputs(files)
    files.append(validation)
    files.append(write_manifest(files))

    print(json.dumps({"output": str(OUT), "files": len(files)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    DATA = {}
    main()
