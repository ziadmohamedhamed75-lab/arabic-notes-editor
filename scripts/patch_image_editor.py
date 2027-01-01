# -*- coding: utf-8 -*-
"""Patch image-editor-dialog.tsx:
1) white default text color + white first in palette
2) real erase (inpainting) instead of painting white
3) translucent erase preview
4) updated hints/titles
All anchors are ASCII-only to avoid RTL/bidi matching problems.
"""
import sys

PATH = "src/components/image-editor-dialog.tsx"
src = open(PATH, encoding="utf-8").read()
lines = src.splitlines(keepends=True)

def find_one(pred, desc):
    hits = [i for i, l in enumerate(lines) if pred(l)]
    if len(hits) != 1:
        print("FAIL anchor %s -> %d hits" % (desc, len(hits)))
        sys.exit(1)
    return hits[0]

def replace_block(a, b, new_lines):
    """replace lines[a..b] inclusive (0-based) with new_lines"""
    lines[a:b + 1] = new_lines

# ---------- E1: header comment ----------
e = find_one(lambda l: "100%. */" in l, "header end")
assert e < 15
new_header = [
    "/* \u0645\u062d\u0631\u0631 \u0627\u0644\u0635\u0648\u0631\u0629 \u0646\u0641\u0633\u0647\u0627 \u2014 \u0639\u062f\u0651\u0644 \u0627\u0644\u0643\u0644\u0627\u0645 \u0627\u0644\u0644\u064a \u062c\u0648\u0647 \u0627\u0644\u0635\u0648\u0631\u0629:\n",
    " * \u2022 \u00ab\u0627\u0643\u062a\u0628\u00bb: \u062f\u0648\u0633 \u0639\u0644\u0649 \u0623\u064a \u0645\u0643\u0627\u0646 \u0641\u064a \u0627\u0644\u0635\u0648\u0631\u0629 \u0648\u0627\u0643\u062a\u0628 \u0639\u0644\u0649 \u0637\u0648\u0644 \u2014 \u0627\u0644\u0643\u0644\u0627\u0645 \u0628\u064a\u0638\u0647\u0631 \u0642\u062f\u0627\u0645\u0643 \u0648\u0623\u0646\u062a\n",
    " *   \u0628\u062a\u0643\u062a\u0628 (\u0645\u0641\u064a\u0634 \u0645\u0631\u0628\u0639 \u062a\u0627\u0646\u064a\u0629)\u060c \u0648\u0627\u0644\u0644\u0648\u0646 \u0627\u0644\u0623\u0628\u064a\u0636 \u0647\u0648 \u0627\u0644\u0627\u0641\u062a\u0631\u0627\u0636\u064a \u0639\u0634\u0627\u0646 \u064a\u0628\u0627\u0646 \u0639\u0644\u0649 \u0623\u064a \u0635\u0648\u0631\u0629\n",
    " *   \u063a\u0627\u0645\u0642\u0629\u060c \u0648\u0628\u064a\u0627\u062e\u062f \u062e\u0637 \u0648\u062d\u062c\u0645 \u0648\u0644\u0648\u0646 \u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u0644\u064a \u0642\u0628\u0644\u0647 \u062a\u0644\u0642\u0627\u0626\u064a\u064b\u0627\n",
    " * \u2022 \u00ab\u0627\u0645\u0633\u062d\u00bb: \u0645\u0645\u062d\u0627\u0629 \u0628\u062a\u0634\u064a\u0644 \u0627\u0644\u062d\u0631\u0641 \u0623\u0648 \u0627\u0644\u0643\u0644\u0645\u0629 \u062e\u0627\u0644\u0635 \u0645\u0646 \u0627\u0644\u0635\u0648\u0631\u0629 \u2014 \u0627\u0644\u0645\u0643\u0627\u0646 \u0628\u064a\u062a\u0639\u0628\u0651\u0649 \u0645\u0646\n",
    " *   \u0627\u0644\u0628\u0643\u0633\u0644\u0627\u062a \u0627\u0644\u0644\u064a \u062d\u0648\u0627\u0644\u064a\u0647 \u062a\u0644\u0642\u0627\u0626\u064a\u064b\u0627 (\u0645\u062d\u0648 \u062d\u0642\u064a\u0642\u064a) \u2014 \u0645\u0634 \u0628\u0648\u0642\u0639\u0629 \u0628\u064a\u0636\u0627 \u0645\u0643\u0627\u0646\u0647\n",
    " * \u2022 \u00ab\u063a\u0637\u0651\u064a\u00bb: \u0627\u0633\u062d\u0628 \u0645\u0633\u062a\u0637\u064a\u0644 \u0639\u0644\u0649 \u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u0644\u064a \u0639\u0627\u064a\u0632 \u062a\u063a\u0637\u064a\u0647\u0627 \u0628\u0644\u0648\u0646 \u0645\u062e\u062a\u0627\u0631 (\u0644\u0644\u0645\u0633\u062a\u0646\u062f\u0627\u062a)\n",
    " * \u2022 \u00ab\u062d\u0631\u0651\u0643\u00bb: \u062d\u062f\u062f \u0623\u064a \u062a\u0639\u062f\u064a\u0644 \u0648\u062d\u0631\u0643\u0647 \u0623\u0648 \u0627\u0645\u0633\u062d\u0647 \u2014 \u0648\u062f\u0628\u0644 \u0643\u0644\u064a\u0643 \u0639\u0644\u0649 \u0643\u0644\u0627\u0645 \u064a\u0641\u062a\u062d\u0647 \u062a\u0627\u0646\u064a \u0641\u064a \u0645\u0643\u0627\u0646\u0647\n",
    " * \u0643\u0644 \u0627\u0644\u062a\u0639\u062f\u064a\u0644\u0627\u062a \u0628\u062a\u062a\u0631\u0633\u0645 \u0641\u0648\u0642 \u0627\u0644\u0635\u0648\u0631\u0629 \u0627\u0644\u0623\u0635\u0644\u064a\u0629\u060c \u0648\u0644\u0645\u0627 \u062a\u062d\u0641\u0638 \u0628\u064a\u062a\u0637\u0628\u0642 \u0639\u0644\u064a\u0647\u0627 \u0628\u0627\u0644\u0631\u064a\u0632\u0648\u0644\u064a\u0648\u0634\u0646\n",
    " * \u0627\u0644\u0643\u0627\u0645\u0644 (\u0645\u0634 \u0627\u0644\u0634\u0643\u0644 \u0627\u0644\u0645\u0635\u063a\u0651\u0631 \u0639\u0644\u0649 \u0627\u0644\u0634\u0627\u0634\u0629) \u0641\u0627\u0644\u0646\u0635 \u0628\u064a\u0641\u0636\u0644 \u062d\u0627\u062f 100%. */\n",
]
replace_block(2, e, new_header)

