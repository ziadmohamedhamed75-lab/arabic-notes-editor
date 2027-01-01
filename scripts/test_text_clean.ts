import { latexToPlain, sanitizeAiText, cleanExportText, looksLikeLatex } from "../src/lib/text-clean";

const cases: Array<[string, string]> = [
  ["\\frac{16}{2} = 8 m/s", "؟1"],
  ["\\text{Δx} = 16 m", "؟2"],
  ["x = 2t^{2} و \\sqrt{4} = 2", "؟3"],
  ["v_{f} = 8", "؟4"],
  ["\\frac{\\Delta x}{\\Delta t}", "؟5"],
  ["**عنوان مهم** و \\frac{a}{b}", "؟6"],
  ["نص عادي سليم من غير أي كود", "؟7"],
  ["x = 2t² زي ما هي", "؟8"],
  ["\\text{ } فارغ", "؟9"],
];

for (const [input, tag] of cases) {
  console.log(tag, JSON.stringify(input), "=>", JSON.stringify(latexToPlain(input)), "| looks:", looksLikeLatex(input));
}
console.log("sanitizeAiText:", JSON.stringify(sanitizeAiText("**ملخص**\n\\frac{16}{2} = 8\n\nالنهاية")));
console.log("sanitizeAiText plain:", JSON.stringify(sanitizeAiText("سطر عادي — جايب 26")));
console.log("cleanExportText:", JSON.stringify(cleanExportText("طول الإزاحة \\frac{16}{2} = 8 و **مهم** و \\text{Δx} = 16 و \\Delta x")));
console.log("v_{f}:", JSON.stringify(latexToPlain("السرعة v_{f} = 8 m/s")));
