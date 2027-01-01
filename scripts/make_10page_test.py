# -*- coding: utf-8 -*-
"""10 صفحات صور زي ملف المستخدم بالظبط — أسماء «زياد محمد حامد» في الصفحة 10 بس
عشان نثبت إن الـ AI بيبعت كل الصفحات دلوقتي (الحد القديم كان 8 وصفحة 10 كانت بتضيع)"""
from PIL import Image, ImageDraw, ImageFont
import os, json

W, H = 1000, 1400
AR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
f_big = ImageFont.truetype(AR, 36)
f_med = ImageFont.truetype(AR, 28)
f_small = ImageFont.truetype(AR, 22)

def atext(d, xy, t, font, fill="#111", anchor="mm"):
    d.text(xy, t, font=font, fill=fill, anchor=anchor, direction="rtl", language="ar")

def draw_page(rows, page_no, subtitle="قائمة بأسماء الطلاب — فرقة 4 — كلية العلوم"):
    img = Image.new("RGB", (W, H), "#ffffff")
    d = ImageDraw.Draw(img)
    atext(d, (W//2, 60), subtitle, f_big)
    atext(d, (W//2, 115), f"عام دراسي 2025/2024 — الفصل الدراسي الأول — تاريخ 25/10/2026", f_med, "#333")
    x_name, x_no, x_st = 620, 900, 220
    y = 210
    d.rectangle([60, y-25, 940, y+25], fill="#dbeafe")
    atext(d, (x_no, y), rows[0][0], f_med)
    atext(d, (x_name, y), rows[0][1], f_med)
    atext(d, (x_st, y), rows[0][2], f_med)
    y += 60
    for no, name, st in rows[1:]:
        d.line([60, y+26, 940, y+26], fill="#94a3b8", width=1)
        atext(d, (x_no, y), no, f_med)
        atext(d, (x_name, y), name, f_med)
        atext(d, (x_st, y), st, f_med)
        y += 64
    atext(d, (W//2, H-70), f"— صفحة {page_no} من 10 —", f_small, "#666")
    return img

page1 = [("م", "الاسم", "حالة القيد"),
         ("1", "أحمد سيد عبد الرحمن علي", "مسجل"),
         ("2", "محمود خالد إبراهيم حسن", "مسجل"),
         ("3", "ياسمين طارق مصطفى عادل", "مسجل"),
         ("4", "كريم عادل شوقي فهمي", "مسجل"),
         ("5", "نورهان سامي متولي عبد الله", "مسجل"),
         ("6", "عمر حسين فاروق سليمان", "مسجل"),
         ("7", "هبة محمد رشدي الزامل", "مسجل"),
         ("8", "طارق منير عبد اللطيف حماد", "مسجل")]

def mid_rows(seed, count=8):
    firsts = ["سارة", "منى", "هشام", "أمير", "دينا", "رنا", "شريف", "ميادة", "أيمن", "لمياء"]
    mids = ["محمد", "عبد الله", "السيد", "كامل", "مرسي", "جمال", "شعبان", "فتحي", "زكي", "عصام"]
    lasts = ["الشريف", "عبد العال", "الجندي", "السقا", "حجازي", "العتربي", "شلبي", "بدوي", "فهمي", "عادل"]
    rows = [("م", "الاسم", "حالة القيد")]
    for i in range(count):
        k = seed + i
        rows.append((str((k % 29) + 2), f"{firsts[k % 10]} {mids[(k*3) % 10]} {lasts[(k*7) % 10]}", "مسجل"))
    return rows

page10 = [("م", "الاسم", "حالة القيد"),
          ("29", "زياد محمد حامد عايش توفيق", "مسجل"),
          ("21", "زياد محمد حامد عيسى توفيق", "مسجل"),
          ("27", "زياد محمد حامد عبد الحميد عيسى", "مسجل"),
          ("8",  "زياد محمد حامد السيد عيسى", "مسجل"),
          ("16", "أحمد سيد عبد الرحمن علي", "مسجل"),
          ("24", "زياد وليد محمد محمود", "مسجل")]

all_pages = [page1] + [mid_rows(s) for s in range(1, 9)] + [page10]
os.makedirs("public/ai-pages", exist_ok=True)
for i, rows in enumerate(all_pages, 1):
    img = draw_page(rows, i)
    p = f"public/ai-pages/page-{i:02d}.png"
    img.save(p, optimize=True)
    print(p, os.path.getsize(p), "bytes")
json.dump({"pages": 10}, open("public/ai-pages/info.json", "w"))
print("DONE — 10 pages")