# ---------- E2: heal flag on MaskOvl ----------
i = find_one(lambda l: "stamps?: Stamp[];" in l, "MaskOvl stamps")
lines.insert(i + 1, "  /** \u0645\u062d\u0648 \u062d\u0642\u064a\u0642\u064a: \u0627\u0644\u062c\u0632\u0621 \u0628\u064a\u062a\u0634\u0627\u0644 \u062e\u0627\u0644\u0635 \u0648\u0627\u0644\u0645\u0643\u0627\u0646 \u0628\u064a\u062a\u0639\u0628\u0651\u0649 \u0645\u0646 \u0627\u0644\u0628\u0643\u0633\u0644\u0627\u062a \u0627\u0644\u0644\u064a \u062d\u0648\u0627\u0644\u064a\u0647 */\n  heal?: boolean;\n")

# ---------- E3: TEXT_COLORS white first ----------
i = find_one(lambda l: '"#111111", "#374151"' in l, "TEXT_COLORS row1")
lines[i] = '  /* \u0627\u0644\u0623\u0628\u064a\u0636 \u0623\u0648\u0644 \u062d\u0627\u062c\u0629 \u2014 \u0647\u0648 \u0627\u0644\u0627\u0641\u062a\u0631\u0627\u0636\u064a \u0639\u0634\u0627\u0646 \u0627\u0644\u0643\u0644\u0627\u0645 \u064a\u0628\u0627\u0646 \u0639\u0644\u0649 \u0627\u0644\u0635\u0648\u0631 \u0627\u0644\u063a\u0627\u0645\u0642\u0629 */\n  "#ffffff", "#111111", "#374151", "#6b7280", "#d1d5db", "#78350f", "#b45309",\n'

# ---------- E4: txtColor default white ----------
i = find_one(lambda l: 'useState("#111111")' in l, "txtColor default")
lines[i] = '  /* \u0627\u0644\u0623\u0628\u064a\u0636 \u0627\u0641\u062a\u0631\u0627\u0636\u064a \u2014 \u0623\u063a\u0644\u0628 \u0627\u0644\u0643\u062a\u0627\u0628\u0629 \u0639\u0644\u0649 \u0627\u0644\u0635\u0648\u0631 \u0628\u062a\u0643\u0648\u0646 \u0639\u0644\u0649 \u062e\u0644\u0641\u064a\u0627\u062a \u063a\u0627\u0645\u0642\u0629 */\n  const [txtColor, setTxtColor] = useState("#ffffff");\n'

