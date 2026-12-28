// Dependency-free tests: data validation, "add a week = one entry", Kit wiring is a one-line change,
// forbidden-content guard. Run: npm test
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, cpSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let passed = 0;
const t = (name, fn) => { try { fn(); passed++; console.log('ok  ', name); } catch (e) { console.error('FAIL', name, '\n    ', e.message); process.exitCode = 1; } };
const builds = JSON.parse(readFileSync('data/builds.json', 'utf8'));

t('data: required fields, https URLs, ISO dates, unique issue numbers', () => {
  const seen = new Set();
  for (const b of builds) {
    for (const k of ['issue', 'title', 'description', 'date', 'url', 'repo', 'tags']) assert.ok(b[k] !== undefined && b[k] !== '', `issue ${b.issue} missing ${k}`);
    assert.ok(Number.isInteger(b.issue) && b.issue > 0); assert.ok(!seen.has(b.issue), 'duplicate issue ' + b.issue); seen.add(b.issue);
    assert.match(b.date, /^\d{4}-\d{2}-\d{2}$/); assert.ok(!Number.isNaN(Date.parse(b.date)));
    for (const k of ['url', 'repo', 'fallbackUrl']) if (b[k]) assert.match(b[k], /^https:\/\//, k);
    assert.match(b.repo, /^https:\/\/github\.com\/norris1976\//);
    assert.ok(Array.isArray(b.tags) && b.tags.length > 0);
  }
});

t('data: issue 1 is the Saturday 5K Pace Planner at /5k/; issue 2 is Court Night at /court-night/', () => {
  const a = builds.find((x) => x.issue === 1); const b = builds.find((x) => x.issue === 2);
  assert.equal(a.title, 'Saturday 5K Pace Planner'); assert.equal(a.url, 'https://sportbuilds.co/5k/');
  assert.equal(a.repo, 'https://github.com/norris1976/saturday-5k-pace-planner');
  assert.equal(b.title, 'Court Night'); assert.equal(b.url, 'https://sportbuilds.co/court-night/');
  assert.equal(b.repo, 'https://github.com/norris1976/court-night');
});

function buildCopy(mutate) {
  const dir = mkdtempSync(join(tmpdir(), 'sbtest-'));
  for (const f of ['build.mjs', 'site.config.mjs', 'data', 'public', 'docs/logo-options', 'apps']) cpSync(f, join(dir, f), { recursive: true, filter: (s) => !s.endsWith('.png') || !s.includes('logo-options') });
  mutate(dir);
  const out = execFileSync('node', ['build.mjs'], { cwd: dir }).toString();
  return { dir, out, read: (p) => readFileSync(join(dir, 'dist', p), 'utf8') };
}

t('adding one entry updates archive, home "latest" and sitemap unchanged otherwise', () => {
  const r = buildCopy((dir) => {
    const p = join(dir, 'data/builds.json'); const d = JSON.parse(readFileSync(p, 'utf8'));
    d.push({ issue: 4, title: 'Test Tool Two', description: 'Second tool.', date: '2026-11-02', url: 'https://two.sportbuilds.co', repo: 'https://github.com/norris1976/two', tags: ['test'] });
    writeFileSync(p, JSON.stringify(d));
  });
  const archive = r.read('archive/index.html'); const home = r.read('index.html');
  assert.match(archive, /Test Tool Two/); assert.match(archive, /Saturday 5K Pace Planner/);
  assert.ok(archive.indexOf('Test Tool Two') < archive.indexOf('Saturday 5K Pace Planner'), 'newest first');
  assert.match(home, /This week.s build<\/h2>[\s\S]*Test Tool Two/); assert.match(home, /Recent builds/);
  assert.match(r.read('welcome/index.html'), /Saturday 5K Pace Planner/, 'welcome still lists issue 1');
  assert.match(r.read('issues/4-test-tool-two/index.html'), /What is Test Tool Two\?/);
  assert.match(r.read('sitemap.xml'), /\/issues\/4-test-tool-two\//);
});

t('Kit wired: form action, field names, ids, button text, consent line, no checkbox', () => {
  const r = buildCopy(() => {}); const home = r.read('index.html');
  assert.match(r.out, /CONFIGURED/);
  const form = home.match(/<form id="subscribe-form"[\s\S]*?<\/form>/)[0];
  assert.match(form, /method="post"/); assert.match(form, /action="https:\/\/app\.kit\.com\/forms\/10098455\/subscriptions"/);
  assert.match(form, /data-configured="true"/); assert.match(form, /data-uid="7b44b294d8"/);
  const inputs = [...form.matchAll(/<input[^>]*>/g)].map((m) => m[0]);
  assert.equal(inputs.length, 2, 'exactly two inputs (first name + email)');
  assert.ok(inputs.some((i) => /name="fields\[first_name\]"/.test(i) && /type="text"/.test(i) && /autocomplete="given-name"/.test(i) && /required/.test(i)));
  assert.ok(inputs.some((i) => /name="email_address"/.test(i) && /type="email"/.test(i) && /autocomplete="email"/.test(i) && /required/.test(i)));
  assert.doesNotMatch(form, /type="checkbox"|checked|type="hidden"/, 'no checkbox, nothing pre-ticked, no hidden fields');
  assert.match(form, />Send me the weekly build<\/button>/);
  const consent = 'By subscribing you agree to receive the Sport Builds newsletter from Tim Norris. One confirmation email first; unsubscribe any time. See the <a href="/privacy/">privacy page</a>.';
  assert.ok(form.includes(consent), 'exact consent line with privacy link');
  assert.ok(form.indexOf('class="consent"') < form.indexOf('<button'), 'consent sits above the button');
  assert.doesNotMatch(form, /PLACEHOLDER/); assert.doesNotMatch(home, /powered|formkit|f\.convertkit|ck\.\d\.js/i, 'no Kit badge or embed JS');
});

t('footer on every page has the Nozza.co outbound link (rel=noopener) and nothing else external', () => {
  const r = buildCopy(() => {});
  for (const f of ['index.html', 'archive/index.html', 'welcome/index.html', 'about/index.html', 'privacy/index.html', '404.html', 'issues/1-saturday-5k-pace-planner/index.html', 'issues/2-court-night/index.html', 'issues/3-five-a-side-team-picker/index.html', 'five-a-side/index.html']) {
    const foot = r.read(f).match(/<footer[\s\S]*?<\/footer>/)[0];
    assert.match(foot, /<a href="https:\/\/nozza\.co" rel="noopener">Built by Tim @ Nozza\.co<\/a>/, f);
    assert.equal((foot.match(/https?:\/\//g) ?? []).length, 1, f + ': only one external URL in the footer');
  }
});

t('contact address is set and the form/contact placeholders are gone; About has the real bio and no placeholder; Privacy is a real page', () => {
  const r = buildCopy(() => {});
  assert.match(r.read('about/index.html'), /mailto:hello@sportbuilds\.co/); assert.match(r.read('privacy/index.html'), /mailto:hello@sportbuilds\.co/);
  assert.doesNotMatch(r.read('about/index.html') + r.read('privacy/index.html') + r.read('index.html'), /contact address to be confirmed|paste Kit|Kit form is not connected/);
  { const ab = r.read('about/index.html'); assert.doesNotMatch(ab, /PLACEHOLDER|placeholder/); assert.match(ab, /I&rsquo;m Tim, a developer from Northern Ireland\. I spent years building software, some of it in the elite sport industry, and now build with AI\./); assert.match(ab, /href="https:\/\/nozza\.co\/" rel="noopener">Nozza\.co<\/a>/); assert.doesNotMatch(ab, /vibe/i); } const pv = r.read('privacy/index.html'); assert.doesNotMatch(pv, /PLACEHOLDER|Placeholder|placeholder/); assert.match(pv, /Last updated: 28 December 2026/); assert.match(pv, /five-a-side<\/strong> tool saves the player list, ratings, goalkeeper marks, team count, team size and the shuffle seed/); assert.match(pv, /All of it stays in this browser&rsquo;s localStorage only/); assert.match(pv, /Clear saved data/); assert.match(pv, /at its own page on sportbuilds\.co/); assert.match(pv, /sportbuilds\.co\/5k\//); assert.match(pv, /sportbuilds\.co\/court-night\//); assert.match(pv, /does not carry over/); assert.doesNotMatch(pv, /5k\.sportbuilds\.co\)|court\.sportbuilds\.co\)/); assert.doesNotMatch(pv, /separate website with its own address/);
  for (const u of ['https://www.cloudflare.com/privacypolicy/', 'https://kit.com/privacy', 'https://ico.org.uk/make-a-complaint/']) assert.ok(pv.includes(`href="${u}" rel="noopener"`), u);
  assert.doesNotMatch(pv, /vibe/i); assert.match(pv, /no cookies/); assert.match(pv, /Data Privacy Framework/);
});

t('CSP allows exactly Kit for form posts and fetch, nothing broader', () => {
  const h = buildCopy(() => {}).read('_headers');
  assert.match(h, /connect-src https:\/\/app\.kit\.com;/); assert.match(h, /form-action 'self' https:\/\/app\.kit\.com;/);
  assert.match(h, /script-src 'self';/); assert.match(h, /style-src 'self';/); assert.doesNotMatch(h, /unsafe-|\*\./);
  assert.equal((h.match(/kit\.com/g) ?? []).length, 2, 'kit.com appears only in connect-src and form-action');
});

t('Kit not configured (REPLACE_ME): no form action, flagged unconfigured, placeholders visible', () => {
  const r = buildCopy((dir) => { const p = join(dir, 'site.config.mjs'); writeFileSync(p, readFileSync(p, 'utf8').replace("KIT_FORM_ID = '10098455'", "KIT_FORM_ID = 'REPLACE_ME'").replace(/KIT_CONSENT_TEXT = '.*?';/, "KIT_CONSENT_TEXT = '';")); });
  const home = r.read('index.html');
  assert.match(r.out, /NOT configured/); assert.match(home, /data-configured="false"/);
  assert.doesNotMatch(home, /<form[^>]*app\.kit\.com/); assert.match(home, /PLACEHOLDER: paste Kit/); assert.match(home, /PLACEHOLDER: the Kit form is not connected/);
});

t('design: fonts self-hosted with licence, preloaded, no external font/CSS requests', () => {
  const css = readFileSync('public/assets/style.css', 'utf8'); const r = buildCopy(() => {}); const home = r.read('index.html');
  const faces = [...css.matchAll(/url\((\/assets\/fonts\/[^)]+\.woff2)\)/g)].map((m) => m[1]);
  assert.ok(faces.length >= 3, 'three font files'); for (const f of faces) assert.ok(statSync('public' + f).size > 5000, f);
  assert.doesNotMatch(css, /url\(\s*['"]?https?:|@import/i); assert.match(readFileSync('public/assets/fonts/LICENSE.txt', 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/i);
  assert.match(home, /rel="preload"[^>]+inter-var\.[0-9a-f]{10}\.woff2[^>]+crossorigin/);
  assert.match(css, /prefers-reduced-motion: no-preference/); assert.match(css, /font-display:swap/);
});

t('design: every <img> has alt text, width and height; WebP files are small', () => {
  const r = buildCopy(() => {});
  for (const f of ['index.html', 'archive/index.html', 'issues/1-saturday-5k-pace-planner/index.html', 'issues/2-court-night/index.html', 'issues/3-five-a-side-team-picker/index.html']) for (const m of r.read(f).matchAll(/<img[^>]*>/g)) {
    assert.match(m[0], /alt="[^"]{20,}"/, 'alt text: ' + m[0].slice(0, 80)); assert.match(m[0], /width="\d+"/); assert.match(m[0], /height="\d+"/);
    const src = m[0].match(/src="([^"]+)"/)[1]; assert.ok(statSync('public' + src.replace(/\.[0-9a-f]{10}(\.\w+)$/, '$1')).size < 60000, src + ' under 60 KB');
  }
});

t('design: logo comes from LOGO_OPTION (header lockup + favicon), one-line swap', () => {
  const home = buildCopy(() => {}).read('index.html'); assert.match(home, /<a class="brand"[^>]*aria-label="Sport Builds, home"><svg[^>]*aria-hidden="true"/);
  for (const k of ['a', 'b', 'c', 'b-final']) {
    const r = buildCopy((dir) => { const p = join(dir, 'site.config.mjs'); writeFileSync(p, readFileSync(p, 'utf8').replace(/LOGO_OPTION = '[\w-]+'/, `LOGO_OPTION = '${k}'`)); });
    assert.equal(r.read(r.read('index.html').match(/rel="icon" href="\/([^"]+)"/)[1]), readFileSync(`docs/logo-options/option-${k}-mark.svg`, 'utf8')); assert.match(r.read('index.html'), new RegExp('<svg[^>]*class="logo"'));
  }
});

t('design: colour tokens meet WCAG AA (4.5:1 text, 3:1 for the accent focus/fill pairs) in light and dark', () => {
  const css = readFileSync('public/assets/style.css', 'utf8');
  const blocks = { light: css.match(/:root \{([^}]*)\}/)[1], dark: css.match(/prefers-color-scheme: dark\) \{\s*:root \{([^}]*)\}/)[1] };
  const vars = (b) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
  const L = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const light = vars(blocks.light), dark = { ...light, ...vars(blocks.dark) };
  const pairs = [['ink', 'paper'], ['muted', 'paper'], ['muted', 'card'], ['ink', 'card'], ['link', 'paper'], ['eyebrow', 'paper'], ['on-accent', 'accent'], ['on-band', 'band'], ['on-band-muted', 'band'], ['accent', 'band'], ['ok', 'band'], ['bad', 'band'], ['warn', 'paper']];
  for (const [name, th] of [['light', light], ['dark', dark]]) for (const [f, b] of pairs) assert.ok(ratio(th[f], th[b]) >= 4.5, `${name}: ${f} on ${b} = ${ratio(th[f], th[b]).toFixed(2)}`);
  for (const [name, th] of [['light', light], ['dark', dark]]) assert.ok(ratio(th.focus, th.paper) >= 3, name + ' focus ring contrast');
});

t('design: final palette has no green (css, svg logos used by the site, images config)', () => {
  const css = readFileSync('public/assets/style.css', 'utf8');
  const hexes = [...new Set([...css.matchAll(/#([0-9a-fA-F]{6})\b/g)].map((m) => m[1].toLowerCase()))];
  const hsl = (h) => { const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return [0, 0, mx]; let hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(hh * 60 + 360) % 360, d / (1 - Math.abs(mx + mn - 1)), (mx + mn) / 2]; };
  for (const h of hexes) { const [hue, sat, l] = hsl(h); assert.ok(!(hue > 70 && hue < 190 && sat > 0.08 && l > 0.03), `green-ish colour #${h} in style.css`); }
  for (const f of ['option-b-final', 'option-b-final-mark', 'option-b-final-dark', 'option-b-final-light', 'option-b-final-mark-light']) {
    const svg = readFileSync(`docs/logo-options/${f}.svg`, 'utf8'); assert.doesNotMatch(svg, /0b3d2e|14604a/i, f + ' must not use the old green');
  }
  assert.match(readFileSync('site.config.mjs', 'utf8'), /LOGO_OPTION = 'b-final'/);
});

t('cache safety: every referenced /assets file is fingerprinted, exists, and is served immutable; HTML revalidates', () => {
  const r = buildCopy(() => {}); const hashed = /\.[0-9a-f]{10}\.[a-z0-9]+$/;
  const pages = ['index.html', 'archive/index.html', 'about/index.html', 'privacy/index.html', 'welcome/index.html', '404.html', 'issues/1-saturday-5k-pace-planner/index.html', 'issues/2-court-night/index.html', 'issues/3-five-a-side-team-picker/index.html'];
  const refs = new Set(); for (const f of [...pages.map((p) => r.read(p)), r.read(r.read('index.html').match(/\/assets\/style\.[0-9a-f]{10}\.css/)[0].slice(1))]) for (const m of f.matchAll(/\/assets\/[^"'()\s]+/g)) refs.add(m[0]);
  assert.ok(refs.size >= 10, 'found assets: ' + refs.size);
  for (const a of refs) { assert.match(a, hashed, 'not fingerprinted: ' + a); assert.ok(r.read(a.slice(1)).length > 0, 'missing file ' + a); }
  const home = r.read('index.html');
  for (const re of [/href="\/assets\/style\.[0-9a-f]{10}\.css"/, /src="\/assets\/subscribe\.[0-9a-f]{10}\.js"/, /rel="icon" href="\/assets\/favicon\.[0-9a-f]{10}\.svg"/, /rel="apple-touch-icon" href="\/assets\/apple-touch-icon\.[0-9a-f]{10}\.png"/, /og:image" content="https:\/\/sportbuilds\.co\/assets\/og\.[0-9a-f]{10}\.png"/]) assert.match(home, re);
  assert.doesNotMatch(r.read(r.read('index.html').match(/\/assets\/style\.[0-9a-f]{10}\.css/)[0].slice(1)), /url\(\/assets\/[^)]*(?<![0-9a-f]{10}\.woff2)\)/, 'css font urls hashed');
  const h = r.read('_headers');
  // Pages joins Cache-Control from every matching rule, so immutable must never match the stable-named /assets/issue-1/* email images
  const imm = 'Cache-Control: public, max-age=31536000, immutable';
  assert.match(h, new RegExp('\\n/assets/:file\\n {2}' + imm)); assert.match(h, new RegExp('\\n/assets/img/\\*\\n {2}' + imm)); assert.match(h, new RegExp('\\n/assets/fonts/\\*\\n {2}' + imm));
  assert.doesNotMatch(h, /\n\/assets\/\*\n/, 'a bare /assets/* immutable rule would also match /assets/issue-1/*');
  assert.match(h, /\n\/assets\/issue-1\/\*\n {2}Cache-Control: public, max-age=3600\n/);
  assert.match(h, /\n\/assets\/issue-2\/\*\n {2}Cache-Control: public, max-age=3600\n/);
  assert.equal(h.match(/max-age=3600/g).length, 2);
  for (const p of ['/', '/archive/*', '/about/*', '/privacy/*', '/issues/*', '/five-a-side/*', '/404.html', '/sitemap.xml']) assert.match(h, new RegExp('\\n' + p.replace(/[*.\/]/g, '\\$&') + '\\n {2}Cache-Control: public, max-age=0, must-revalidate'));
  // content changes -> new URL
  const r2 = buildCopy((dir) => { const p = join(dir, 'public/assets/style.css'); writeFileSync(p, readFileSync(p, 'utf8') + '\n/* changed */'); });
  assert.notEqual(r2.read('index.html').match(/style\.([0-9a-f]{10})\.css/)[1], home.match(/style\.([0-9a-f]{10})\.css/)[1], 'css hash changes with content');
});

t('issue-1 email images: stable names (not fingerprinted), webp + jpg, <= 200 KB, <= 1200 px wide, short cache, no-transform kept', () => {
  const r = buildCopy(() => {}); const rb = (p) => readFileSync(join(r.dir, 'dist', p));
  for (const n of ['planner-desktop', 'planner-phone']) for (const ext of ['webp', 'jpg']) {
    const f = `assets/issue-1/${n}.${ext}`; const b = rb(f);
    assert.ok(b.length > 1000 && b.length < 200 * 1024, f + ' size ' + b.length);
    if (ext === 'jpg') { assert.equal(b[0], 0xff); assert.equal(b[1], 0xd8); } else assert.equal(b.slice(8, 12).toString(), 'WEBP');
  }
  const wd = (f) => { const b = rb(f); return f.endsWith('jpg') ? (() => { let i = 2; while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return b.readUInt16BE(i + 7); i += 2 + b.readUInt16BE(i + 2); } })() : (b.slice(12, 16).toString() === 'VP8X' ? 1 + b.readUIntLE(24, 3) : b.slice(12, 16).toString() === 'VP8L' ? 1 + (b.readUInt16LE(21) & 0x3fff) : b.readUInt16LE(26) & 0x3fff); };
  for (const f of ['planner-desktop.webp', 'planner-desktop.jpg', 'planner-phone.webp', 'planner-phone.jpg']) assert.ok(wd('assets/issue-1/' + f) <= 1200, f + ' width');
  assert.match(r.read('_headers'), /\/\*\n(?: {2}.*\n)* {2}Cache-Control: no-transform\n/);
});

t('welcome is noindex and not in the sitemap; others are indexable', () => {
  const r = buildCopy(() => {});
  assert.match(r.read('welcome/index.html'), /<meta name="robots" content="noindex, nofollow">/);
  assert.match(r.read('404.html'), /noindex/); assert.doesNotMatch(r.read('sitemap.xml'), /welcome/);
  for (const p of ['index.html', 'archive/index.html', 'about/index.html', 'privacy/index.html', 'issues/1-saturday-5k-pace-planner/index.html', 'issues/2-court-night/index.html', 'issues/3-five-a-side-team-picker/index.html', 'five-a-side/index.html']) assert.doesNotMatch(r.read(p), /noindex/, p);
  assert.match(r.read('_headers'), /\/welcome[\s\S]*X-Robots-Tag: noindex/);
});

t('five-a-side is built, indexable, canonical, and listed in sitemap, llms.txt, home and archive', () => {
  const r = buildCopy(() => {});
  const html = r.read('five-a-side/index.html');
  assert.doesNotMatch(html, /noindex/);
  assert.match(html, /<a class="brand"[^>]*aria-label="Sport Builds, home"><svg[^>]*class="logo"/);
  assert.match(html, /Leave a rating at 3 if you do not want to rank anyone/);
  assert.doesNotMatch(html, /leave the rating blank/i);
  assert.match(readFileSync('apps/five-a-side/app.css', 'utf8'), /\.gk-label \{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/);
  assert.match(html, /<link rel="canonical" href="https:\/\/sportbuilds\.co\/five-a-side\/">/);
  assert.match(html, /property="og:url" content="https:\/\/sportbuilds\.co\/five-a-side\/"/);
  assert.match(html, /Five-a-side Team Picker/);
  assert.match(html, /href="\/#subscribe"/);
  assert.match(html, /href="\/"/);
  const foot = html.match(/<footer[\s\S]*?<\/footer>/)[0];
  for (const href of ['/', '/archive/', '/about/', '/privacy/']) assert.ok(foot.includes(`href="${href}"`), 'five-a-side footer links ' + href);
  assert.match(r.read('sitemap.xml'), /<loc>https:\/\/sportbuilds\.co\/five-a-side\/<\/loc><lastmod>2026-12-28<\/lastmod>/);
  assert.match(r.read('sitemap.xml'), /\/issues\/3-five-a-side-team-picker\//);
  assert.match(r.read('sitemap.xml'), /https:\/\/sportbuilds\.co\/5k\//);
  assert.match(r.read('sitemap.xml'), /https:\/\/sportbuilds\.co\/court-night\//);
  assert.match(r.read('llms.txt'), /Five-a-side Team Picker/);
  assert.match(r.read('llms.txt'), /https:\/\/sportbuilds\.co\/five-a-side\//);
  assert.match(r.read('llms-full.txt'), /Five-a-side Team Picker/);
  assert.match(r.read('index.html'), /Five-a-side Team Picker/);
  assert.match(r.read('archive/index.html'), /Five-a-side Team Picker/);
  assert.match(r.read('welcome/index.html'), /Five-a-side Team Picker/);
  assert.match(r.read('issues/3-five-a-side-team-picker/index.html'), /Five-a-side Team Picker/);
  assert.doesNotMatch(r.read('_headers'), /\/five-a-side[\s\S]*X-Robots-Tag: noindex/);
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.equal(ld.length, 1);
  const types = ld[0]['@graph'].map((n) => n['@type']);
  assert.ok(types.includes('WebApplication')); assert.ok(types.includes('FAQPage'));
  const faq = ld[0]['@graph'].find((n) => n['@type'] === 'FAQPage');
  const visible = html.match(/<dl class="faq">[\s\S]*?<\/dl>/)[0].replace(/<[^>]+>/g, '');
  for (const q of faq.mainEntity) { assert.ok(visible.includes(q.name), q.name); assert.ok(visible.includes(q.acceptedAnswer.text), q.name); }
  assert.match(html, /og:image" content="https:\/\/sportbuilds\.co\/five-a-side\/og\.png"/);
  assert.ok(r.read('five-a-side/og.png').length > 1000);
});

t('5k and court-night are built at their folder URLs, keep FAQ/JSON-LD/OG, and old subdomain URLs are gone from the live pages', () => {
  const r = buildCopy(() => {});
  const fivek = r.read('5k/index.html'); const court = r.read('court-night/index.html');
  assert.match(fivek, /<link rel="canonical" href="https:\/\/sportbuilds\.co\/5k\/">/);
  assert.match(court, /<link rel="canonical" href="https:\/\/sportbuilds\.co\/court-night\/">/);
  assert.match(fivek, /property="og:image" content="https:\/\/sportbuilds\.co\/5k\/og\.png"/);
  assert.match(court, /property="og:image" content="https:\/\/sportbuilds\.co\/court-night\/og\.png"/);
  assert.match(fivek, /href="\/5k\/style\.css"/); assert.match(fivek, /src="\/5k\/src\/app\.js"/);
  assert.match(court, /href="\/court-night\/style\.css"/); assert.match(court, /src="\/court-night\/src\/app\.js"/);
  assert.match(court, /href="\/court-night\/fonts\/inter-var\.woff2"/);
  for (const html of [fivek, court]) {
    const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    assert.equal(ld.length, 1);
    const types = ld[0]['@graph'].map((n) => n['@type']);
    assert.ok(types.includes('WebApplication')); assert.ok(types.includes('FAQPage'));
    const faq = ld[0]['@graph'].find((n) => n['@type'] === 'FAQPage');
    const visible = html.match(/<(?:dl)(?: class="faq")?>[\s\S]*?<\/dl>/)[0].replace(/<[^>]+>/g, '');
    for (const q of faq.mainEntity) { assert.ok(visible.includes(q.name), q.name); assert.ok(visible.includes(q.acceptedAnswer.text), q.name); }
    assert.doesNotMatch(html, /noindex/);
  }
  assert.ok(r.read('5k/og.png').length > 1000); assert.ok(r.read('court-night/og.png').length > 1000);
  assert.doesNotMatch(fivek + court, /5k\.sportbuilds\.co|court\.sportbuilds\.co/);
  assert.doesNotMatch(fivek + court, /This tool has moved/);
  assert.match(r.read('index.html'), /https:\/\/sportbuilds\.co\/5k\//);
  assert.match(r.read('archive/index.html'), /https:\/\/sportbuilds\.co\/court-night\//);
  assert.match(r.read('llms.txt'), /https:\/\/sportbuilds\.co\/5k\//);
  assert.match(r.read('llms-full.txt'), /https:\/\/sportbuilds\.co\/court-night\//);
  assert.doesNotMatch(r.read('index.html') + r.read('archive/index.html') + r.read('llms.txt') + r.read('llms-full.txt') + r.read('privacy/index.html'), /https:\/\/5k\.sportbuilds\.co|https:\/\/court\.sportbuilds\.co/);
  for (const p of ['/5k', '/5k/', '/5k/*', '/court-night', '/court-night/', '/court-night/*']) assert.match(r.read('_headers'), new RegExp('\\n' + p.replace(/[*.\/]/g, '\\$&') + '\\n {2}Cache-Control: public, max-age=0, must-revalidate'));
  const csp = r.read('_headers').match(/Content-Security-Policy: ([^\n]+)/)[1];
  assert.equal(csp, "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src https://app.kit.com; form-action 'self' https://app.kit.com; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
});

t('redirect bundles: Pages _redirects 301 to the new folders, plus a fallback index.html', () => {
  assert.equal(readFileSync('redirects/5k/_redirects', 'utf8').trim(), '/* https://sportbuilds.co/5k/:splat 301');
  assert.equal(readFileSync('redirects/court-night/_redirects', 'utf8').trim(), '/* https://sportbuilds.co/court-night/:splat 301');
  for (const [dir, dest] of [['5k', 'https://sportbuilds.co/5k/'], ['court-night', 'https://sportbuilds.co/court-night/']]) {
    const html = readFileSync(`redirects/${dir}/index.html`, 'utf8');
    const js = readFileSync(`redirects/${dir}/redirect.js`, 'utf8');
    assert.match(html, new RegExp(`<link rel="canonical" href="${dest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}">`));
    assert.match(html, new RegExp(`http-equiv="refresh" content="0; url=${dest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
    assert.match(html, /<script src="\/redirect\.js"><\/script>/);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
    assert.match(js, /location\.pathname \+ location\.search \+ location\.hash/);
    assert.match(js, new RegExp(dest.replace(/\/$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

t('guard: no forbidden terms (brand/employer) anywhere in the repo', () => {
  const bad = new RegExp(['park\\s?run', 'stat' + 'sports', 'stats' + 'ports'].join('|'), 'i');
  const walk = (d) => readdirSync(d).flatMap((f) => { if (['.git', 'node_modules', 'dist'].includes(f)) return []; const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  for (const f of walk('.')) { if (/\.(png|ico|woff2)$/.test(f) || /(^|\/)test\//.test(f.replace(/\\/g, '/'))) continue; assert.doesNotMatch(readFileSync(f, 'utf8'), bad, f); }
});

t('built pages make no external references except outbound <a> links', () => {
  const r = buildCopy(() => {});
  for (const p of ['index.html', 'archive/index.html', 'welcome/index.html', 'about/index.html', 'privacy/index.html', '404.html', 'issues/1-saturday-5k-pace-planner/index.html', 'issues/2-court-night/index.html', 'issues/3-five-a-side-team-picker/index.html', 'five-a-side/index.html', '5k/index.html', 'court-night/index.html']) {
    const html = r.read(p);
    assert.doesNotMatch(html, /<(script|link|img|iframe)[^>]+(src|href)="https?:\/\/(?!sportbuilds\.co)/, p + ' loads an external resource');
    assert.doesNotMatch(html, /\sstyle="/, p + ' has an inline style attribute (blocked by CSP)');
    assert.doesNotMatch(html, /<script(?![^>]*src=)(?![^>]*type="application\/ld\+json")/, p + ' has an inline script (only application/ld+json data blocks are allowed)');
  }
});

t('AEO: llms.txt is generated at the root, plain text, lists the site, its author and every live tool', () => {
  const r = buildCopy(() => {}); const l = r.read('llms.txt');
  assert.match(l, /^# Sport Builds\n/); assert.match(l, /Tim Norris/); assert.match(l, /Northern Ireland/);
  for (const b of builds) { assert.ok(l.includes(`](${b.url})`), 'llms.txt links ' + b.url); assert.ok(l.includes(b.repo), 'llms.txt links ' + b.repo); }
  for (const p of ['/archive/', '/about/', '/privacy/', '/#subscribe', '/issues/1-saturday-5k-pace-planner/', '/issues/2-court-night/', '/issues/3-five-a-side-team-picker/', '/five-a-side/', '/llms-full.txt']) assert.ok(l.includes(`https://sportbuilds.co${p}`), 'llms.txt links ' + p);
  assert.match(r.read('_headers'), /\n\/llms\.txt\n/);
});

t('AEO: JSON-LD parses on home (WebSite, Organization, ItemList, FAQPage) and about (ProfilePage, Person)', () => {
  const r = buildCopy(() => {});
  const ld = (p) => [...r.read(p).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const home = ld('index.html'); assert.equal(home.length, 1);
  const types = home[0]['@graph'].map((n) => n['@type']);
  for (const t of ['WebSite', 'Organization', 'ItemList', 'FAQPage']) assert.ok(types.includes(t), 'home JSON-LD has ' + t);
  const list = home[0]['@graph'].find((n) => n['@type'] === 'ItemList');
  assert.equal(list.numberOfItems, builds.length); assert.deepEqual(list.itemListElement.map((e) => e.item.url).sort(), builds.map((b) => b.url).sort());
  // FAQ JSON-LD matches the visible FAQ text
  const faq = home[0]['@graph'].find((n) => n['@type'] === 'FAQPage'); const html = r.read('index.html');
  const visible = html.match(/<dl class="faq">[\s\S]*?<\/dl>/)[0].replace(/<[^>]+>/g, '');
  for (const q of faq.mainEntity) { assert.ok(visible.includes(q.name), 'visible question: ' + q.name); assert.ok(visible.includes(q.acceptedAnswer.text), 'visible answer: ' + q.name); }
  const toolsFaq = faq.mainEntity.find((q) => q.name === 'Which sports tools has Sport Builds made so far?');
  assert.match(toolsFaq.acceptedAnswer.text, /Saturday 5K Pace Planner \(issue 1, Running, at sportbuilds\.co\/5k\/; issue page\), Court Night \(issue 2, Padel, at sportbuilds\.co\/court-night\/; issue page\) and Five-a-side Team Picker \(issue 3, Football, at sportbuilds\.co\/five-a-side\/; issue page\)/);
  assert.doesNotMatch(toolsFaq.acceptedAnswer.text, / and Court Night .* and Five-a-side/);
  assert.doesNotMatch(toolsFaq.acceptedAnswer.text, /at sportbuilds\.co;/);
  for (const b of builds) assert.ok(html.includes(`href="${b.pagePath ?? `/issues/${b.issue}-${b.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}/`}"`), 'home FAQ or cards link issue page');
  assert.match(html, /href="\/issues\/1-saturday-5k-pace-planner\/">issue page<\/a>/);
  const about = ld('about/index.html'); assert.equal(about.length, 1);
  const at = about[0]['@graph']; assert.ok(at.some((n) => n['@type'] === 'ProfilePage')); assert.ok(at.some((n) => n['@type'] === 'Person' && n.name === 'Tim Norris'));
  for (const p of ['archive/index.html', 'privacy/index.html']) {
    const blocks = ld(p); assert.equal(blocks.length, 1, p + ' has JSON-LD');
    assert.ok(blocks[0]['@graph'].some((n) => n['@type'] === 'BreadcrumbList'), p + ' has BreadcrumbList');
  }
  assert.equal(ld('welcome/index.html').length, 0, 'welcome has no JSON-LD');
});

t('freshness: welcome lists every live tool and links the archive; archive and about link the signup; sitemap lastmod', () => {
  const r = buildCopy(() => {}); const w = r.read('welcome/index.html');
  for (const b of builds) assert.ok(w.includes(`href="${b.url}"`), 'welcome links ' + b.url);
  assert.match(w, /href="\/archive\/"/); assert.doesNotMatch(w, /Your first build/); assert.match(w, /noindex/);
  for (const p of ['archive/index.html', 'about/index.html']) assert.match(r.read(p), /class="btn primary" href="\/#subscribe"/, p + ' links /#subscribe');
  assert.match(r.read('index.html'), /id="subscribe"/);
  const sm = r.read('sitemap.xml');
  for (const p of ['/', '/archive/', '/about/']) assert.ok(sm.includes(`<loc>https://sportbuilds.co${p}</loc><lastmod>2026-12-28</lastmod>`), p + ' lastmod');
  assert.ok(sm.includes('<loc>https://sportbuilds.co/privacy/</loc><lastmod>2026-12-28</lastmod>'), 'privacy lastmod');
  assert.doesNotMatch(sm, /welcome|llms/);
});

t('SEO: issue pages are indexable, unique, linked from home and archive, and carry matching FAQ JSON-LD', () => {
  const r = buildCopy(() => {});
  const titles = new Set(); const descs = new Set();
  const htmlPath = (p) => p === '/' ? 'index.html' : p.slice(1) + 'index.html';
  for (const p of ['/', '/archive/', '/about/', '/privacy/', '/issues/1-saturday-5k-pace-planner/', '/issues/2-court-night/', '/issues/3-five-a-side-team-picker/', '/five-a-side/']) {
    const html = r.read(htmlPath(p));
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    const desc = html.match(/<meta name="description" content="([^"]+)">/)[1];
    assert.ok(!titles.has(title), 'duplicate title ' + title); titles.add(title);
    assert.ok(!descs.has(desc), 'duplicate description ' + desc); descs.add(desc);
    assert.match(html, new RegExp(`<link rel="canonical" href="https://sportbuilds\\.co${p.replace(/\//g, '\\/')}">`));
    assert.doesNotMatch(html, /noindex/);
  }
  const home = r.read('index.html'); const archive = r.read('archive/index.html');
  for (const b of builds) {
    const slug = `${b.issue}-${b.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
    const path = `/issues/${slug}/`;
    assert.ok(home.includes(`href="${path}"`), 'home links ' + path);
    assert.ok(archive.includes(`href="${path}"`), 'archive links ' + path);
    const html = r.read(`issues/${slug}/index.html`);
    assert.match(html, /<h1>/);
    assert.match(html, /What is /);
    if (b.issue === 1) assert.match(html, /age-grading category, a target and a course/);
    assert.ok(html.includes(`href="${b.url}"`), 'issue page links live tool');
    assert.ok(html.includes(`href="${b.repo}"`), 'issue page links repo');
    if (b.issue === 3) assert.equal(b.repo, 'https://github.com/norris1976/sportbuilds-site/tree/main/apps/five-a-side');
    assert.match(html, /href="\/#subscribe"/);
    assert.match(html, /property="og:type" content="article"/);
    assert.match(html, /name="twitter:title"/);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const types = ld['@graph'].map((n) => n['@type']);
    for (const t of ['BlogPosting', 'WebApplication', 'FAQPage', 'BreadcrumbList']) assert.ok(types.includes(t), path + ' JSON-LD has ' + t);
    const post = ld['@graph'].find((n) => n['@type'] === 'BlogPosting');
    assert.equal(post.datePublished, b.date); assert.equal(post.author.name, 'Tim Norris'); assert.equal(post.publisher.name, 'Sport Builds');
    const app = ld['@graph'].find((n) => n['@type'] === 'WebApplication');
    assert.equal(app.isAccessibleForFree, true); assert.equal(app.applicationCategory, 'SportsApplication'); assert.equal(app.offers.price, 0); assert.equal(app.offers.priceCurrency, undefined);
    assert.equal(app['@id'], `${b.url.replace(/\/+$/, '')}/#app`); assert.doesNotMatch(app['@id'], /\/\/#app/);
    assert.match(html, /<a class="btn" href="https:\/\/github\.com\/norris1976\/[^"]+" target="_blank" rel="noopener">Source code on GitHub/);
    const imgs = [...html.matchAll(/<img[^>]*>/g)].map((m) => m[0]);
    assert.ok(imgs.length >= 2); assert.doesNotMatch(imgs[0], /loading="lazy"/); assert.match(imgs[1], /loading="lazy"/); assert.match(imgs[1], /width="\d+"/); assert.match(imgs[1], /height="\d+"/);
    const faq = ld['@graph'].find((n) => n['@type'] === 'FAQPage');
    assert.ok(faq.mainEntity.length >= 2 && faq.mainEntity.length <= 4);
    const faqHtml = html.match(/<dl class="faq">[\s\S]*?<\/dl>/)[0];
    const visible = faqHtml.replace(/<[^>]+>/g, '');
    for (const q of faq.mainEntity) { assert.ok(visible.includes(q.name), 'visible question: ' + q.name); assert.ok(visible.includes(q.acceptedAnswer.text), 'visible answer: ' + q.name); }
    if (faqHtml.includes('https://github.com/')) {
      assert.match(faqHtml, /<a href="https:\/\/github\.com\/[^"]+" target="_blank" rel="noopener">https:\/\/github\.com\/[^<]+<\/a>/);
      assert.doesNotMatch(faqHtml, /href="https:\/\/github\.com\/[^"]+\."/);
    }
  }
});

t('SEO: sitemap URLs have matching canonicals and parseable JSON-LD; welcome stays noindex', () => {
  const r = buildCopy(() => {});
  const sm = r.read('sitemap.xml');
  const locs = [...sm.matchAll(/<loc>(https:\/\/sportbuilds\.co[^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.length >= 6, 'sitemap has home, archive, about, privacy and issue pages');
  assert.ok(!locs.some((u) => /welcome|llms/.test(u)));
  for (const loc of locs) {
    const path = loc.replace('https://sportbuilds.co', '');
    const file = path === '/' ? 'index.html' : path.slice(1) + 'index.html';
    const html = r.read(file);
    assert.match(html, new RegExp(`<link rel="canonical" href="${loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}">`), loc + ' canonical');
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.ok(blocks.length >= 1, loc + ' has JSON-LD');
    for (const m of blocks) JSON.parse(m[1]);
  }
  const welcome = r.read('welcome/index.html');
  assert.match(welcome, /noindex, nofollow/); assert.doesNotMatch(welcome, /rel="canonical"/);
});

t('AEO: llms-full.txt is plain text, fact-only, and served as text/plain with llms.txt', () => {
  const r = buildCopy(() => {});
  const full = r.read('llms-full.txt');
  assert.match(full, /^# Sport Builds: full fact sheet\n/);
  assert.match(full, /Tim Norris is a developer from Northern Ireland/);
  assert.match(full, /elite sport industry/);
  assert.match(full, /https:\/\/nozza\.co\//);
  for (const b of builds) {
    assert.ok(full.includes(b.url), 'llms-full lists ' + b.url);
    assert.ok(full.includes(b.repo), 'llms-full lists ' + b.repo);
    assert.ok(full.includes(b.title), 'llms-full names ' + b.title);
    if (b.sport) assert.ok(full.includes(b.sport), 'llms-full sport ' + b.sport);
  }
  assert.match(full, /Free to use/);
  assert.match(full, /no account/);
  assert.match(r.read('_headers'), /\n\/llms-full\.txt\n {2}Cache-Control: public, max-age=0, must-revalidate\n {2}Content-Type: text\/plain; charset=utf-8\n/);
  assert.match(r.read('_headers'), /\n\/llms\.txt\n {2}Cache-Control: public, max-age=0, must-revalidate\n {2}Content-Type: text\/plain; charset=utf-8\n/);
  const person = JSON.parse(r.read('index.html').match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find((n) => n['@type'] === 'Person');
  assert.deepEqual(person.sameAs, ['https://nozza.co/']);
  assert.doesNotMatch(JSON.stringify(person), /github\.com\/norris1976"/);
});

t('SEO: archive, about, privacy and issue pages show breadcrumb nav matching BreadcrumbList', () => {
  const r = buildCopy(() => {});
  for (const p of ['archive/index.html', 'about/index.html', 'privacy/index.html', 'issues/1-saturday-5k-pace-planner/index.html', 'issues/2-court-night/index.html', 'issues/3-five-a-side-team-picker/index.html']) {
    const html = r.read(p);
    assert.match(html, /<nav class="crumbs" aria-label="Breadcrumb">/);
    assert.match(html, /<a href="\/">Home<\/a>/);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const crumbs = ld['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
    assert.ok(crumbs.itemListElement.length >= 2, p);
    assert.equal(crumbs.itemListElement[0].item, 'https://sportbuilds.co/');
  }
});
console.log(`\n${passed} passed`);
