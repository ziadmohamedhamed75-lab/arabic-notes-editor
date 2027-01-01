# -*- coding: utf-8 -*-
"""Small test PDF that mimics the user's scanned lesson: 6 A4 pages,
each with big visible text (like a Word lesson screenshot)."""
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from io import BytesIO
import os

FONT = "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf"
FONTI = "/usr/share/fonts/truetype/freefont/FreeSans.ttf"

pages_txt = [
    ("PAGE 1 - User", "The User: person who uses the computer", "Programmers - Data entry - System analyst"),
    ("PAGE 2 - Hardware", "Hardware = physical parts", "Keyboard - Mouse - Hard disk - Printer"),
    ("PAGE 3 - Software", "Software = programs & instructions", "Python - Microsoft Word"),
    ("PAGE 4 - Data", "Data = raw facts - 29 January 1994", "Processed data = Information"),
    ("PAGE 5 - Characteristics", "Characteristics of Computer", "Speed - Accuracy - Storage"),
    ("PAGE 6 - Summary", "Computer System = Hardware + Software", "Input - Process - Output"),
]

buf = BytesIO()
c = canvas.Canvas(buf, pagesize=(595, 842))
for i, (title, l2, l3) in enumerate(pages_txt):
    img = Image.new("RGB", (1240, 1754), "#ffffff")
    d = ImageDraw.Draw(img)
    f1 = ImageFont.truetype(FONT, 92)
    f2 = ImageFont.truetype(FONTI, 56)
    d.rectangle([60, 60, 1180, 320], outline="#2222aa", width=6)
    d.text((90, 110), title, font=f1, fill="#111111")
    d.text((90, 420), l2, font=f2, fill="#222222")
    d.text((90, 560), l3, font=f2, fill="#333333")
    d.line([90, 700, 1150, 700], fill="#999999", width=4)
    d.text((90, 760), f"line A page {i+1}: text below image marker", font=f2, fill="#555555")
    d.text((90, 860), f"line B page {i+1}: end of page marker", font=f2, fill="#555555")
    d.rectangle([90, 980, 560, 1300], outline="#aa2222", width=5)
    d.rectangle([640, 980, 1150, 1300], outline="#22aa55", width=5)
    b = BytesIO()
    img.save(b, "JPEG", quality=88)
    c.drawImage(ImageReader(b), 20, 20, width=555, height=802)
    c.showPage()
c.save()
buf.seek(0)
out = "/home/z/my-project/upload/test-lesson.pdf"
with open(out, "wb") as f:
    f.write(buf.read())
print("wrote", out, os.path.getsize(out), "bytes")