# ---------- E5: inpainting functions before component ----------
i = find_one(lambda l: "export default function ImageEditorDialog" in l, "component start")
heal_code = r'''/* ---------- \u0627\u0644\u0645\u062d\u0648 \u0627\u0644\u062d\u0642\u064a\u0642\u064a (inpainting) ---------- */

/** \u062a\u0645\u0631\u064a\u0631\u0629 \u062a\u0646\u0639\u064a\u0645 3\u00d73 \u062c\u0648\u0647 \u0627\u0644\u062d\u0641\u0631\u0629 \u0628\u0633 \u2014 \u0628\u062a\u0646\u0639\u0651\u0645 \u0645\u0648\u062c\u0627\u062a \u0627\u0644\u062a\u0639\u0628\u0626\u0629 */
function blurHolePass(
  from: Uint8ClampedArray,
  to: Uint8ClampedArray,
  hole: Uint8Array,
  ew: number,
  eh: number
) {
  for (let y = 0; y < eh; y += 1) {
    for (let x = 0; x < ew; x += 1) {
      const i = y * ew + x;
      if (!hole[i]) {
        to[i * 4] = from[i * 4];
        to[i * 4 + 1] = from[i * 4 + 1];
        to[i * 4 + 2] = from[i * 4 + 2];
        to[i * 4 + 3] = from[i * 4 + 3];
        continue;
      }
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= eh) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= ew) continue;
          const j = ny * ew + nx;
          r += from[j * 4];
          g += from[j * 4 + 1];
          b += from[j * 4 + 2];
          n += 1;
        }
      }
      to[i * 4] = r / n;
      to[i * 4 + 1] = g / n;
      to[i * 4 + 2] = b / n;
      to[i * 4 + 3] = 255;
    }
  }
}

/** \u0645\u062d\u0648 \u062d\u0642\u064a\u0642\u064a: \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0645\u062d\u062f\u062f \u0641\u064a \u0627\u0644\u0645\u0627\u0633\u0643 \u0628\u064a\u062a\u0634\u0627\u0644 \u062e\u0627\u0644\u0635 \u0645\u0646 \u0627\u0644\u0635\u0648\u0631\u0629 \u0648\u0645\u0643\u0627\u0646\u0647
 * \u0628\u064a\u062a\u0639\u0628\u0651\u0649 \u0645\u0648\u062c\u0629 \u0645\u0648\u062c\u0629 \u0645\u0646 \u0628\u0631\u0647 \u0644\u062c\u0648\u0647 \u0628\u0645\u062a\u0648\u0633\u0637 \u062c\u064a\u0631\u0627\u0646\u0647 \u0627\u0644\u0645\u0639\u0631\u0648\u0641\u064a\u0646\u060c \u0628\u0639\u062f\u064a\u0646 \u062a\u0646\u0639\u064a\u0645
 * \u062e\u0641\u064a\u0641 \u062c\u0648\u0647 \u0627\u0644\u062d\u0641\u0631\u0629 \u2014 \u0641\u0627\u0644\u0646\u062a\u064a\u062c\u0629 \u062a\u0631\u062c\u0639 \u0634\u0643\u0644 \u0627\u0644\u062e\u0644\u0641\u064a\u0629 \u0627\u0644\u0644\u064a \u062d\u0648\u0627\u0644\u064a\u0646 \u0645\u0646 \u063a\u064a\u0631 \u0623\u064a \u0644\u0648\u0646 \u0633\u0627\u062f. */
function healHole(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
  mask: Uint8Array
) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  if (bw <= 0 || bh <= 0 || x0 > W - 1 || y0 > H - 1) return;
  /* \u0645\u0633\u0627\u062d\u0629 \u0623\u0648\u0633\u0639 \u062d\u0648\u0627\u0644\u064a\u0646 \u0627\u0644\u062d\u0641\u0631\u0629 \u0639\u0634\u0627\u0646 \u0627\u0644\u0639\u064a\u0646\u0629 \u0627\u0644\u0644\u064a \u0628\u0646\u0639\u062a\u0645\u062f \u0639\u0644\u064a\u0647\u0627 \u062a\u0628\u0642\u0649 \u0643\u0627\u0641\u064a\u0629 */
  const ex0 = Math.max(0, x0 - 14);
  const ey0 = Math.max(0, y0 - 14);
  const ex1 = Math.min(W - 1, x0 + bw - 1 + 14);
  const ey1 = Math.min(H - 1, y0 + bh - 1 + 14);
  const ew = ex1 - ex0 + 1;
  const eh = ey1 - ey0 + 1;
  const snap = ctx.getImageData(ex0, ey0, ew, eh);
  const d = snap.data;
  const hole = new Uint8Array(ew * eh);
  let unknown = 0;
  for (let y = 0; y < bh; y += 1) {
    const gy = y0 + y - ey0;
    if (gy < 0 || gy >= eh) continue;
    for (let x = 0; x < bw; x += 1) {
      const gx = x0 + x - ex0;
      if (gx < 0 || gx >= ew) continue;
      if (mask[y * bw + x]) {
        hole[gy * ew + gx] = 1;
        unknown += 1;
      }
    }
  }
  if (!unknown) return;
  const known = new Uint8Array(ew * eh);
  for (let i = 0; i < known.length; i += 1) known[i] = hole[i] ? 0 : 1;
  /* \u0645\u0648\u062c\u0627\u062a \u0627\u0644\u062a\u0639\u0628\u0626\u0629: \u0643\u0644 \u0645\u0648\u062c\u0629 \u0628\u0646\u0645\u0644\u064a \u0628\u0643\u0633\u0644\u0627\u062a \u0627\u0644\u062d\u0641\u0631\u0629 \u0627\u0644\u0644\u064a \u0644\u064a\u0647\u0627 \u062c\u064a\u0631\u0627\u0646 \u0645\u0639\u0631\u0648\u0641\u064a\u0646 */
  let guard = ew * eh + 8;
  while (unknown > 0 && guard > 0) {
    guard -= 1;
    const wave: number[] = [];
    for (let y = 0; y < eh; y += 1) {
      for (let x = 0; x < ew; x += 1) {
        const i = y * ew + x;
        if (known[i]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const ny = y + dy;
          if (ny < 0 || ny >= eh) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            if (!dx && !dy) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= ew) continue;
            const j = ny * ew + nx;
            if (!known[j]) continue;
            r += d[j * 4];
            g += d[j * 4 + 1];
            b += d[j * 4 + 2];
            n += 1;
          }
        }
        if (n >= 2) {
          d[i * 4] = r / n;
          d[i * 4 + 1] = g / n;
          d[i * 4 + 2] = b / n;
          d[i * 4 + 3] = 255;
          wave.push(i);
        }
      }
    }
    if (!wave.length) break;
    for (const i of wave) known[i] = 1;
    unknown -= wave.length;
  }
  /* \u0644\u0648 \u0641\u0636\u0644\u062a \u0628\u0643\u0633\u0644\u0627\u062a \u0645\u062d\u0628\u0648\u0633\u0629 (\u062d\u0627\u0644\u0629 \u0646\u0627\u062f\u0631\u0629) \u0628\u0646\u0645\u0644\u064a\u0647\u0627 \u0628\u0645\u062a\u0648\u0633\u0637 \u062d\u0627\u0641\u0629 \u0627\u0644\u0645\u0633\u0627\u062d\u0629 */
  if (unknown > 0) {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < known.length; i += 1) {
      if (known[i]) {
        r += d[i * 4];
        g += d[i * 4 + 1];
        b += d[i * 4 + 2];
        n += 1;
      }
    }
    if (n > 0) {
      for (let i = 0; i < known.length; i += 1) {
        if (!known[i]) {
          d[i * 4] = r / n;
          d[i * 4 + 1] = g / n;
          d[i * 4 + 2] = b / n;
          d[i * 4 + 3] = 255;
        }
      }
    }
  }
  /* \u062a\u0645\u0631\u064a\u0631\u062a\u064a\u0646 \u062a\u0646\u0639\u064a\u0645 \u062c\u0648\u0647 \u0627\u0644\u062d\u0641\u0631\u0629 \u0628\u0633 \u2014 \u0639\u0634\u0627\u0646 \u0645\u0648\u062c\u0627\u062a \u0627\u0644\u062a\u0639\u0628\u0626\u0629 \u0645\u0627 \u062a\u0633\u064a\u0628\u0634 \u062e\u0637\u0648\u0637 */
  const tmp = new Uint8ClampedArray(d.length);
  blurHolePass(d, tmp, hole, ew, eh);
  blurHolePass(tmp, d, hole, ew, eh);
  ctx.putImageData(snap, ex0, ey0);
}

/** \u0645\u062d\u0648 \u062d\u0642\u064a\u0642\u064a \u0628\u0641\u0631\u0634\u0627\u0629 \u0627\u0644\u0645\u0645\u062d\u0627\u0629 \u2014 \u0645\u0627\u0633\u0643 \u0627\u0644\u062f\u0648\u0627\u0626\u0631 \u0648\u0628\u0639\u062f\u0647\u0627 \u062a\u0639\u0628\u0626\u0629 \u0645\u0646 \u062d\u0648\u0627\u0644\u064a\u0646 */
function healStamps(ctx: CanvasRenderingContext2D, stamps: Stamp[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of stamps) {
    x0 = Math.min(x0, s.x - s.d / 2);
    y0 = Math.min(y0, s.y - s.d / 2);
    x1 = Math.max(x1, s.x + s.d / 2);
    y1 = Math.max(y1, s.y + s.d / 2);
  }
  const bx0 = Math.max(0, Math.floor(x0));
  const by0 = Math.max(0, Math.floor(y0));
  const bx1 = Math.min(ctx.canvas.width - 1, Math.ceil(x1));
  const by1 = Math.min(ctx.canvas.height - 1, Math.ceil(y1));
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  if (bw <= 0 || bh <= 0) return;
  const mask = new Uint8Array(bw * bh);
  for (const s of stamps) {
    const r = s.d / 2 + 1;
    const sx0 = Math.max(0, Math.floor(s.x - r) - bx0);
    const sx1 = Math.min(bw - 1, Math.ceil(s.x + r) - bx0);
    const sy0 = Math.max(0, Math.floor(s.y - r) - by0);
    const sy1 = Math.min(bh - 1, Math.ceil(s.y + r) - by0);
    const r2 = r * r;
    for (let y = sy0; y <= sy1; y += 1) {
      for (let x = sx0; x <= sx1; x += 1) {
        const dx = bx0 + x - s.x;
        const dy = by0 + y - s.y;
        if (dx * dx + dy * dy <= r2) mask[y * bw + x] = 1;
      }
    }
  }
  healHole(ctx, bx0, by0, bw, bh, mask);
}

'''
lines.insert(i, heal_code)

