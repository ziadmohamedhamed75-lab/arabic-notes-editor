#!/usr/bin/env python3
# حذف بلوك الزوم اليدوي (transform) من html-export.ts — الزوم بقى أصلي من المتصفح
# السطور 869-926: من كومنت «زوم الصفحة بالصوابع» لحد قبل «خط تقدم القراءة ====== */
path = "/home/z/my-project/src/lib/html-export.ts"
with open(path, encoding="utf-8") as f:
    lines = f.readlines()

assert "زوم الصفحة بالصوابع" in lines[868], lines[868]     # سطر 869
assert "خط تقدم القراءة ======" in lines[926], lines[926]  # سطر 927

del lines[868:926]  # يحذف 869..926

with open(path, "w", encoding="utf-8") as f:
    f.writelines(lines)
print("تم — بلوك الزوم اليدوي اتمسح، الأول من اللي بعده:")
print("".join(lines[866:872]))
