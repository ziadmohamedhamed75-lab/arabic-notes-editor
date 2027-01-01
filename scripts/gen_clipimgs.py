# توليد صور اختبار بأحجام مختلفة — تحاكي الصور الحقيقية
from PIL import Image, ImageDraw
import os

OUT = "/tmp/clipimgs"
os.makedirs(OUT, exist_ok=True)

def make(name, w, h, color, label):
    im = Image.new("RGB", (w, h), color)
    d = ImageDraw.Draw(im)
    # خطوط واضحة عشان الفرق بين المقاسات يبان
    d.rectangle([10, 10, w - 10, h - 10], outline=(255, 255, 255), width=6)
    d.text((30, 30), label, fill=(255, 255, 255))
    im.save(os.path.join(OUT, name), "JPEG", quality=95)
    print(name, w, "x", h)

make("orig.jpg", 1600, 1000, (120, 60, 170), "ORIGINAL 1600")
make("small500.jpg", 500, 312, (170, 60, 60), "SMALL 500")
make("thumb300.jpg", 300, 200, (60, 110, 170), "THUMB 300")
make("photo1200.jpg", 1200, 800, (60, 140, 80), "LARGE 1200")
print("done")
