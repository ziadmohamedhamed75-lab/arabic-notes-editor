#!/usr/bin/env python3
# حذف دوال extractQuizText + addExplanationToNotes من doc-editor.tsx بالرقم سطر
# (السطور 3788-3843: من كومنت «اختبر نفسك: استخراج» لحد قبل «مسح الكل: تأكيد»)
path = "/home/z/my-project/src/components/doc-editor.tsx"
with open(path, encoding="utf-8") as f:
    lines = f.readlines()

assert "اختبر نفسك: استخراج" in lines[3787], lines[3787]   # سطر 3788 (0-indexed 3787)
assert "مسح الكل: تأكيد" in lines[3843], lines[3843]        # سطر 3844 (0-indexed 3843)

del lines[3787:3843]  # يحذف 3788..3843 ويخلّي 3844 في مكانها

with open(path, "w", encoding="utf-8") as f:
    f.writelines(lines)
print("تم — الدالتين اتمسحوا، السطر الجديد في نفس المكان:")
print(lines[3785:3789])
