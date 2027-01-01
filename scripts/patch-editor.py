# -*- coding: utf-8 -*-
"""شيل الـ openQrDialog القديمة و qrChunkText (اتبدلت بكود الـ QR المضغوط الواحد)
وإصلاح تعليق الكتابة بالصوت اللي اتكسر."""
import io, re, sys

path = "/home/z/my-project/src/components/doc-editor.tsx"
with io.open(path, "r", encoding="utf-8") as f:
    lines = f.readlines()

# 1) نلاقي بداية التعليق القديم ونهاية الـ openQrDialog القديمة
start = None
end = None
new_start = None
for i, ln in enumerate(lines):
    if "زرار QR Code — الكلام المكتوب بيتحول لكود يمسح بالموبايل" in ln and start is None:
        start = i
    if "QR Code واحد بس — طلب المستخدم" in ln and new_start is None:
        new_start = i
if start is None or new_start is None or new_start <= start:
    sys.exit("MAP FAILED: start=%s new_start=%s" % (start, new_start))

# نهاية الدالة القديمة = آخر سطر قبل new_start فيه "};"
end = None
for i in range(new_start - 1, start, -1):
    if lines[i].strip() == "};":
        end = i
        break
if end is None:
    sys.exit("END NOT FOUND")

# نشيل من start لحد end + أي سطر فاضي بعده
while end + 1 < len(lines) and lines[end + 1].strip() == "":
    end += 1
del lines[start:end + 1]

text = "".join(lines)

# 2) إصلاح تعليق الكتابة بالصوت المكسور: نرجّع سطر الافتتاح
broken = "   * الكلام السريع كان بيتأخر وبيقف (مشكلة المستخدم) — الحل:"
fixed = (
    "  /* ---------- الكتابة بالصوت — الكلام بيتكتب لوحده مكان مؤشر الكتابة ----------\n"
    + broken
)
if broken in text and "الكتابة بالصوت — الكلام بيتكتب لوحده" not in text.split(broken)[0][-400:]:
    text = text.replace(broken, fixed, 1)
    print("comment fixed")
else:
    print("broken comment not found or already fixed")

with io.open(path, "w", encoding="utf-8") as f:
    f.write(text)
print("removed old qr block lines %d..%d" % (start + 1, end + 1))
