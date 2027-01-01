#!/usr/bin/env python3
# حذف chip «اختبر نفسك + المُساعد الذكي» من شريط الأدوات (السطور 4549-4581)
path = "/home/z/my-project/src/components/doc-editor.tsx"
with open(path, encoding="utf-8") as f:
    lines = f.readlines()

assert "اختبر نفسك + المُساعد الذكي" in lines[4548], lines[4548]   # سطر 4549
assert "الشكل والعرض" in lines[4581], lines[4581]                  # سطر 4582

del lines[4548:4581]  # يحذف 4549..4581

with open(path, "w", encoding="utf-8") as f:
    f.writelines(lines)
print("تم — chip الشريط اتمسح:")
print(lines[4544:4549])
