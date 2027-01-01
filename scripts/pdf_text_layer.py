#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""pdf_text_layer.py — استخراج طبقة النص من ملف PDF + خلفية منزوعة النص.

المدخلات:  argv[1] = مسار ملف الـPDF
           argv[2] = مسار ملف JSON الناتج
           argv[3] = (اختياري) باسورد الملف المتأمن

الناتج JSON:
{
  "pages": [
    {
      "w": عرض الصفحة بالنقاط pt, "h": الارتفاع,
      "bg": "data:image/jpeg;base64,...",   # الصورة من غير النص (الصور والرسومات سليمة)
      "lines": [
        {
          "x0": .., "x1": ..,   # حدود السطر بالنقاط (PDF points)
          "ytop": .., "ybot": ..,
          "rtl": true/false,     # اتجاه أول حرف قوي في السطر
          "runs": [
            {"t": النص, "size": حجم الخط pt, "color": "#rrggbb",
             "bold": true/false, "italic": true/false, "font": اسم الخط,
             "asc": نسبة الصاعد, "desc": نسبة الهابط (سالب), "oy": خط الكتابة}
          ]
        }
      ]
    }
  ]
}

النص بيتمسح من الخلفية بخطوط حذاء (redaction) من غير تعبئة —
فالخلفية ترجع ورق نضيف والصور والجداول والرسومات تبقى زي ما هي بالظبط.
"""
import base64
import json
import sys

import fitz  # PyMuPDF

ALEF_FAMILY = {0x0627, 0x0623, 0x0625, 0x0622, 0x0671, 0x0672, 0x0673}
LAM = 0x0644
MARKS = set(range(0x064B, 0x0660)) | {0x0670}


def first_strong_is_rtl(text: str) -> bool:
    """True لو أول حرف قوي في النص عربي/عبري (RTL)."""
    for ch in text:
        o = ord(ch)
        if (
            0x0590 <= o <= 0x05FF          # عبري
            or 0x0600 <= o <= 0x06FF       # عربي
            or 0x0750 <= o <= 0x077F
            or 0x08A0 <= o <= 0x08FF
            or 0xFB50 <= o <= 0xFDFF
            or 0xFE70 <= o <= 0xFEFF
        ):
            return True
        if (
            0x0041 <= o <= 0x005A
            or 0x0061 <= o <= 0x007A
            or 0x00C0 <= o <= 0x024F       # لاتيني
            or 0x0370 <= o <= 0x04FF       # يوناني/سيريلي
        ):
            return False
    return False


def char_w(c: dict) -> float:
    return max(0.0, float(c["bbox"][2]) - float(c["bbox"][0]))


def fix_ligature_chars(chars: list) -> list:
    """بتصلّح جليف اللام-ألف اللي مفكوك بترتيب معكوس.

    الـPDF بيخزّن جليف اللام-ألف (لا/لأ/لإ/لآ) كجليف واحد وترتيب الـToUnicode
    بتاعه بصري: [ألف، لام]. المحرك بيفكّه لحرفين — الألف بتنزل بعرض صفر
    ملزوقة في أصل الحرف اللي قبلها، واللام بتاخد عرض الجليف كله —
    فالكلام بيطلع معكوس («خالل» بدل «خلال» و«اإل» بدل «الإ»).
    القاعدة: ألف بعرض صفر (مش تشكيل) وبعدها لام ← اقلبهم: [لام، ألف]،
    والتشكيل اللي بينهم يتحط بعد الألف زي ما هو منطقيًا."""
    out = []
    i = 0
    n = len(chars)
    last_lam_x = None
    while i < n:
        c = chars[i]
        o = ord(c["c"])
        if char_w(c) < 0.05 and o in ALEF_FAMILY:
            # نصف الألف من جليف مفكوك — ندوّر على اللام اللي بعده (مع
            # تخطّي التشكيل اللي في النص) ونقلبهم
            marks = []
            j = i + 1
            while j < n and ord(chars[j]["c"]) in MARKS:
                marks.append(chars[j])
                j += 1
            if j < n and ord(chars[j]["c"]) == LAM:
                lam_x = float(chars[j]["origin"][0])
                if (
                    last_lam_x is not None
                    and abs(lam_x - last_lam_x) < 1.5
                    and char_w(chars[j]) < 0.05
                ):
                    # تكرار لنفس الجليف المفكوك (بيحصل مع التشكيل) —
                    # بنمسح النصف المكرر وناخد التشكيل بس
                    out.extend(marks)
                    i = j + 1
                    continue
                # التشكيل اللي طالع قبل الألف (بنفس أصلها) يتشال الأول
                pre = []
                while (
                    out
                    and ord(out[-1]["c"]) in MARKS
                    and abs(float(out[-1]["origin"][0]) - float(c["origin"][0])) < 1.5
                ):
                    pre.insert(0, out.pop())
                out.append(chars[j])        # اللام الأول منطقيًا
                out.append(c)               # الألف
                out.extend(marks + pre)     # التشكيل بعد الألف
                last_lam_x = lam_x
                i = j + 1
                continue
        out.append(c)
        i += 1
    return out


def color_hex(c: int) -> str:
    r = (c >> 16) & 255
    g = (c >> 8) & 255
    b = c & 255
    return "#{:02x}{:02x}{:02x}".format(r, g, b)


def flags_to_style(flags: int, font_name: str):
    """flags: bit0 superscript, bit1 italic, bit2 serifed, bit3 monospaced, bit4 bold."""
    italic = bool(flags & 2)
    bold = bool(flags & 16)
    lname = font_name.lower()
    if not bold and ("bold" in lname or "black" in lname or "heavy" in lname):
        bold = True
    if not italic and ("italic" in lname or "oblique" in lname):
        italic = True
    return bold, italic


def extract(src: str, password: str | None) -> dict:
    doc = fitz.open(src)
    if password:
        rc = doc.authenticate(password)
        if rc == 0:
            return {"pages": [], "error": "password"}
    pages_out = []
    for pno in range(len(doc)):
        page = doc[pno]
        pw = page.rect.width
        ph = page.rect.height

        # 1) استخراج السطور قبل أي تعديل — rawdict عشان نشوف أصول الحروف
        d = page.get_text("rawdict", flags=fitz.TEXTFLAGS_DICT)
        lines_out = []
        spans_all = []
        for block in d.get("blocks", []):
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                runs = []
                for sp in line.get("spans", []):
                    raw_chars = sp.get("chars", [])
                    if not raw_chars:
                        continue
                    fixed_chars = fix_ligature_chars(raw_chars)
                    txt = "".join(c["c"] for c in fixed_chars)
                    if not txt.strip():
                        continue
                    size = float(sp.get("size", 12.0))
                    if size <= 0.5:
                        continue
                    bold, italic = flags_to_style(
                        int(sp.get("flags", 0)), sp.get("font", "")
                    )
                    asc = float(sp.get("ascender", 0.8))
                    desc = float(sp.get("descender", -0.2))
                    oy = float(sp["origin"][1])
                    runs.append(
                        {
                            "t": txt,
                            "size": round(size, 2),
                            "color": color_hex(int(sp.get("color", 0))),
                            "bold": bold,
                            "italic": italic,
                            "font": sp.get("font", ""),
                            "asc": round(asc, 4),
                            "desc": round(desc, 4),
                            "oy": round(oy, 2),
                        }
                    )
                    # نفس الحروف بعد الإصلاح عشان bbox السطر يتقاس صح
                    spans_all.append((fixed_chars, sp))
                if not runs:
                    continue
                full = "".join(r["t"] for r in runs)
                if not full.strip():
                    continue
                my_spans = [s for _, s in spans_all[-len(runs):]]
                x0 = min(s["bbox"][0] for s in my_spans)
                x1 = max(s["bbox"][2] for s in my_spans)
                ytops = [r["oy"] + r["desc"] for r in runs]  # desc سالب → فوق
                ybots = [r["oy"] for r in runs]
                ytop = min(ytops)
                ybot = max(ybots)
                big = max(runs, key=lambda r: r["size"])
                ytop = min(ytop, big["oy"] - abs(big["asc"]) * big["size"])
                ybot = max(ybot, big["oy"] + abs(big["desc"]) * big["size"])
                rtl = first_strong_is_rtl(full)
                lines_out.append(
                    {
                        "x0": round(x0, 2),
                        "x1": round(x1, 2),
                        "ytop": round(ytop, 2),
                        "ybot": round(ybot, 2),
                        "rtl": rtl,
                        "runs": runs,
                    }
                )

        # 2) مسح النص من الخلفية — redaction من غير تعبئة وبلا ما نلمس الصور أو الخطوط
        n_removed = 0
        if spans_all:
            for _, sp in spans_all:
                r = fitz.Rect(sp["bbox"])
                r.x0 -= 0.6
                r.x1 += 0.6
                r.y0 -= 1.2
                r.y1 += 1.2
                r &= page.rect
                try:
                    page.add_redact_annot(r, fill=False)
                except Exception:
                    pass
            try:
                page.apply_redactions(
                    images=fitz.PDF_REDACT_IMAGE_NONE,
                    graphics=fitz.PDF_REDACT_LINE_ART_NONE,
                )
                n_removed = 1
            except TypeError:
                try:
                    page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE)
                    n_removed = 1
                except Exception:
                    pass
            except Exception:
                pass

        # 3) تصوير الخلفية منزوعة النص بدقة عرض 1300px
        zoom = 1300.0 / max(1.0, pw)
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
        try:
            jpg = pix.tobytes("jpeg", jpg_quality=86)
        except TypeError:
            jpg = pix.tobytes("jpeg")
        bg = "data:image/jpeg;base64," + base64.b64encode(jpg).decode("ascii")
        pix = None

        pages_out.append(
            {"w": round(pw, 2), "h": round(ph, 2), "bg": bg, "lines": lines_out}
        )
        print(
            f"page {pno + 1}: {len(lines_out)} lines, redacted={n_removed}",
            file=sys.stderr,
        )
    return {"pages": pages_out}


def main():
    src = sys.argv[1]
    out = sys.argv[2]
    password = sys.argv[3] if len(sys.argv) > 3 else None
    data = extract(src, password)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    total = sum(len(p["lines"]) for p in data["pages"])
    print(f"done: {len(data['pages'])} pages, {total} lines", file=sys.stderr)


if __name__ == "__main__":
    main()
