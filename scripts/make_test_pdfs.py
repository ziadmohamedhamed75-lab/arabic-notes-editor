# -*- coding: utf-8 -*-
"""تجهيز ملفات اختبار لوضع «زي ما كتبته»:
1) test-doc.pdf  — ملف رقمي: كلام عربي + صورة مدمجة + أرقام صفح مطبوعة
2) test-scan.pdf — ملف سكان: صور صفحات بس من غير أي نص
"""
import subprocess, os
from PIL import Image, ImageDraw

OUT = "/home/z/my-project/public"
os.makedirs(OUT, exist_ok=True)

# ---------- صورة صغيرة عشان تنزرع في الملف النصي ----------
img_path = "/tmp/test-fig.png"
im = Image.new("RGB", (400, 240), "#eef4ff")
d = ImageDraw.Draw(im)
d.rectangle([20, 20, 380, 220], outline="#1d4ed8", width=4)
d.ellipse([120, 60, 280, 180], fill="#93c5fd", outline="#1d4ed8", width=3)
im.save(img_path)

# ---------- HTML للمستند الرقمي ----------
html = """<html dir="rtl"><head><meta charset="utf-8">
<style>
body { font-family: 'Noto Naskh Arabic', 'Noto Sans Arabic', 'DejaVu Sans', sans-serif; font-size: 16pt; }
p { line-height: 1.9; margin: 0 0 12pt 0; }
.pgnum { text-align: center; color: #444; font-size: 12pt; }
h3 { font-size: 18pt; }
.pb { page-break-after: always; }
</style></head><body>
<p>الحل: من المميز نطلع شرط تحقق قبل كل حاجة.</p>
<h3>أولاً: شرط الجذر التربيعي</h3>
<p>المقدار اللي جوه الجذر لازم يكون أكبر من أو يساوي صفر عشان الدالة تبقى معرفة.</p>
<p>من 2x - 4 &gt;= 0 نطلع أن x &gt;= 2 وهذا يعني أن x لازم تكون في الفترة من 2 لمانهاية.</p>
<p><img src="/tmp/test-fig.png" width="300" /></p>
<p>الشكل بيوضح المنطقة المسموحة للقيم بتاعة x.</p>
<p class="pgnum">1</p>
<div class="pb"></div>
<h3>ثانياً: شرط المقام</h3>
<p>المقام مينفعش يكون صفر أبداً لأن القسمة على صفر مش معرفة في الرياضيات.</p>
<p>من x تربيع = 49 نطلع أن x = زائد أو ناقص 7 فالقيم دي ممنوعة.</p>
<p>يبقى المدى النهائي هو كل الأرقام الأكبر من أو تساوي 2 ما عدا الرقم 7.</p>
<p class="pgnum">2</p>
</body></html>"""
with open("/tmp/test-doc.html", "w", encoding="utf-8") as f:
    f.write(html)

r = subprocess.run(
    ["soffice", "--headless", "--convert-to", "pdf", "--outdir", OUT, "/tmp/test-doc.html"],
    capture_output=True, text=True, timeout=120,
)
print("soffice:", r.stdout.strip() or r.stderr.strip())
src = os.path.join(OUT, "test-doc.pdf")
print("exists:", os.path.exists(src), os.path.getsize(src) if os.path.exists(src) else 0)

# ---------- ملف سكان: صفحتين صور بس ----------
scan = "/tmp/test-scan.pdf"
imgs = []
for i in range(2):
    pg = Image.new("RGB", (1000, 1414), "white")
    d2 = ImageDraw.Draw(pg)
    d2.rectangle([60, 60, 940, 1354], outline="#222", width=3)
    for y in range(150, 1300, 60):
        d2.line([100, y, 900 - (i * 200), y], fill="#333", width=3)
    d2.text((480, 80), f"SCAN PAGE {i+1}", fill="black")
    p = f"/tmp/scan-{i}.png"
    pg.save(p)
    imgs.append(p)
pages = [Image.open(p).convert("RGB") for p in imgs]
pages[0].save(scan, save_all=True, append_images=pages[1:], resolution=96)
dst = os.path.join(OUT, "test-scan.pdf")
os.replace(scan, dst)
print("scan:", os.path.exists(dst), os.path.getsize(dst))
