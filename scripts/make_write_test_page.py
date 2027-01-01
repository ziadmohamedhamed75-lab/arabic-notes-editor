# -*- coding: utf-8 -*-
"""صفحة اختبار للكتابة في الملف نفسه: ورقة بيضا بعنوان رمادي وسطور عربي/إنجليزي"""
from PIL import Image, ImageDraw, ImageFont

W, H = 900, 1200
img = Image.new("RGB", (W, H), "#ffffff")
d = ImageDraw.Draw(img)

font_path = "/usr/share/fonts/truetype/chinese/NotoSansSC-Regular.ttf"
# خط عربي
import glob
ar_font_path = None
for p in glob.glob("/usr/share/fonts/**/*[Aa]miri*", recursive=True) + glob.glob("/usr/share/fonts/**/*Cairo*", recursive=True) + glob.glob("/usr/share/fonts/**/*Noto*Arabic*", recursive=True):
    ar_font_path = p
    break
print("arabic font:", ar_font_path)
fp = ar_font_path or font_path
f_big = ImageFont.truetype(fp, 34)
f_mid = ImageFont.truetype(fp, 26)

# مربع العنوان الرمادي (زي ملف الرياضيات اللي اشتكى منه المستخدم)
d.rectangle([180, 60, 720, 130], fill="#d4d4d8")
d.text((450, 78), "Lectures in Mathematics — Level-1", font=f_mid, fill="#111111", anchor="mm", direction="rtl", language="ar")

# سطور عربية وإنجليزية بالأسود
lines = [
    "المعادلة الأولى: x = 2t^2 حيث t = 3 s",
    "A particle moves along the x-axis fast.",
    "السرعة المتوسطة تساوي 8 m/s بالظبط",
    "The displacement is equal to 16 m here.",
    "نهاية السؤال الأول وشكرا لكم",
]
y = 200
for ln in lines:
    d.text((60, y), ln, font=f_big, fill="#111111", direction="rtl", language="ar")
    y += 90

img.save("/home/z/my-project/scripts/write_mode_page.pdf", "PDF", resolution=100)
img.save("/home/z/my-project/scripts/write_mode_page.png")
print("saved")
