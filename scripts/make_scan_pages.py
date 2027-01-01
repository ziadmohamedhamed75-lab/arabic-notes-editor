"""بيولّد 3 صفحات ممسوحة كثيفة عربي (زي واجب مدرسي) عشان اختبار AI Pro.
كل صفحة فيها 6 أسئلة رياضيات بنص عربي مشكّل — كثافة قريبة من المسح الحقيقي."""
from PIL import Image, ImageDraw, ImageFont
import arabic_reshaper
from bidi.algorithm import get_display
import os

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
OUT = "/home/z/my-project/scripts/testpages"
os.makedirs(OUT, exist_ok=True)

def ar(text: str) -> str:
    """تحويل النص العربي لشكله المرئي الصحيح (تشكيل + اتجاه)"""
    return get_display(arabic_reshaper.reshape(text))

W, H = 1240, 1754  # A4 بمقياس 150dpi
pages = [
    {
        "title": "واجب الرياضيات — الصفحة الأولى",
        "qs": [
            "س١: حل المعادلة: 3س + 6 = 21",
            "س٢: احسب ناتج ضرب: 7 × 8 = ؟",
            "س٣: مثلث قائم الزاوية قاعدته 6 سم وارتفاعه 8 سم — احسب مساحته خطوة بخطوة",
            "س٤: إذا كان س + 5 = 12 فما قيمة س؟ وضح طريقة الحل بالكامل",
            "س٥: اكتب جدول ضرب العدد 9 من 1 إلى 10 واشرح النمط اللي بيتكرر فيه",
            "س٦: درجة سليمان في الرياضيات 78 وفي العلوم 85 — احسب متوسط درجاته بالتفصيل",
        ],
    },
    {
        "title": "واجب الرياضيات — الصفحة الثانية",
        "qs": [
            "س٧: حل المعادلة التالية: 2س - 4 = 10 ثم تحقق من الحل بالتعويض",
            "س٨: مستطيل طوله 12 سم وعرضه 5 سم — احسب محيطه ومساحته واشرح كل خطوة",
            "س٩: قارن بين الكسرين: 3/4 و 5/8 — أيهما أكبر ولماذا؟",
            "س١٠: سيارة قطعت 240 كيلومتر في 3 ساعات — احسب سرعتها المتوسطة",
            "س١١: اكتب الأعداد الأولية بين 1 و 50 واشرح لماذا كل عدد منها أولي",
            "س١٢: إذا كان نص المبلغ 150 جنيهًا فما قيمة المبلغ كاملًا؟",
        ],
    },
    {
        "title": "واجب الرياضيات — الصفحة الثالثة",
        "qs": [
            "س١٣: حل المعادلة: 5(س + 2) = 35 واشرح فتح القوس خطوة بخطوة",
            "س١٤: مثلث زواياه 90 و 45 درجة — ما قيمة الزاوية الثالثة ولماذا؟",
            "س١٥: احسب: 15% من 600 جنيه — وضح معنى النسبة المئوية بالبلدي",
            "س١٦: متتابعة حسابية: 2، 5، 8، 11 — اكتب الحدين التاليين والقانون العام",
            "س١٧: حديقة مربعة الشكل مساحتها 144 مترًا مربعًا — احسب طول ضلعها ومحيطها",
            "س١٨: لخص بالبلدي: إيه الفرق بين المتوسط الحسابي والوسيط؟ مع مثال لكل واحد",
        ],
    },
]

f_title = ImageFont.truetype(FONT_B, 44)
f_q = ImageFont.truetype(FONT, 34)
f_num = ImageFont.truetype(FONT, 30)

for pi, page in enumerate(pages, 1):
    img = Image.new("RGB", (W, H), (252, 251, 248))
    d = ImageDraw.Draw(img)
    # إطار زي المسح
    d.rectangle([40, 40, W - 40, H - 40], outline=(180, 180, 180), width=2)
    # العنوان
    d.text((W - 100, 100), ar(page["title"]), font=f_title, fill=(20, 20, 30), anchor="ra")
    d.line([100, 180, W - 100, 180], fill=(120, 120, 120), width=2)
    y = 250
    for qi, q in enumerate(page["qs"], 1):
        # لف النص الطويل على سطرين لو لازم
        words = q.split()
        lines, cur = [], []
        for w in words:
            trial = " ".join(cur + [w])
            if f_q.getlength(ar(trial)) > W - 260:
                lines.append(" ".join(cur))
                cur = [w]
            else:
                cur.append(w)
        if cur:
            lines.append(" ".join(cur))
        for li, line in enumerate(lines):
            d.text((W - 120, y), ar(line), font=f_q, fill=(25, 25, 35), anchor="ra")
            y += 52
        y += 26
        # سطور فارغة زي دفتر حل
        for _ in range(2):
            d.line([120, y, W - 120, y], fill=(210, 210, 210), width=1)
            y += 56
        y += 30
    path = os.path.join(OUT, f"scan_p{pi}.png")
    img.save(path, "PNG", optimize=True)
    print(path, img.size, f"{os.path.getsize(path)/1024:.0f}KB")
print("done")
