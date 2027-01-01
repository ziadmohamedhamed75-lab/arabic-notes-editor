"""صورة صفحة أسئلة تجريبية — لاختبار أمر «حل الملف ده» على مستند متصور."""
from PIL import Image, ImageDraw, ImageFont
import base64, json, sys

W, H = 1000, 1400
img = Image.new("RGB", (W, H), "white")
d = ImageDraw.Draw(img)
try:
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 30)
    small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 26)
except Exception:
    font = ImageFont.load_default()
    small = font

d.text((60, 40), "Question No.1: (5 marks)", fill="black", font=font)
d.text((60, 100), "1. ...... is a set of instructions that tells the", fill="black", font=small)
d.text((60, 140), "   computer how to perform a task:", fill="black", font=small)
d.text((90, 190), "a) Hardware", fill="black", font=small)
d.text((90, 230), "b) Software", fill="black", font=small)
d.text((90, 270), "c) Operating system", fill="black", font=small)

d.text((60, 380), "Question No.2: (5 marks)", fill="black", font=font)
d.text((60, 440), "2. ...... register holds the address of the", fill="black", font=small)
d.text((60, 480), "   next instruction to be executed:", fill="black", font=small)
d.text((90, 530), "a) Program Counter", fill="black", font=small)
d.text((90, 570), "b) Data Register", fill="black", font=small)

d.text((60, 700), "Question No.3: True or False", fill="black", font=font)
d.text((60, 760), "3. Cache is a fast memory between RAM", fill="black", font=small)
d.text((60, 800), "   and CPU.", fill="black", font=small)

img.save("/home/z/my-project/scripts/ai-test-page.png")
b64 = base64.b64encode(open("/home/z/my-project/scripts/ai-test-page.png", "rb").read()).decode()
body = json.dumps({
    "prompt": "حل الملف ده — اكتب كل جواب في مكانه جنب سؤاله على الصورة نفسها",
    "images": ["data:image/png;base64," + b64],
})
open("/home/z/my-project/scripts/ai-test-body.json", "w").write(body)
print("image ok:", W, "x", H, "| body bytes:", len(body))
