# -*- coding: utf-8 -*-
"""يولّد src/lib/cairo-fonts.ts من ملفات woff2 عشان خط القاهرة يتدمج base64
في صفحات الويب المنزلة — فتبقى بنفس خط المحرر بالظبط حتى من غير نت."""
import base64, io, os

FONTS = [
    ("cairo-arabic.woff2", "arabic",
     "U+0600-06FF, U+0750-077F, U+0870-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC"),
    ("cairo-latin.woff2", "latin",
     "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"),
    ("cairo-latinext.woff2", "latin-ext",
     "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF"),
]

out = io.StringIO()
out.write('/* تم توليده تلقائيًا بـ scripts/gen-font-module.py — خط Cairo Variable مدمج base64\n')
out.write(' * عشان صفحات الويب المنزلة تطلع بنفس خط المحرر بالظبط حتى من غير إنترنت. */\n\n')
out.write('export interface EmbeddedFont {\n  family: string;\n  weight: string;\n  unicodeRange: string;\n  dataUrl: string;\n}\n\n')
out.write('export const CAIRO_EMBEDDED_FONTS: EmbeddedFont[] = [\n')
for fname, _subset, urange in FONTS:
    p = os.path.join("/home/z/my-project/scripts/fonts", fname)
    with open(p, "rb") as f:
        b64 = base64.b64encode(f.read()).decode("ascii")
    out.write('  {\n    family: "Cairo Embed",\n    weight: "200 1000",\n')
    out.write('    unicodeRange: "%s",\n' % urange)
    out.write('    dataUrl: "data:font/woff2;base64,%s",\n  },\n' % b64)
out.write('];\n')

with io.open("/home/z/my-project/src/lib/cairo-fonts.ts", "w", encoding="utf-8") as f:
    f.write(out.getvalue())
print("cairo-fonts.ts written, size:", os.path.getsize("/home/z/my-project/src/lib/cairo-fonts.ts"))