# ---------- E6: draw() mask branch -> heal ----------
i = next(k for k in range(len(lines) - 1)
         if 'if (o.kind === "mask") {' in lines[k] and "ctx.fillStyle = o.color;" in lines[k + 1])
lines[i + 1] = ('          /* \u0627\u0644\u0645\u062d\u0648 \u0627\u0644\u062d\u0642\u064a\u0642\u064a: \u0627\u0644\u0645\u0646\u0637\u0642\u0629 \u0628\u062a\u062a\u0634\u0627\u0644 \u062e\u0627\u0644\u0635 \u0648\u0627\u0644\u0645\u0643\u0627\u0646 \u0628\u064a\u062a\u0639\u0628\u0651\u0649 \u0645\u0646 \u062d\u0648\u0627\u0644\u064a\u0646\u0627 */\n'
                '          if (o.heal && o.stamps) {\n'
                '            healStamps(ctx, o.stamps);\n'
                '            continue;\n'
                '          }\n'
                '          ctx.fillStyle = o.color;\n')

# ---------- E7: erase preview translucent ----------
i = find_one(lambda l: "for (const s of erasePreview) {" in l, "erase preview loop")
assert "ctx.fillStyle = maskColor;" in lines[i - 1], lines[i - 1]
lines[i - 1] = '        /* \u0645\u0639\u0627\u064a\u0646\u0629 \u0634\u0641\u0627\u0641\u0629 \u2014 \u0628\u062a\u0648\u0631\u0651\u064a \u0627\u0644\u062c\u0632\u0621 \u0627\u0644\u0644\u064a \u0647\u064a\u062a\u0634\u0627\u0644 \u062e\u0627\u0644\u0635 \u0648\u0627\u0644\u0645\u0643\u0627\u0646 \u0647\u064a\u062a\u0639\u0628\u0651\u0649 \u0645\u0646 \u062d\u0648\u0627\u0644\u064a\u0647 */\n        ctx.fillStyle = "rgba(14,165,233,0.35)";\n'

