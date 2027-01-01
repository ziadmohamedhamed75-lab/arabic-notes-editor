# -*- coding: utf-8 -*-
"""PDF تجريبي صغير صفحتين — لاختبار مسار التصدير"""
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from reportlab.lib.pagesizes import A4
from PIL import Image, ImageDraw
import io, os

out = "/home/z/my-project/upload/test-small.pdf"
pages = [
    ("#e8e2f7", "#7c3aed"),
    ("#e2f0e8", "#15803d"),
]
bufs = []
for i, (bg, fg) in enumerate(pages):
    im = Image.new("RGB", (1240, 1754), bg)
    d = ImageDraw.Draw(im)
    d.rectangle([80, 80, 1160, 300], outline=fg, width=14)
    d.rectangle([80, 400, 1160, 1300], outline=fg, width=8)
    d.rectangle([80, 1400, 1160, 1650], fill=fg)
    b = io.BytesIO()
    im.save(b, "JPEG", quality=80)
    bufs.append(b.getvalue())

c = canvas.Canvas(out, pagesize=A4)
for jb in bufs:
    c.drawImage(ImageReader(io.BytesIO(jb)), 0, 0, width=A4[0], height=A4[1])
    c.showPage()
c.save()
print(out, os.path.getsize(out), "bytes")
