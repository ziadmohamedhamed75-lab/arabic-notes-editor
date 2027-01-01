# شيل وضع الـ AI خالص من doc-editor.tsx — حذف بالسطور من تحت لفوق عشان الأرقام ما تتقلبش
import io, sys

P = "/home/z/my-project/src/components/doc-editor.tsx"
with io.open(P, encoding="utf-8") as f:
    lines = f.readlines()

total = len(lines)
# نتحقق من كل سطر قبل الحذف (سلامة 1-based inclusive)
def check(ln, must_contain):
    s = lines[ln - 1]
    if must_contain not in s:
        print(f"MISMATCH line {ln}: {s[:100]!r} (expected {must_contain[:40]!r})")
        sys.exit(1)

check(104, 'import AiEditPanel')
check(109, 'applyAiActions')
check(195, 'مساعد الـ AI')
check(244, '')
check(272, 'بانل الـ AI')
check(273, 'aiOpen')
check(2844, 'مساعد الـ AI')
check(2978, '')
check(3733, 'AI — عدّل المستند')
check(3751, '</button>')
check(4311, 'بانل الـ AI')
check(4322, '/>')

# الحذف من تحت لفوق
ranges = [
    (4311, 4322),  # <AiEditPanel ... /> + كومنتاته
    (3733, 3751),  # زرار الـ AI في الشريط
    (2844, 2978),  # callAiApi + handleAiSubmit + سطر فاضي
    (272, 273),    # state البانل
    (195, 244),    # ثوابت الصور + downscaleImgToDataUrl + collectDocImages
    (109, 109),    # import applyAiActions/collectInventory
    (104, 104),    # import AiEditPanel
]
for a, b in ranges:
    del lines[a - 1 : b]

with io.open(P, "w", encoding="utf-8") as f:
    f.writelines(lines)
print(f"OK: {total} -> {len(lines)} lines")