# ---------- E8: erase preview dashed border ----------
i = find_one(lambda l: "ctx.strokeRect(b.x, b.y, b.w, b.h);" in l, "erase preview stroke")
lines[i] = ('        ctx.setLineDash([Math.max(6, natSize.w / 120), Math.max(6, natSize.w / 120)]);\n'
            '        ctx.strokeRect(b.x, b.y, b.w, b.h);\n'
            '        ctx.setLineDash([]);\n')

# ---------- E9: select hit-test skips healed overlays ----------
i = find_one(lambda l: "const o = ovls[i]!;" in l, "select hit-test")
lines.insert(i + 1, '      if (o.kind === "mask" && o.heal) continue; /* \u0627\u0644\u0645\u062d\u0648\u0627\u062a \u0627\u0644\u062d\u0642\u064a\u0642\u064a\u0629 \u0645\u062f\u0645\u062c\u0629 \u0641\u064a \u0627\u0644\u0628\u0643\u0633\u0644\u0627\u062a \u2014 \u0645\u064a\u0646\u0641\u0639\u0634 \u062a\u062a\u062d\u0631\u0643 */\n')

# ---------- E10: erase commit -> heal overlay (no selection) ----------
i = find_one(lambda l: l.strip() == "color: maskColor,", "erase commit color")
assert "stamps," in lines[i + 1] and "setSelId(id);" in lines[i + 4], (lines[i + 1], lines[i + 4])
lines[i] = '            color: "",\n            heal: true,\n'
replace_block(i + 4, i + 4, [])  # شيل setSelId بس — اقفالات الـ object والـ array تفضل زي ما هي

