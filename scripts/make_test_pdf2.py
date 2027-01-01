# -*- coding: utf-8 -*-
"""ملف اختبار تاني: PDF صفحتين بفوتر رقم صفحة حقيقي (PAGE field) + صورة مدمجة."""
import subprocess, os
from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

OUT = "/home/z/my-project/public"
doc = Document()

def ar(par, text, size=14, bold=False):
    r = par.add_run(text)
    r.font.size = Pt(size)
    r.bold = bold
    rpr = r._element.get_or_add_rPr()
    rtl = OxmlElement("w:rtl")
    rtl.set(qn("w:val"), "1")
    rpr.append(rtl)
    return par

def add_footer_pagenum(doc):
    sec = doc.sections[0]
    p = sec.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), "PAGE")
    r = OxmlElement("w:r")
    t = OxmlElement("w:t")
    t.text = "1"
    r.append(t)
    fld.append(r)
    p._p.append(fld)

add_footer_pagenum(doc)

ar(doc.add_paragraph(), "الحل: من المميز نطلع شرط تحقق قبل كل حاجة.", 14)
doc.add_heading("أولاً: شرط الجذر التربيعي", level=3)
ar(doc.add_paragraph(), "المقدار اللي جوه الجذر لازم يكون أكبر من أو يساوي صفر عشان الدالة تبقى معرفة.", 14)
ar(doc.add_paragraph(), "من 2x - 4 >= 0 نطلع أن x >= 2 وهذا يعني أن x لازم تكون في الفترة من 2 لمانهاية.", 14)
doc.add_picture("/tmp/test-fig.png", width=Inches(3.2))
doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
ar(doc.add_paragraph(), "الشكل بيوضح المنطقة المسموحة للقيم بتاعة x.", 14)

# فاصل صفحة
p = doc.paragraphs[-1].add_run()
p.add_break(WD_BREAK.PAGE)

doc.add_heading("ثانياً: شرط المقام", level=3)
ar(doc.add_paragraph(), "المقام مينفعش يكون صفر أبداً لأن القسمة على صفر مش معرفة في الرياضيات.", 14)
ar(doc.add_paragraph(), "من x تربيع = 49 نطلع أن x = زائد أو ناقص 7 فالقيم دي ممنوعة.", 14)
ar(doc.add_paragraph(), "يبقى المدى النهائي هو كل الأرقام الأكبر من أو تساوي 2 ما عدا الرقم 7.", 14)
ar(doc.add_paragraph(), "كل الرقم ده مجرد فيلر عشان نملأ الصفحة التانية ونوصل للفوتر السفلي عند الرقم 2.", 14)
ar(doc.add_paragraph(), "سطر زيادة تاني عشان الفوتر يبقى في مكانه تحت تحت الصفحة مش فوق.", 14)
ar(doc.add_paragraph(), "وسطر تالت كمان نضمن إن الفوتر بيظهر في آخر 7% من الصفحة.", 14)

src = "/tmp/test-doc2.docx"
doc.save(src)
r = subprocess.run(
    ["soffice", "--headless", "--convert-to", "pdf", "--outdir", OUT, src],
    capture_output=True, text=True, timeout=120,
)
print("soffice:", (r.stdout or r.stderr).strip())
dst = os.path.join(OUT, "test-doc2.pdf")
print("exists:", os.path.exists(dst), os.path.getsize(dst) if os.path.exists(dst) else 0)
