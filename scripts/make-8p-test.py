# -*- coding: utf-8 -*-
"""مولد ملف اختبار 8 صفحات — كل صفحة عليها رقم كبير عشان التحقق من الترتيب"""
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

pdfmetrics.registerFont(TTFont("NotoSansSC", "/usr/share/fonts/truetype/chinese/NotoSansSC-Regular.ttf"))

c = canvas.Canvas("/home/z/my-project/scripts/test-8-pages.pdf", pagesize=A4)
for n in range(1, 9):
    c.setFont("NotoSansSC", 120)
    c.drawCentredString(A4[0] / 2, A4[1] / 2 + 100, str(n))
    c.setFont("NotoSansSC", 40)
    c.drawCentredString(A4[0] / 2, A4[1] / 2, "صفحة رقم %d من 8" % n)
    c.showPage()
c.save()
print("OK: scripts/test-8-pages.pdf")
