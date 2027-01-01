# -*- coding: utf-8 -*-
"""شيل قسم «زي ما كتبته» من doc-utils.ts — من علامة بداية القسم لعلامة misc."""
import io, sys

PATH = "/home/z/my-project/src/lib/doc-utils.ts"
START = "/* ============ «زي ما كتبته» — استخراج المحتوى الحقيقي من الـ PDF ============"
END = "/* ============ misc ============ */"

with io.open(PATH, "r", encoding="utf-8") as f:
    src = f.read()

for m in (START, END):
    if src.count(m) != 1:
        sys.exit(f"FAIL: marker not unique ({src.count(m)}x): {m[:60]}")

i = src.index(START)
j = src.index(END)
if j <= i:
    sys.exit("FAIL: END before START")

removed = src[i:j]
# تأكيد إن القطعة المحذوفة هي القسم كله بآخر دالة فيه
if "pdfToEditableContent" not in removed or "return { html, textChars, paraCount, imgCount, scannedPages };" not in removed:
    sys.exit("FAIL: removed slice does not look like the clean-mode section")

out = src[:i] + src[j:]
with io.open(PATH, "w", encoding="utf-8") as f:
    f.write(out)

print("OK: removed", removed.count("\n"), "lines from doc-utils.ts")
