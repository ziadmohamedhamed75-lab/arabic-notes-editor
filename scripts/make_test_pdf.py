#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""make_test_pdf.py — ملف اختبار: عربي + إنجليزي + معادلات جنب بعض (شبه ملف الفيزياء)."""
import docx
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt

doc = Document()

def p(text, rtl=True, bold=False, size=13):
    par = doc.add_paragraph()
    run = par.add_run(text)
    run.font.size = Pt(size)
    run.bold = bold
    if rtl:
        run.font.rtl = True
        par.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        # bidi visual for mixed
        par.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    else:
        par.alignment = WD_ALIGN_PARAGRAPH.LEFT
    return par

p("المعطيات (Given)", bold=True)
p("معادلة المكان: x = 2t\u00b2")
p("زمن البداية: ti = 1 s")
p("زمن النهاية: tf = 3 s")
p("")
p("الحل (Solution)", bold=True)
p("أولاً: المطلوب (a) — الإزاحة والسرعة المتوسطة خلال الفترة من t = 1 s إلى t = 3 s.")
p("نحسب مكاني البداية (xi) عند ti = 1 s حيث:", bold=True)
p("xi = 2 \u00d7 (1)\u00b2 = 2 m", rtl=False)
p("")
p("A particle moves along the x-axis according to the expression x = 2t\u00b2. Find:", rtl=False)
p("(a) the displacement and average velocity of the particle during the time interval", rtl=False)
p("(b) the instantaneous velocity of the particle as a function of time and at t = 3 s.", rtl=False)
p("")
p("نحسب مكاني النهاية (xf) عند tf = 3 s حيث:", bold=True)
p("xf = 2 \u00d7 (3)\u00b2 = 2 \u00d7 9 = 18 m", rtl=False)
p("الإزاحة: \u0394x = xf \u2212 xi = 18 \u2212 2 = 16 m")
p("متوسط السرعة: vavg = \u0394x / \u0394t = 16 / 2 = 8 m/s")

doc.save("/tmp/test_doc.docx")
print("saved /tmp/test_doc.docx")
