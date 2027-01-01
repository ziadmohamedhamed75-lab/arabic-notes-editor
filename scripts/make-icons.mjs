/* يولّد أيقونات التطبيق (PWA) من SVG — قلم وورقة على تدرج بنفسجي */
import sharp from "sharp";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6d28d9"/>
      <stop offset="0.55" stop-color="#7c3aed"/>
      <stop offset="1" stop-color="#c026d3"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#g)"/>
  <circle cx="92" cy="92" r="12" fill="none" stroke="#e9d5ff" stroke-width="7"/>
  <path d="M92 104v46h58" stroke="#e9d5ff" stroke-width="7" fill="none" stroke-linecap="round"/>
  <circle cx="420" cy="420" r="12" fill="none" stroke="#fbcfe8" stroke-width="7"/>
  <path d="M420 408v-48h-60" stroke="#fbcfe8" stroke-width="7" fill="none" stroke-linecap="round"/>
  <rect x="126" y="116" width="260" height="280" rx="30" fill="#ffffff" opacity="0.96"/>
  <rect x="164" y="164" width="130" height="17" rx="8.5" fill="#c4b5fd"/>
  <rect x="164" y="206" width="186" height="12" rx="6" fill="#ddd6fe"/>
  <rect x="164" y="236" width="150" height="12" rx="6" fill="#ddd6fe"/>
  <rect x="164" y="266" width="186" height="12" rx="6" fill="#ddd6fe"/>
  <rect x="164" y="296" width="120" height="12" rx="6" fill="#ddd6fe"/>
  <path d="M342 166 l54 54 -126 126 -64 14 14 -64 z" fill="#f59e0b" stroke="#92400e" stroke-width="9" stroke-linejoin="round"/>
  <path d="M342 166 l54 54 14 -14 a38 38 0 0 0 -54 -54 z" fill="#fbbf24" stroke="#92400e" stroke-width="9" stroke-linejoin="round"/>
</svg>`;

const jobs = [
  ["public/icon-192.png", 192],
  ["public/icon-512.png", 512],
  ["public/apple-touch-icon.png", 180],
];

for (const [out, size] of jobs) {
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .png()
    .toFile(out);
  console.log("wrote", out, size);
}
