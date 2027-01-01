# -*- coding: utf-8 -*-
"""شيل دالة insertPdfClean وsplitCleanView من doc-editor.tsx بعلامات ثابتة."""
import io, sys

PATH = "/home/z/my-project/src/components/doc-editor.tsx"
START = "  /* ---------- «زي ما كتبته» — استخراج حقيقي للمحتوى ----------"
END = "  /* ---------- preview & PDF: always built fresh from current content ---------- */"

with io.open(PATH, "r", encoding="utf-8") as f:
    src = f.read()

for m in (START, END):
    if src.count(m) != 1:
        sys.exit(f"FAIL: marker not unique ({src.count(m)}x): {m[:70]}")

i = src.index(START)
j = src.index(END)
if j <= i:
    sys.exit("FAIL: END before START")

removed = src[i:j]
for token in ("insertPdfClean", "splitCleanView", "pdfToEditableContent", "saveDocCleanView", "splitCleanTick"):
    if token not in removed:
        sys.exit(f"FAIL: removed slice missing expected token: {token}")

out = src[:i] + src[j:]
with io.open(PATH, "w", encoding="utf-8") as f:
    f.write(out)

print("OK: removed", removed.count("\n"), "lines from doc-editor.tsx")
