# رقعة html2canvas-pro: دمج كلمات السطر الواحد في صندوق واحد
# عشان السطر يترسم fillText واحد — خوارزمية bidi بتاعة الكانفاس تحل السطر
# زي المتصفح بالظبط، والأقواس ما تتعكسش في الجمل الإنجليزية جوه العناوين العربية
import re, sys

FILES = [
    "/home/z/my-project/node_modules/html2canvas-pro/dist/html2canvas-pro.esm.js",
    "/home/z/my-project/node_modules/html2canvas-pro/dist/html2canvas-pro.cjs",
    "/home/z/my-project/node_modules/html2canvas-pro/dist/html2canvas-pro.js",
]

START = "const parseTextBounds = (context, value, styles, node) => {"
END = "const getWrapperBounds = (context, node) => {"

NEW_BODY = r"""const parseTextBounds = (context, value, styles, node) => {
	const textList = breakText(value, styles);
	const textBounds = [];
	const spanList = [];
	let offset = 0;
	textList.forEach((text) => {
		if (styles.textDecorationLine.length || text.trim().length > 0) {
			if (FEATURES.SUPPORT_RANGE_BOUNDS) {
				const clientRects = createRange(node, offset, text.length).getClientRects();
				if (clientRects.length > 1) {
					const subSegments = segmentGraphemes(text);
					let subOffset = 0;
					subSegments.forEach((subSegment) => {
						textBounds.push(new TextBounds(subSegment, Bounds.fromDOMRectList(context, createRange(node, subOffset + offset, subSegment.length).getClientRects())));
						spanList.push([subOffset + offset, subOffset + offset + subSegment.length]);
						subOffset += subSegment.length;
					});
				} else {
					textBounds.push(new TextBounds(text, Bounds.fromDOMRectList(context, clientRects)));
					spanList.push([offset, offset + text.length]);
				}
			} else {
				const replacementNode = node.splitText(text.length);
				textBounds.push(new TextBounds(text, getWrapperBounds(context, node)));
				spanList.push([offset, offset + text.length]);
				node = replacementNode;
			}
		} else if (!FEATURES.SUPPORT_RANGE_BOUNDS) node = node.splitText(text.length);
		offset += text.length;
	});
	/* RTL/bidi line merge — بندمج كلمات السطر البصري الواحد في صندوق واحد
	 * عشان السطر كله يترسم في fillText واحد، وساعتها خوارزمية bidi بتاعة
	 * الكانفاس بتحل السطر زي المتصفح بالظبط. الرسم كلمة-كلمة كان بيحل كل
	 * كلمة معزولة فبيرسم الأقواس اللي جوه الجمل اللاتينية في فقرة عربية
	 * معكوسة «(of Units)» بتطلع «)of Units(» — وده كان «الأقواس اتلغبططت».
	 * بناخد نص السطر الأصلي من قيمته بالمسافات، وبنفلتر الرسم بالغرافيم
	 * (letterSpacing ≠ 0) والكتابة الرأسية زي ما هي. */
	if (styles.letterSpacing === 0 && !isVerticalWritingMode(styles.writingMode) && textBounds.length > 1) {
		const merged = [];
		let cur = null;
		let curStart = 0;
		let curEnd = 0;
		for (let i = 0; i < textBounds.length; i += 1) {
			const tb = textBounds[i];
			const span = spanList[i] || [0, 0];
			if (
				cur &&
				Math.abs(tb.bounds.top - cur.bounds.top) <= 2 &&
				Math.abs(tb.bounds.height - cur.bounds.height) <= 2
			) {
				const left = Math.min(cur.bounds.left, tb.bounds.left);
				const top = Math.min(cur.bounds.top, tb.bounds.top);
				const right = Math.max(cur.bounds.left + cur.bounds.width, tb.bounds.left + tb.bounds.width);
				const bottom = Math.max(cur.bounds.top + cur.bounds.height, tb.bounds.top + tb.bounds.height);
				cur = new TextBounds(value.slice(curStart, span[1]), new Bounds(left, top, right - left, bottom - top));
				curEnd = span[1];
			} else {
				if (cur) merged.push(cur);
				cur = tb;
				curStart = span[0];
				curEnd = span[1];
			}
		}
		if (cur) merged.push(cur);
		return merged;
	}
	return textBounds;
};
"""

for path in FILES:
    try:
        src = open(path, encoding="utf-8").read()
    except FileNotFoundError:
        print("skip (not found):", path)
        continue
    if "RTL/bidi line merge" in src:
        print("already patched:", path)
        continue
    i = src.find(START)
    j = src.find(END, i)
    if i == -1 or j == -1:
        print("PATTERN NOT FOUND in:", path)
        sys.exit(1)
    patched = src[:i] + NEW_BODY + "\n" + src[j:]
    open(path, "w", encoding="utf-8").write(patched)
    print("patched:", path)
print("done")
