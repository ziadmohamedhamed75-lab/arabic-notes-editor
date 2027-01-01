#!/usr/bin/env python3
# حذف ستايلات اختبر نفسك + المُساعد الذكي من globals.css
# من كومنت «اختبر نفسك — Smart Quiz Generator» لحد قبل «المعادلات جوه مربع القانون»
# (بنسيب .sharing-law-box عشان المستندات القديمة اللي فيها شرح متسجل منها)
path = "/home/z/my-project/src/app/globals.css"
with open(path, encoding="utf-8") as f:
    s = f.read()

start_marker = "/* ============================================================\n   اختبر نفسك — Smart Quiz Generator"
end_marker = "/* المعادلات جوه مربع القانون"
start = s.index(start_marker)
end = s.index(end_marker)

removed = s[start:end]
# تأكيد إن اللي اتمسح فعلًا بلوك quiz/tutor بس
assert ".quiz-overlay" in removed and ".tutor-page" in removed
assert ".ai-quiz-btn" in removed and ".ai-tutor-btn" in removed
assert ".sharing-law-box" not in removed
assert "more-item" not in removed  # نتأكد إننا مالمسناش ستايلات عامة قبل البلوك

s2 = s[:start] + s[end:]
with open(path, "w", encoding="utf-8") as f:
    f.write(s2)

print(f"تم — اتمسح {removed.count(chr(10))} سطر CSS. بقي في الملف:")
import re
left = re.findall(r"quiz|tutor|ai-quiz|ai-tutor", s2)
print("مراجع متبقية:", left if left else "مفيش غير sharing-law-box لو موجود:", s2.count("sharing-law-box"))
