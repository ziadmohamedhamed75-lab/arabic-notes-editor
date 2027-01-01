import { latexToPlain, cleanExportText, looksLikeLatex } from '../src/lib/text-clean.ts';
const cases = [
  'vec{y}avg = (Δx)/(Δt)=(16)/(3-1)=(16)/(2)=8 m/s',
  '\\vec{y}_{avg} = 8 m/s',
  '\\bar{x} = 5',
  'hat{v} = 3',
  'normal english text stays as is',
  '\\frac{Δx}{Δt} = \\vec{v}',
  'endpoint{should not change} and vector stuff',
];
for (const c of cases) {
  console.log(JSON.stringify(c), '→', JSON.stringify(cleanExportText(c)), '| latex?', looksLikeLatex(c));
}
