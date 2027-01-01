#!/usr/bin/env python3
"""صورة اختبار: كشف درجات فيه «زياد محمد حامد» جايب 26 — عشان نختبر أمر
«خلي زياد محمد حامد اللي جايب 26 يجيب 30» بفعل editImage الجديد."""
from PIL import Image, ImageDraw, ImageFont

W, H = 1100, 700
img = Image.new("RGB", (W, H), (252, 250, 244))
d = ImageDraw.Draw(img)

font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
f_big = ImageFont.truetype(font_path, 34)
f_reg = ImageFont.truetype(font_path, 28)

# عنوان
d.text((W // 2, 50), "كشف درجات الفصل الأول — نجاحك 2027", font=f_big, fill=(30, 30, 60), anchor="mm", direction="rtl", language="ar")

# جدول بسيط: 4 أعمدة — رقم / الاسم / الحالة / الدرجة
cols_x = [980, 640, 480, 180]  # من اليمين للشمال: رقم، الاسم، الحالة، الدرجة
rows_y = [130 + i * 90 for i in range(5)]
headers = ["رقم", "الاسم", "الحالة", "الدرجة"]
names = ["شيما حسن مجدي", "زياد محمد حامد", "زينب محمود شعبان", "أحمد سعيد علي"]
degrees = ["18", "26", "22", "25"]

# خطوط الجدول
for y in [rows_y[0] - 45, rows_y[-1] + 55]:
    d.line([(80, y), (1020, y)], fill=(120, 120, 120), width=2)
for y in rows_y:
    d.line([(80, y + 35), (1020, y + 35)], fill=(200, 200, 200), width=1)

d.text((cols_x[0], rows_y[0] - 22), headers[0], font=f_reg, fill=(20, 20, 20), anchor="mm", direction="rtl", language="ar")
d.text((cols_x[1], rows_y[0] - 22), headers[1], font=f_reg, fill=(20, 20, 20), anchor="mm", direction="rtl", language="ar")
d.text((cols_x[2], rows_y[0] - 22), headers[2], font=f_reg, fill=(20, 20, 20), anchor="mm", direction="rtl", language="ar")
d.text((cols_x[3], rows_y[0] - 22), headers[3], font=f_reg, fill=(20, 20, 20), anchor="mm", direction="rtl", language="ar")

for i, (nm, dg) in enumerate(zip(names, degrees)):
    y = rows_y[i + 1]
    d.text((cols_x[0], y), str(1262130 + i + (1 if i >= 1 else 0)), font=f_reg, fill=(40, 40, 40), anchor="mm")
    d.text((cols_x[1], y), nm, font=f_reg, fill=(40, 40, 40), anchor="mm", direction="rtl", language="ar")
    d.text((cols_x[2], y), "مستكمل", font=f_reg, fill=(40, 40, 40), anchor="mm", direction="rtl", language="ar")
    # الدرجة — يمين العمود (نص لاتيني/رقمي)
    d.text((cols_x[3], y), dg, font=f_reg, fill=(180, 30, 30), anchor="mm")

img.save("/home/z/my-project/scripts/test_scoresheet.png")
print("saved scripts/test_scoresheet.png", img.size)