# ---------- E11: remove "erase color" picker (first MASK_COLORS.map inside erase block) ----------
i = find_one(lambda l: '{tool === "erase" && (' in l, "erase toolbar block")
j = next(k for k in range(i, len(lines)) if "MASK_COLORS.map" in lines[k])
assert "<span" in lines[j - 1]
end = next(k for k in range(j, len(lines)) if "))}" in lines[k])
replace_block(j - 1, end, [])

# ---------- E12: erase hint text ----------
i = find_one(lambda l: l.rstrip("\n") == '      : tool === "erase"', "hint erase branch")
lines[i + 1] = ('        ? "\u062d\u0637\u0651 \u0639\u0644\u0649 \u0627\u0644\u062d\u0631\u0641 \u0623\u0648 \u0627\u0644\u0643\u0644\u0645\u0629 \u0648\u0647\u064a \u0647\u062a\u062a\u0634\u0627\u0644 \u062e\u0627\u0644\u0635 \u0645\u0646 \u0627\u0644\u0635\u0648\u0631\u0629 \u2014 \u0648\u0627\u0644\u0645\u0643\u0627\u0646 \u0647\u064a\u062a\u0639\u0628\u0651\u0649 \u062a\u0644\u0642\u0627\u0626\u064a\u064b\u0627 \u0645\u0646 \u0627\u0644\u0635\u0648\u0631\u0629 \u0627\u0644\u0644\u064a \u062d\u0648\u0627\u0644\u064a\u0647\u060c \u0645\u0646 \u063a\u064a\u0631 \u0644\u0648\u0646 \u0623\u0628\u064a\u0636"\n')

# ---------- E13: erase button title + aria-label ----------
i = find_one(lambda l: 'tool === "erase" ? "bg-sky-600 text-white"' in l, "erase button class")
lines[i - 4] = '          title="\u0645\u0645\u062d\u0627\u0629 \u0628\u062a\u0634\u064a\u0644 \u0627\u0644\u062d\u0631\u0641 \u0623\u0648 \u0627\u0644\u0643\u0644\u0645\u0629 \u062e\u0627\u0644\u0635 \u0645\u0646 \u0627\u0644\u0635\u0648\u0631\u0629 \u2014 \u0648\u0627\u0644\u0645\u0643\u0627\u0646 \u0628\u064a\u062a\u0639\u0628\u0651\u0649 \u0645\u0646 \u0627\u0644\u0644\u064a \u062d\u0648\u0627\u0644\u064a\u0647"\n'
lines[i - 3] = '          aria-label="\u0623\u062f\u0627\u0629 \u0645\u0645\u062d\u0627\u0629 \u062a\u0634\u064a\u0644 \u062d\u0631\u0641 \u0623\u0648 \u0643\u0644\u0645\u0629 \u062e\u0627\u0644\u0635 \u0645\u0646 \u0627\u0644\u0635\u0648\u0631\u0629"\n'

open(PATH, "w", encoding="utf-8").write("".join(lines))
print("OK - all 13 edits applied")
