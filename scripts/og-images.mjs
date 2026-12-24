// Draws the pictures shown when a link to the site is shared (WhatsApp, Facebook, X): public/og-en.png and og-ur.png,
// 1200 x 630, the logo and tagline on the lime look. Drawn in Chrome (puppeteer-core) so Urdu letters join properly.
// Run after changing the logo or tagline:  node scripts/og-images.mjs   (CHROME_PATH=/path/to/chrome for another Chrome)
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const font = (name) => `data:font/ttf;base64,${readFileSync(`public/resume-fonts/${name}.ttf`).toString('base64')}`;
const logo = `data:image/svg+xml;base64,${readFileSync('src/app/icon.svg').toString('base64')}`;

const PICTURES = {
  en: { dir: 'ltr', title: 'Free tools for PDFs, photos and scans', sub: 'Your files never leave your computer' },
  ur: { dir: 'rtl', title: 'PDF، تصاویر اور اسکین کے مفت ٹولز', sub: 'آپ کی فائلیں آپ کے کمپیوٹر سے باہر نہیں جاتیں' },
};

const html = ({ dir, title, sub }) => `<!doctype html><html dir="${dir}"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@500;600&display=swap" rel="stylesheet">
<style>
@font-face { font-family: Poppins; font-weight: 500; src: url(${font('Poppins-Medium')}); }
@font-face { font-family: Poppins; font-weight: 600; src: url(${font('Poppins-SemiBold')}); }
body { margin: 0; width: 1200px; height: 630px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 28px;
  background: linear-gradient(180deg, #dceea4 0%, #fafbf6 80%); color: #121212; font-family: Poppins, 'Noto Naskh Arabic'; text-align: center; }
.brand { display: flex; align-items: center; gap: 24px; font-size: 64px; font-weight: 600; letter-spacing: -0.03em; }
.brand img { width: 112px; height: 112px; }
h1 { margin: 0; max-width: 1000px; font-size: 62px; line-height: ${dir === 'rtl' ? 1.7 : 1.2}; font-weight: 600; }
p { margin: 0; font-size: 30px; font-weight: 500; color: #4a4d45; }
</style></head><body><div class="brand" dir="ltr"><img src="${logo}" alt=""><span>ZipyZee</span></div><h1>${title}</h1><p>${sub}</p></body></html>`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630 });
  for (const [lang, picture] of Object.entries(PICTURES)) {
    await page.setContent(html(picture), { waitUntil: 'load', timeout: 120000 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `public/og-${lang}.png` });
    console.log(`public/og-${lang}.png`);
  }
} finally {
  await browser.close();
}
