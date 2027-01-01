# بناء PDF تجريبي بحجم ~30 ميجا — صفحات فيها صور JPEG كبيرة (ضوضاء عشوائية = ضغط ضعيف = حجم كبير)
import io, os
from PIL import Image
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from reportlab.lib.pagesizes import A4

OUT = "/home/z/my-project/upload/test-30mb.pdf"
TARGET_MB = 30

c = canvas.Canvas(OUT, pagesize=A4)
W, H = A4
page = 0
total_bytes = 0
while total_bytes < TARGET_MB * 1024 * 1024:
    page += 1
    # صورة ضوضاء عشوائية 1400x1900 — JPEG جودة 95 = حجم كبير لكل صفحة
    img = Image.frombytes(
        "RGB",
        (1400, 1900),
        os.urandom(1400 * 1900 * 3),
    )
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=95)
    size = buf.tell()
    total_bytes += size
    c.drawImage(ImageReader(buf), 0, 0, width=W, height=H)
    c.setFont("Helvetica", 24)
    c.drawString(60, 60, f"TEST PAGE {page}")
    c.showPage()
    print(f"page {page}: jpeg={size/1024/1024:.2f}MB cumulative={total_bytes/1024/1024:.2f}MB")

c.save()
final = os.path.getsize(OUT)
print(f"DONE: {OUT} = {final/1024/1024:.2f} MB, {page} pages")
