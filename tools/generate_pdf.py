#!/usr/bin/env python3
from __future__ import annotations

import json
import math
import os
from pathlib import Path

import arabic_reshaper
import fitz
from bidi.algorithm import get_display
from PIL import Image, ImageDraw
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph


ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "data.json"
ATTENDANCE_PATH = ROOT / "attendance-live.json"
MAP_PDF = ROOT / "خريطة.pdf"
OUT_PATH = ROOT / "دليل هدايا العيد - الأطفال الحاضرين.pdf"
MAP_CROPPED = ROOT / "_map_group_print.png"

REGULAR_FONT = r"C:\Windows\Fonts\Cairo-SemiBold.ttf"
BOLD_FONT = r"C:\Windows\Fonts\Cairo-Bold-1.ttf"


def ar(text: str) -> str:
    text = str(text or "")
    reshaped = arabic_reshaper.reshape(text)
    return get_display(reshaped)


def register_fonts():
    pdfmetrics.registerFont(TTFont("Cairo", REGULAR_FONT))
    pdfmetrics.registerFont(TTFont("CairoBold", BOLD_FONT))


def fit_text(c: canvas.Canvas, text: str, font: str, size: float, max_width: float) -> str:
    text = str(text or "")
    if c.stringWidth(ar(text), font, size) <= max_width:
        return ar(text)
    while len(text) > 1 and c.stringWidth(ar(text + "…"), font, size) > max_width:
        text = text[:-1]
    return ar(text + "…")


def wrap_ar(c: canvas.Canvas, text: str, font: str, size: float, max_width: float, max_lines: int = 3):
    words = str(text or "").split()
    lines = []
    current = ""
    for word in words:
        trial = (current + " " + word).strip()
        if c.stringWidth(ar(trial), font, size) <= max_width:
            current = trial
        else:
            if current:
                lines.append(ar(current))
            current = word
            if len(lines) >= max_lines:
                break
    if current and len(lines) < max_lines:
        lines.append(ar(current))
    if len(lines) == max_lines:
        candidate = lines[-1]
        plain_lines = [candidate]
    return lines


def make_cropped_map():
    doc = fitz.open(MAP_PDF)
    page = doc[0]
    pix = page.get_pixmap(matrix=fitz.Matrix(2.5, 2.5), alpha=False)
    src = ROOT / "_map_full_temp.png"
    pix.save(src)
    image = Image.open(src).convert("RGB")
    # Crop to the map itself, excluding the decorative church legend/header.
    w, h = image.size
    crop = image.crop((int(w * 0.055), int(h * 0.07), int(w * 0.93), int(h * 0.91)))
    crop.save(MAP_CROPPED, quality=95)
    src.unlink(missing_ok=True)
    return crop.size


def rounded_box(c: canvas.Canvas, x, y, w, h, fill, stroke=colors.HexColor("#D8E3DF"), radius=8):
    c.setFillColor(fill)
    c.setStrokeColor(stroke)
    c.setLineWidth(0.8)
    c.roundRect(x, y, w, h, radius, fill=1, stroke=1)


