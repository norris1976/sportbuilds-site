// Renders apps/five-a-side/og.png (1200x630) with headless Chrome and the self-hosted fonts.
// Needs playwright-core and Chrome at CHROME_PATH (default /usr/bin/google-chrome).
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const fonts = resolve('public/assets/fonts');
const face = `@font-face{font-family:BC;src:url(file://${fonts}/barlow-condensed-800.woff2);font-weight:800}@font-face{font-family:IN;src:url(file://${fonts}/inter-var.woff2);font-weight:400 700}`;
writeFileSync('/tmp/fas-og.html', `<!doctype html><meta charset=utf-8><style>${face}
body{margin:0;width:1200px;height:630px;background:#0c0c0b;color:#f4f1e8;font-family:IN,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 84px;box-sizing:border-box;position:relative;overflow:hidden}
body::before{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(244,241,232,.06) 1px,transparent 1px);background-size:100% 42px}
p.k{position:relative;margin:0 0 28px;font:500 22px/1 IN,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#f4c430}
h1{position:relative;margin:0;font:800 92px/0.95 BC,sans-serif;text-transform:uppercase;max-width:1000px}
.hl{background:#f4c430;color:#131311;padding:0 14px}
p.s{position:relative;margin:34px 0 0;font-size:28px;color:#b9b6ab}</style>
<p class=k>Sport Builds · Issue 3 draft</p>
<h1>Five-a-side<br><span class=hl>Team Picker</span></h1>
<p class=s>Paste who turned up. Get balanced teams. sportbuilds.co/five-a-side/</p>`);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto('file:///tmp/fas-og.html');
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: 'apps/five-a-side/og.png' });
await browser.close();
console.log('wrote apps/five-a-side/og.png');