def header(c: canvas.Canvas, title: str, subtitle: str = ""):
    w, h = c._pagesize
    c.setFillColor(colors.HexColor("#153F3A"))
    c.rect(0, h - 26 * mm, w, 26 * mm, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#D7B56D"))
    c.rect(0, h - 27 * mm, w, 1.2 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("CairoBold", 26)
    c.drawRightString(w - 16 * mm, h - 16 * mm, ar(title))
    if subtitle:
        c.setFont("Cairo", 12)
        c.setFillColor(colors.HexColor("#DDEBE7"))
        c.drawRightString(w - 16 * mm, h - 21.5 * mm, ar(subtitle))


def footer(c: canvas.Canvas, page_label: str = ""):
    w, _ = c._pagesize
    c.setFillColor(colors.HexColor("#738681"))
    c.setFont("Cairo", 7.5)
    c.drawString(14 * mm, 8 * mm, ar("خدمة براعم — هدايا العيد"))
    if page_label:
        c.drawRightString(w - 14 * mm, 8 * mm, ar(page_label))


def phone_text(k):
    phones = []
    if k.get("mom"):
        phones.append("الأم: " + k["mom"])
    if k.get("dad"):
        phones.append("الأب: " + k["dad"])
    return "  |  ".join(phones) if phones else "لا يوجد رقم مسجل"


def cover(c: canvas.Canvas, kids):
    w, h = A4
    c.setPageSize(A4)
    c.setFillColor(colors.HexColor("#F4F7F5"))
    c.rect(0, 0, w, h, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#153F3A"))
    c.rect(0, h - 115 * mm, w, 115 * mm, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#D7B56D"))
    c.rect(0, h - 117 * mm, w, 2 * mm, fill=1, stroke=0)

    c.setFillColor(colors.white)
    c.setFont("CairoBold", 30)
    c.drawCentredString(w / 2, h - 55 * mm, ar("دليل هدايا العيد"))
    c.setFont("Cairo", 14)
    c.drawCentredString(w / 2, h - 68 * mm, ar("خدمة براعم — المجموعات والأماكن وأرقام التواصل"))

    box_y = h - 210 * mm
    classes = {}
    for k in kids:
        classes[k["cls"]] = classes.get(k["cls"], 0) + 1
    bw = 78 * mm
    bh = 31 * mm
    gap = 12 * mm
    x_positions = [(w - (2 * bw + gap)) / 2, (w - (2 * bw + gap)) / 2 + bw + gap]
    y_positions = [box_y, box_y - 38 * mm]
    for i, (cls, count) in enumerate(sorted(classes.items())):
        x = x_positions[i % 2]
        y = y_positions[i // 2]
        rounded_box(c, x, y, bw, bh, colors.white, colors.HexColor("#D5E1DD"))
        c.setFillColor(colors.HexColor("#2F6F68"))
        c.setFont("CairoBold", 16)
        c.drawCentredString(x + bw / 2, y + 18 * mm, ar(cls))
        c.setFillColor(colors.HexColor("#738681"))
        c.setFont("Cairo", 10)
        c.drawCentredString(x + bw / 2, y + 9 * mm, ar(f"{count} طفل"))

    c.setFillColor(colors.HexColor("#153F3A"))
    c.setFont("CairoBold", 12)
    c.drawCentredString(w / 2, 42 * mm, ar("إجمالي الأطفال الذين حضروا مرة واحدة على الأقل"))
    c.setFillColor(colors.HexColor("#C49A4A"))
    c.setFont("CairoBold", 26)
    c.drawCentredString(w / 2, 28 * mm, str(len(kids)))
    c.setFillColor(colors.HexColor("#738681"))
    c.setFont("Cairo", 8)
    c.drawCentredString(w / 2, 16 * mm, ar("تم إعداد الدليل من قاعدة بيانات خدمة هدايا العيد"))
    c.showPage()


def map_point(k, map_size):
    mw, mh = map_size
    # The map crop corresponds approximately to SVG 1000x700 coordinates.
    px = (k["x"] / 1000.0) * mw
    py = ((700.0 - k["y"]) / 700.0) * mh
    return px, py


def class_map_page(c: canvas.Canvas, cls: str, kids):
    page = landscape(A4)
    c.setPageSize(page)
    w, h = page
    header(c, f"خريطة مجموعة {cls}", f"{len(kids)} طفلًا — الدبابيس تشير إلى أقرب موقع مسجل")

    margin = 14 * mm
    map_y = 38 * mm
    map_h = h - 78 * mm
    map_w = w - 2 * margin
    rounded_box(c, margin, map_y, map_w, map_h, colors.white, colors.HexColor("#D5E1DD"))
    c.drawImage(str(MAP_CROPPED), margin + 2 * mm, map_y + 2 * mm,
                width=map_w - 4 * mm, height=map_h - 4 * mm,
                preserveAspectRatio=True, anchor="c", mask="auto")

    mw, mh = map_w - 4 * mm, map_h - 4 * mm
    colors_by_zone = {
        "1": colors.HexColor("#18A6C9"), "2": colors.HexColor("#F2A51A"),
        "3": colors.HexColor("#5FAF5A"), "4": colors.HexColor("#E2C629"),
        "5": colors.HexColor("#2F74B5"), "6": colors.HexColor("#7A67A8"),
        "7": colors.HexColor("#E67E22"), "8": colors.HexColor("#D95D5D"),
        "9": colors.HexColor("#00A79D"),
    }
    locatable = [k for k in kids if k.get("x") is not None and k.get("y") is not None]
    for k in locatable:
        px, py = map_point(k, (1000, 700))
        x = margin + 2 * mm + px / 1000.0 * mw
        y = map_y + 2 * mm + py / 700.0 * mh
        color = colors_by_zone.get(str(k.get("zone")), colors.HexColor("#A2A2A2"))
        c.setFillColor(color)
        c.setStrokeColor(colors.white)
        c.setLineWidth(1.2)
        c.circle(x, y, 9, fill=1, stroke=1)
        c.setFillColor(colors.white)
        c.setFont("CairoBold", 8.5)
        c.drawCentredString(x, y - 2.8, k["id"].replace("B-", ""))

    # Compact list at the bottom.
    list_y = 14 * mm
    c.setFillColor(colors.HexColor("#153F3A"))
    c.setFont("CairoBold", 13)
    c.drawRightString(w - margin, list_y + 10 * mm, ar("الأطفال الظاهرون على الخريطة"))
    c.setFillColor(colors.HexColor("#738681"))
    c.setFont("Cairo", 11)
    shown = ", ".join(k["id"].replace("B-", "") + " " + k["name"] for k in locatable)
    wrapped = wrap_ar(c, shown, "Cairo", 11, w - 2 * margin, 2)
    yy = list_y + 7 * mm
    for line in wrapped:
        c.drawRightString(w - margin, yy, line)
        yy -= 5 * mm

    unknown = [k for k in kids if k.get("x") is None]
    if unknown:
        c.setFillColor(colors.HexColor("#9A6A23"))
        c.setFont("Cairo", 9)
        c.drawString(margin, list_y + 6 * mm,
                     ar(f"عناوين خارج نطاق الخريطة أو غير محددة: {len(unknown)}"))

    footer(c, f"مجموعة {cls}")
    c.showPage()


def card(c: canvas.Canvas, k, x, y, w, h):
    rounded_box(c, x, y, w, h, colors.white, colors.HexColor("#D8E3DF"), 10)
    c.setFillColor(colors.HexColor("#153F3A"))
    c.roundRect(x, y + h - 12 * mm, w, 12 * mm, 10, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("CairoBold", 22)
    c.drawRightString(x + w - 5 * mm, y + h - 7.8 * mm, fit_text(c, k["name"], "CairoBold", 22, w - 31 * mm))

    c.setFillColor(colors.HexColor("#D7B56D"))
    c.roundRect(x + 4 * mm, y + h - 10.2 * mm, 22 * mm, 6.5 * mm, 3, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#153F3A"))
    c.setFont("CairoBold", 12)
    c.drawCentredString(x + 15 * mm, y + h - 8 * mm, k["id"])

    photo_x = x + w - 44 * mm
    photo_y = y + h - 52 * mm
    photo_w = 36 * mm
    photo_h = 36 * mm
    if k.get("photo"):
        photo_path = ROOT / k["photo"]
        if photo_path.exists():
            c.saveState()
            c.roundRect(photo_x, photo_y, photo_w, photo_h, 4, fill=0, stroke=0)
            c.restoreState()
            c.drawImage(str(photo_path), photo_x, photo_y, width=photo_w, height=photo_h,
                        preserveAspectRatio=True, anchor="c", mask="auto")
    else:
        c.setFillColor(colors.HexColor("#EEF3F1"))
        c.roundRect(photo_x, photo_y, photo_w, photo_h, 4, fill=1, stroke=0)
        c.setFillColor(colors.HexColor("#93A69F"))
        c.setFont("CairoBold", 12)
        c.drawCentredString(photo_x + photo_w / 2, photo_y + photo_h / 2 - 2, ar("لا توجد صورة"))

    info_x = x + 5 * mm
    info_w = w - 52 * mm
    top = y + h - 18 * mm
    c.setFillColor(colors.HexColor("#2F6F68"))
    c.setFont("CairoBold", 12)
    c.drawRightString(info_x + info_w, top - 4 * mm, ar("بيانات التواصل"))
    c.setFillColor(colors.HexColor("#445B56"))
    c.setFont("Cairo", 14)
    phones = phone_text(k)
    for idx, line in enumerate(wrap_ar(c, phones, "Cairo", 14, info_w, 2)):
        c.drawRightString(info_x + info_w, top - (9 + idx * 4) * mm, line)

    attendance = int(k.get("_attendance_count", 0))
    c.setFillColor(colors.HexColor("#C49A4A"))
    c.setFont("CairoBold", 14)
    c.drawRightString(info_x + info_w, top - 18 * mm, ar(f"حضر {attendance} مرة"))

    bottom_y = y + 18 * mm
    c.setFillColor(colors.HexColor("#738681"))
    c.setFont("CairoBold", 13)
    c.drawRightString(x + w - 5 * mm, bottom_y + 24 * mm, ar("العنوان"))
    c.setFillColor(colors.HexColor("#445B56"))
    c.setFont("Cairo", 15)
    addr = k.get("addr") or "العنوان غير مسجل"
    address_lines = wrap_ar(c, addr, "Cairo", 15, w - 10 * mm, 4)
    yy = bottom_y + 18 * mm
    for line in address_lines:
        c.drawRightString(x + w - 5 * mm, yy, line)
        yy -= 8 * mm

    zone = str(k.get("zone") or "—")
    c.setFillColor(colors.HexColor("#EEF3F1"))
    c.roundRect(x + 5 * mm, bottom_y - 1 * mm, 32 * mm, 7 * mm, 3, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#153F3A"))
    c.setFont("CairoBold", 11)
    c.drawCentredString(x + 21 * mm, bottom_y + 1.2 * mm, ar("المنطقة " + zone))


def cards_page(c: canvas.Canvas, cls: str, kids, page_no: int, total_pages: int):
    c.setPageSize(A4)
    w, h = A4
    header(c, f"بطاقات أطفال مجموعة {cls}", f"الصفحة {page_no} من {total_pages}")
    margin = 12 * mm
    gap = 7 * mm
    top = h - 31 * mm
    bottom = 14 * mm
    card_h = top - bottom
    card_w = w - 2 * margin
    k = kids[0]
    x = margin
    y = bottom
    card(c, k, x, y, card_w, card_h)
    footer(c, f"{cls} — بطاقات الأطفال")
    c.showPage()


def data_table_page(c: canvas.Canvas, cls: str, kids, page_no: int, total_pages: int):
    c.setPageSize(landscape(A4))
    w, h = landscape(A4)
    header(c, f"جدول بيانات مجموعة {cls}", f"الصفحة {page_no} من {total_pages} — أطفال حضروا مرة واحدة على الأقل")

    margin = 8 * mm
    top = h - 31 * mm
    bottom = 12 * mm
    header_h = 14 * mm
    available_h = top - bottom - header_h
    row_h = 27 * mm
    cols = [18 * mm, 48 * mm, 27 * mm, 18 * mm, 16 * mm, 72 * mm, 34 * mm, 34 * mm]
    labels = ["الكود", "اسم الطفل", "الفصل", "مرات الحضور", "المنطقة", "العنوان", "رقم الأم", "رقم الأب"]

    x = w - margin
    c.setFillColor(colors.HexColor("#153F3A"))
    c.rect(margin, top - header_h, sum(cols), header_h, fill=1, stroke=0)
    for i, (width, label) in enumerate(zip(cols, labels)):
        x = margin + sum(cols[:i])
        c.setFillColor(colors.HexColor("#153F3A"))
        c.rect(x, top - header_h, width, header_h, fill=1, stroke=0)
        c.setStrokeColor(colors.HexColor("#D8E3DF"))
        c.rect(x, top - header_h, width, header_h, fill=0, stroke=1)
        c.setFillColor(colors.white)
        c.setFont("CairoBold", 9)
        c.drawCentredString(x + width / 2, top - 9 * mm, ar(label))

    y = top - header_h
    for ri, k in enumerate(kids):
        y -= row_h
        fill = colors.white if ri % 2 == 0 else colors.HexColor("#F3F7F5")
        c.setFillColor(fill)
        c.rect(margin, y, sum(cols), row_h, fill=1, stroke=0)
        values = [
            k["id"],
            k["name"],
            k["cls"],
            str(k.get("_attendance_count", 0)),
            str(k.get("zone") or "—"),
            k.get("addr") or "غير مسجل",
            k.get("mom") or "—",
            k.get("dad") or "—",
        ]
        for ci, (width, value) in enumerate(zip(cols, values)):
            x = margin + sum(cols[:ci])
            c.setStrokeColor(colors.HexColor("#D8E3DF"))
            c.rect(x, y, width, row_h, fill=0, stroke=1)
            c.setFillColor(colors.HexColor("#153F3A") if ci in (0, 1) else colors.HexColor("#445B56"))
            c.setFont("CairoBold" if ci in (0, 1) else "Cairo", 9)
            if ci == 5:
                lines = wrap_ar(c, value, "Cairo", 8.5, width - 4 * mm, 3)
                yy = y + row_h - 8 * mm
                for line in lines:
                    c.drawRightString(x + width - 2 * mm, yy, line)
                    yy -= 5 * mm
            else:
                text = fit_text(c, value, "CairoBold" if ci in (0, 1) else "Cairo", 9, width - 4 * mm)
                c.drawCentredString(x + width / 2, y + row_h / 2 - 3, text)

    footer(c, f"{cls} — جدول بيانات")
    c.showPage()


def main():
    register_fonts()
    with DATA_PATH.open("r", encoding="utf-8") as f:
        data = json.load(f)
    with ATTENDANCE_PATH.open("r", encoding="utf-8") as f:
        attendance_data = json.load(f)

    attendance = {}
    for tab in attendance_data.get("tabs", {}).values():
        for row in tab.get("rows", []):
            attendance[row[0]] = sum(value == "ح" for value in row[2:])

    kids = []
    for k in data["kids"]:
        count = attendance.get(k["id"], 0)
        if k.get("active") and count > 0:
            child = dict(k)
            child["_attendance_count"] = count
            kids.append(child)

    map_size = make_cropped_map()

    c = canvas.Canvas(str(OUT_PATH), pagesize=A4)
    c.setTitle("دليل هدايا العيد — خدمة براعم")
    c.setAuthor("خدمة براعم")
    c.setSubject("الأطفال الذين حضروا مرة واحدة على الأقل وأرقام التواصل ومواقعهم")
    cover(c, kids)

    by_class = {}
    for k in kids:
        by_class.setdefault(k["cls"], []).append(k)
    for cls in sorted(by_class):
        class_kids = sorted(by_class[cls], key=lambda k: k["id"])
        class_map_page(c, cls, class_kids)
        pages = [class_kids[i:i + 7] for i in range(0, len(class_kids), 7)]
        for i, chunk in enumerate(pages, 1):
            data_table_page(c, cls, chunk, i, len(pages))

    c.save()
    MAP_CROPPED.unlink(missing_ok=True)
    print("PDF generated successfully")


if __name__ == "__main__":
    main()
