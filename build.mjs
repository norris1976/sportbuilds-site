// Static site generator. Zero dependencies: `node build.mjs` writes ./dist
// Pages: /, /archive/, /issues/<n>-<slug>/, /welcome/, /about/, /privacy/, /404.html, sitemap.xml, robots.txt, llms.txt, llms-full.txt, _headers
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync, renameSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, sep } from 'node:path';
import * as C from './site.config.mjs';

const OUT = 'dist';
const builds = JSON.parse(readFileSync('data/builds.json', 'utf8')).sort((a, b) => b.issue - a.issue); // newest first
if (!builds.length) throw new Error('data/builds.json needs at least one entry');
const latest = builds[0];
const older = builds.slice(1);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtDate = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const host = (u) => new URL(u).host;
const toolAddress = (u) => { const url = new URL(u); return url.pathname === '/' ? url.host : url.host + url.pathname; };
const joinAnd = (items) => items.length <= 1 ? (items[0] ?? '') : items.length === 2 ? `${items[0]} and ${items[1]}` : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const toolPlace = (u) => { const x = new URL(u); return x.host + (x.pathname && x.pathname !== '/' ? x.pathname.replace(/\/$/, '') : ''); };
const kitConfigured = C.KIT_FORM_ID && C.KIT_FORM_ID !== 'REPLACE_ME' && /^\d+$/.test(C.KIT_FORM_ID);

// Logo: inline lockup in the header (currentColor), mark tile as the favicon. Both come from docs/logo-options/option-<LOGO_OPTION>*.svg.
const logoSvg = readFileSync(`docs/logo-options/option-${C.LOGO_OPTION}.svg`, 'utf8')
  .replace(/<title>.*?<\/title>/, '').replace(' role="img" aria-label="Sport Builds"', ' class="logo" aria-hidden="true" focusable="false"').trim();

const NAV = [['/', 'Home'], ['/archive/', 'Archive'], ['/about/', 'About']];
const FOOT = [['/', 'Home'], ['/archive/', 'Archive'], ['/about/', 'About'], ['/privacy/', 'Privacy']];

function layout({ path, title, description, body, noindex = false, hero, jsonLd = null, ogType = 'website', crumbs = null, published = null }) {
  const full = title === C.SITE_NAME ? title : `${title} · ${C.SITE_NAME}`;
  const canon = C.SITE_URL + path;
  const crumbHtml = crumbs?.length ? `<nav class="crumbs" aria-label="Breadcrumb"><div class="wrap"><ol>
${crumbs.map((c, i) => i === crumbs.length - 1
    ? `  <li aria-current="page">${esc(c.name)}</li>`
    : `  <li><a href="${esc(c.path)}">${esc(c.name)}</a></li>`).join('\n')}
</ol></div></nav>\n` : '';
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(full)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#f5f2ea" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c0c0b" media="(prefers-color-scheme: dark)">
${noindex ? '<meta name="robots" content="noindex, nofollow">' : `<link rel="canonical" href="${esc(canon)}">`}
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<meta property="og:type" content="${esc(ogType)}">
<meta property="og:site_name" content="${esc(C.SITE_NAME)}">
<meta property="og:title" content="${esc(full)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canon)}">
<meta property="og:image" content="${esc(C.SITE_URL)}/assets/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Sport Builds: a different sports app, built with AI every week">
<meta property="og:locale" content="en_GB">${published ? `\n<meta property="article:published_time" content="${esc(published)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(full)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(C.SITE_URL)}/assets/og.png">
<link rel="preload" href="/assets/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/barlow-condensed-800.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/style.css">${jsonLd ? `\n<script type="application/ld+json">${jsonLdText(jsonLd)}</script>` : ''}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="/" aria-label="${esc(C.SITE_NAME)}, home">${logoSvg}</a>
    <nav aria-label="Main"><ul>
${NAV.map(([h, l]) => `      <li><a href="${h}"${h === path ? ' aria-current="page"' : ''}>${l}</a></li>`).join('\n')}
    </ul></nav>
  </div>
</header>
<main id="main">
${crumbHtml}${hero}
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <p>&copy; ${new Date().getUTCFullYear()} Tim Norris. ${esc(C.SITE_NAME)}.</p>
    <nav aria-label="Footer"><ul>
${FOOT.map(([h, l]) => `      <li><a href="${h}">${l}</a></li>`).join('\n')}
    </ul></nav>
    <p class="built-by"><a href="https://nozza.co" rel="noopener">Built by Tim @ Nozza.co</a></p>
  </div>
</footer>
${body.includes('id="subscribe-form"') ? '<script src="/assets/subscribe.js" defer></script>' : ''}
</body>
</html>
`;
}

const hero = (kicker, h1, lede, extra = '', slim = false) => `<section class="hero${slim ? ' slim' : ''}"><div class="wrap">
  <p class="eyebrow">${esc(kicker)}</p>
  <h1>${esc(h1)}</h1>
  ${lede ? `<p class="lede">${lede}</p>` : ''}
  ${extra}
</div></section>`;

const tagList = (b) => { const t = (b.tags ?? []).filter((x) => x.toLowerCase() !== (b.sport ?? '').toLowerCase()); return t.length ? `<ul class="tags" aria-label="Tags">${t.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''; };

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const issuePath = (b) => `/issues/${b.issue}-${slugify(b.title)}/`;
for (const b of builds) b.pagePath = issuePath(b);

const pad2 = (n) => String(n).padStart(2, '0');
function buildCard(b, { featured = false, heading = 'h3', label = '' } = {}) {
  const im = b.images;
  return `<article class="card build${featured ? ' featured' : ''}">
  ${im?.phoneForm ? `<div class="thumb">${[im.phoneForm, im.phone].map((x) => `<img src="${esc(x.src)}" width="${x.width}" height="${x.height}" alt="${esc(x.alt)}"${featured ? '' : ' loading="lazy"'} decoding="async">`).join('')}</div>` : ''}
  <div class="build-body">
  <div class="meta">${label ? `<span class="label">${esc(label)}</span>` : ''}${b.sport ? `<span class="chip">${esc(b.sport)}</span>` : ''}<span class="badge">Issue ${b.issue}</span><time datetime="${esc(b.date)}">${fmtDate(b.date)}</time></div>
  <${heading}>${esc(b.title)}</${heading}>
  <p class="pitch">${esc(b.description)}</p>
  ${tagList(b)}
  <div class="links">
    <a class="btn primary" href="${esc(b.url)}" target="_blank" rel="noopener">Open the tool <span aria-hidden="true">&rarr;</span><span class="sr-only"> (${esc(toolPlace(b.url))}, opens in a new tab)</span></a>
    <a class="btn" href="${esc(b.repo)}" rel="noopener">Source code</a>
    <a class="btn" href="${esc(b.pagePath)}">Read the issue</a>
  </div>
  ${b.fallbackUrl ? `<p class="mirror">Also available at <a href="${esc(b.fallbackUrl)}" rel="noopener">${esc(host(b.fallbackUrl))}</a>.</p>` : ''}
  </div>
</article>`;
}

function signup(idSuffix = '') {
  const consent = C.KIT_CONSENT_TEXT.trim()
    ? `<p class="consent" id="consent">${esc(C.KIT_CONSENT_TEXT.trim()).replace('privacy page', '<a href="/privacy/">privacy page</a>')}</p>`
    : `<p class="placeholder" role="note">PLACEHOLDER: paste Kit's own consent text here (KIT_CONSENT_TEXT in site.config.mjs). Not written yet on purpose.</p>`;
  const action = kitConfigured ? ` action="https://app.kit.com/forms/${C.KIT_FORM_ID}/subscriptions"` : '';
  const uid = kitConfigured && C.KIT_UID && C.KIT_UID !== 'REPLACE_ME' ? ` data-uid="${esc(C.KIT_UID)}"` : '';
  return `<section class="band signup" id="subscribe" aria-labelledby="subscribe-h"><div class="wrap band-grid">
  <div class="band-intro"><p class="eyebrow">Free, weekly</p><h2 id="subscribe-h">Get the weekly build</h2>
  <p>One email a week: the new tool, how it was built, and what went wrong along the way.</p></div>
  <div class="band-form">
  <!-- Kit wiring lives in site.config.mjs (KIT_FORM_ID / KIT_UID / KIT_CONSENT_TEXT). Plain HTML POST works without JavaScript; subscribe.js upgrades it to an in-page request. -->
  <form id="subscribe-form" method="post"${action} data-configured="${kitConfigured}"${uid} data-fallback-url="${esc(C.KIT_HOSTED_URL)}" aria-describedby="consent">
    <div class="row">
      <label>First name
        <input type="text" name="fields[first_name]" autocomplete="given-name" autocapitalize="words" enterkeyhint="next" required>
      </label>
      <label>Email address
        <input type="email" name="email_address" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" enterkeyhint="send" required>
      </label>
    </div>
    ${consent}
    <button class="btn primary" type="submit" data-element="submit">Send me the weekly build</button>
    <p id="subscribe-msg" class="msg" role="status" aria-live="polite" hidden></p>
    ${kitConfigured ? '' : `<p class="placeholder" role="note">PLACEHOLDER: the Kit form is not connected yet, so this button sends nothing.</p>`}
  </form>
  </div>
</div></section>`;
}

// ── Structured data (JSON-LD) for search and answer engines ─────────────
// Only facts already published on the site are used. JSON is serialised with '<' escaped so nothing can close the script tag.
const jsonLdText = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');
const ORG_ID = `${C.SITE_URL}/#organization`;
const PERSON_ID = `${C.SITE_URL}/about/#tim-norris`;
const byIssue = builds.slice().sort((x, y) => x.issue - y.issue); // oldest first
const orgLd = {
  '@type': 'Organization', '@id': ORG_ID, name: C.SITE_NAME, url: `${C.SITE_URL}/`,
  description: 'A weekly newsletter by Tim Norris: a different sports app built with AI every week, with honest build notes.',
  founder: { '@id': PERSON_ID },
};
// sameAs lists only profiles already linked on the site (About and the footer link Nozza.co).
// GitHub repository URLs are linked, but the GitHub profile itself is not, so it is not added here.
const personLd = {
  '@type': 'Person', '@id': PERSON_ID, name: 'Tim Norris', url: `${C.SITE_URL}/about/`,
  description: 'A developer from Northern Ireland who spent years building software, some of it in the elite sport industry, and now builds with AI.',
  homeLocation: { '@type': 'Place', name: 'Northern Ireland' },
  sameAs: ['https://nozza.co/'],
};
const appId = (url) => `${String(url).replace(/\/+$/, '')}/#app`;
const appLd = (b) => ({
  '@type': 'WebApplication', '@id': appId(b.url), name: b.title, url: b.url, description: b.description,
  applicationCategory: 'SportsApplication', ...(b.sport ? { genre: b.sport } : {}),
  datePublished: b.date, isAccessibleForFree: true, codeRepository: b.repo,
  author: { '@id': PERSON_ID }, publisher: { '@id': ORG_ID },
});
// FAQ: one source for the visible questions and the FAQPage JSON-LD, so the two always match.
// a = plain-text answer (used in JSON-LD); html = same answer with links (used on the page).
const toolList = (link) => joinAnd(byIssue.map((b) => `${link ? `<a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.title)}</a>` : b.title} (issue ${b.issue}, ${link ? esc(b.sport ?? 'sport') : (b.sport ?? 'sport')}, at ${link ? esc(toolAddress(b.url)) : toolAddress(b.url)}; ${link ? `<a href="${esc(b.pagePath)}">issue page</a>` : 'issue page'})`));
const FAQ = [
  { q: 'What is Sport Builds?',
    a: 'Sport Builds is a free weekly newsletter by Tim Norris. Each week I build a different sports app or tool with AI, put it online, publish the source code and write up how it went, including the parts that went wrong.' },
  { q: 'Which sports tools has Sport Builds made so far?',
    a: `So far there ${builds.length === 1 ? 'is' : 'are'} ${builds.length} ${builds.length === 1 ? 'tool' : 'tools'}: ${toolList(false)}.`,
    html: `So far there ${builds.length === 1 ? 'is' : 'are'} ${builds.length} ${builds.length === 1 ? 'tool' : 'tools'}: ${toolList(true)}.` },
  { q: 'Who is behind Sport Builds?',
    a: 'Tim Norris, a developer from Northern Ireland. I spent years building software, some of it in the elite sport industry, and now build with AI. Sport Builds is where I put that to the test in public.' },
  { q: 'Is Sport Builds free?',
    a: 'Yes. The newsletter is free, and every tool is free to use and has open source code on GitHub.' },
  { q: 'How do I suggest a sports tool to build?',
    a: `Subscribe, then reply to any newsletter email with your idea${C.CONTACT_EMAIL ? `, or email ${C.CONTACT_EMAIL}` : ''}.` },
];
const faqLd = { '@type': 'FAQPage', '@id': `${C.SITE_URL}/#faq`, mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
const faqHtml = `<section class="section" aria-labelledby="faq"><div class="wrap">
<div class="section-head"><div><p class="eyebrow">Quick answers</p><h2 id="faq">Frequently asked questions</h2></div></div>
<dl class="faq">${FAQ.map((f) => `<dt>${esc(f.q)}</dt><dd>${f.html ?? esc(f.a)}</dd>`).join('')}</dl>
</div></section>`;

// Compact newsletter call to action for pages that do not carry the form itself.
const subscribeCta = (id) => `<section class="card cta-card" aria-labelledby="${id}">
  <div><p class="eyebrow">Free, weekly</p><h2 id="${id}">Get the weekly build</h2>
  <p>One email a week: the new tool, how it was built, and what went wrong along the way. Want to see something built? Reply to any issue with your idea.</p></div>
  <a class="btn primary" href="/#subscribe">Get the weekly build <span aria-hidden="true">&rarr;</span></a>
</section>`;

const crumbsFor = (...items) => [{ name: 'Home', path: '/' }, ...items];
const crumbLd = (crumbs) => ({
  '@type': 'BreadcrumbList',
  itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: C.SITE_URL + c.path })),
});

// Issue-page copy. Facts come from data/builds.json, the privacy page and the published tool descriptions.
// A new week still gets a page from builds.json alone if it has no extra notes here.
const ISSUE_NOTES = {
  1: {
    ask: 'What is the Saturday 5K Pace Planner?',
    meta: 'Saturday 5K Pace Planner: a free running tool for age grade, per-km 5K splits and a shareable result card. Sport Builds issue 1.',
    answer: 'The Saturday 5K Pace Planner is a free running tool that takes your 5K time, age and target and gives you an age-graded percentage, per-km splits for your course and a shareable result card. It works for any 5K, including weekly timed runs.',
    built: [
      'You enter a 5K time, your age, an age-grading category, a target and a course.',
      'It gives an age-graded percentage, per-km splits for your course and a shareable result card.',
      'It works for any 5K, including weekly timed runs.',
      'The tool is free to use, and the source code is on GitHub.',
    ],
    privacy: 'The Saturday 5K Pace Planner works entirely in your browser. What you type is not sent to me or to anyone else. It has no analytics, sets no cookies, saves nothing on your device between visits, and loads nothing from other websites. If you press “Copy as text” the result goes to your clipboard, and “Download PNG card” saves an image to your device. Both happen only when you press them.',
    access: 'Free to use. It works entirely in your browser.',
    faq: [
      { q: 'What is the Saturday 5K Pace Planner?', a: 'The Saturday 5K Pace Planner is a free running tool that takes your 5K time, age and target and gives you an age-graded percentage, per-km splits for your course and a shareable result card. It works for any 5K, including weekly timed runs.' },
      { q: 'Is the Saturday 5K Pace Planner free?', a: 'Yes. It is free to use, and the source code is open on GitHub.' },
      { q: 'Does the planner send my times anywhere?', a: 'No. It works entirely in your browser. What you type is not sent to me or to anyone else. It has no analytics, sets no cookies and saves nothing on your device between visits.' },
      { q: 'Where is the source code for the planner?', a: 'The source code is at https://github.com/norris1976/saturday-5k-pace-planner.' },
    ],
  },
  2: {
    ask: 'What is Court Night?',
    meta: 'Court Night: a free padel tool for americano or mexicano pairings, scores and live standings. Sport Builds issue 2.',
    answer: 'Court Night is a free tool for running a social padel night from your phone: americano or mexicano pairings court by court, real points scores and live standings. It needs no account, and the night is saved on your own device. It also works for tennis, badminton and pickleball.',
    built: [
      'You run a social padel night from your phone.',
      'It makes americano or mexicano pairings court by court, records real points scores and keeps live standings.',
      'It is free, needs no account, and saves the night on your own device.',
      'It also works for tennis, badminton and pickleball.',
    ],
    privacy: 'Court Night works entirely in your browser: what you type is not sent to me or to anyone else, and it has no account, no analytics and no cookies. It saves the current night (the player names, pairings and scores) in your browser’s local storage on your device, so a refresh does not lose it. I never receive it. You can remove it with “Clear saved night” in the tool, or by clearing this site’s data in your browser. “Copy snapshot link” puts the standings, including the names, inside the link itself; anyone you send the link to can read them.',
    access: 'Free to use, with no account. The current night is saved on your own device.',
    faq: [
      { q: 'What is Court Night?', a: 'Court Night is a free tool for running a social padel night from your phone: americano or mexicano pairings court by court, real points scores and live standings. It needs no account, and the night is saved on your own device. It also works for tennis, badminton and pickleball.' },
      { q: 'Which sports does Court Night work for?', a: 'It is built for padel, and it also works for tennis, badminton and pickleball.' },
      { q: 'Do I need an account to use Court Night?', a: 'No. Court Night is free, needs no account, and saves the current night on your own device.' },
      { q: 'Where is a Court Night saved?', a: 'The current night (the player names, pairings and scores) is saved in your browser’s local storage on your device. I never receive it. You can remove it with “Clear saved night” in the tool, or by clearing this site’s data in your browser.' },
    ],
  },
  3: {
    ask: 'What is the Five-a-side Team Picker?',
    meta: 'Five-a-side Team Picker: a free football tool for balanced small-sided teams, optional ratings and WhatsApp copy. Sport Builds issue 3.',
    answer: 'The Five-a-side Team Picker is a free football tool that takes the players who turned up and gives you balanced teams for five-a-side or other small-sided football. Ratings from 1 to 5 are optional, keepers are spread across teams where it can, and you can copy the sides into WhatsApp. It is free and needs no login.',
    built: [
      'You paste or type the players who turned up, one name per line.',
      'You can give each person a rating from 1 to 5, and mark the goalkeepers. Leave a rating at 3 if you do not want to rank anyone.',
      'You choose 2 to 4 teams and a team size. The picker balances the total ratings and spreads keepers one per team where it can.',
      'Copy for WhatsApp puts a plain-text list on the clipboard, with bib colours such as Bibs and Non-bibs.',
    ],
    privacy: 'The Five-a-side Team Picker works in your browser. The last player list, ratings, keeper marks, team count, team size and the shuffle seed are saved in that browser’s local storage on that device only. Nothing is sent to me or to anyone else. You can remove it with Clear saved data. There is no account and no analytics.',
    access: 'Free to use, with no login. It works in the browser once the page has loaded.',
    faq: [
      { q: 'What is the Five-a-side Team Picker?', a: 'The Five-a-side Team Picker is a free football tool that takes the players who turned up and gives you balanced teams for five-a-side or other small-sided football. Ratings from 1 to 5 are optional, keepers are spread across teams where it can, and you can copy the sides into WhatsApp. It is free and needs no login.' },
      { q: 'Is the Five-a-side Team Picker free?', a: 'Yes. It is free to use, needs no login, and the source code is open on GitHub.' },
      { q: 'Does the team picker send my player list anywhere?', a: 'No. The last player list, ratings, keeper marks and team settings are saved in that browser’s local storage on that device only. Nothing is sent to me or to anyone else. You can remove it with Clear saved data.' },
      { q: 'Where is the source code for the team picker?', a: 'The source code is at https://github.com/norris1976/sportbuilds-site/tree/main/apps/five-a-side.' },
    ],
  },
};

const issueNotes = (b) => ISSUE_NOTES[b.issue] ?? {
  ask: `What is ${b.title}?`,
  meta: `${b.title}: a free sports tool from Sport Builds, issue ${b.issue}. Live demo and open source code.`,
  answer: `${b.title} is a free sports tool from Sport Builds. ${b.description}`,
  built: [b.description, 'The tool is free to use, and the source code is on GitHub.'],
  privacy: 'Each weekly tool is a separate website with its own address. The privacy page says what this site and the tools so far do with data.',
  access: 'Free to use. The source code is on GitHub.',
  faq: [
    { q: `What is ${b.title}?`, a: `${b.title} is a free sports tool from Sport Builds. ${b.description}` },
    { q: `Is ${b.title} free?`, a: 'Yes. It is free to use, and the source code is open on GitHub.' },
    { q: `Where can I use ${b.title}?`, a: `${b.title} is at ${b.url}. The source code is at ${b.repo}.` },
  ],
};

const faqAnswerHtml = (f) => f.html ?? esc(f.a).replace(/https:\/\/github\.com\/[^\s<]+/g, (raw) => {
  const trail = raw.match(/[.,;:!?]+$/)?.[0] ?? '';
  const u = trail ? raw.slice(0, -trail.length) : raw;
  return `<a href="${u}" target="_blank" rel="noopener">${u}</a>${trail}`;
});
const faqBlock = (faq, headingId) => `<section class="section" aria-labelledby="${headingId}"><div class="wrap">
<div class="section-head"><div><p class="eyebrow">Quick answers</p><h2 id="${headingId}">Frequently asked questions</h2></div></div>
<dl class="faq">${faq.map((f) => `<dt>${esc(f.q)}</dt><dd>${faqAnswerHtml(f)}</dd>`).join('')}</dl>
</div></section>`;

const pages = {};
const sitemap = [];

// ── Home ────────────────────────────────────────────────────────────────
const im = latest.images;
pages['/'] = layout({
  path: '/', title: C.SITE_NAME,
  description: 'A different sports app, built with AI every week, with honest build notes. Free weekly newsletter by Tim Norris.',
  hero: `<section class="hero"><div class="wrap hero-grid">
  <div class="hero-copy">
    <p class="eyebrow">Weekly newsletter</p>
    <h1>A different sports app, <span class="hl">built with AI</span> every week.</h1>
    <p class="lede">I build one small, useful sports tool each week with AI, then tell you honestly how it went: the prompts, what broke and what I fixed.</p>
    <div class="cta"><a class="btn primary" href="#subscribe">Get the weekly build</a><a class="btn ghost" href="/archive/">Browse all builds</a></div>
  </div>
${im ? `  <figure class="preview">
    <div class="shot-desktop"><div class="chrome" aria-hidden="true"><i></i><i></i><i></i><span>${esc(toolPlace(latest.url))}</span></div><img src="${esc(im.desktop.src)}" width="${im.desktop.width}" height="${im.desktop.height}" alt="${esc(im.desktop.alt)}" fetchpriority="high" decoding="async"></div>
    <img class="shot-phone" src="${esc(im.phone.src)}" width="${im.phone.width}" height="${im.phone.height}" alt="${esc(im.phone.alt)}" decoding="async">
    <figcaption>Latest build, issue ${latest.issue}: ${esc(latest.title)}. <a href="${esc(latest.pagePath)}">Read the issue</a> · <a href="${esc(latest.url)}" target="_blank" rel="noopener">Open the tool <span aria-hidden="true">&rarr;</span><span class="sr-only"> (opens in a new tab)</span></a></figcaption>
  </figure>` : ''}
</div></section>`,
  body: `<section class="section" aria-labelledby="this-week"><div class="wrap">
<div class="section-head"><div><p class="eyebrow">Latest build</p><h2 id="this-week">This week\u2019s build</h2></div></div>
${buildCard(latest, { featured: true, heading: 'h3' })}
</div></section>
<section class="section" aria-labelledby="how"><div class="wrap">
<div class="section-head"><div><p class="eyebrow">The method</p><h2 id="how">How Sport Builds works</h2></div></div>
<ol class="steps">
  <li><strong>One idea a week</strong><span>A small sports tool that does one job well, built from a clear brief.</span></li>
  <li><strong>Built with AI</strong><span>Built in public: real prompts, real tests, a live demo and open source code.</span></li>
  <li><strong>Honest notes</strong><span>Every issue says what broke and how it was fixed, not just the shiny result.</span></li>
</ol>${older.length ? '' : `<p class="more muted">More builds are on the way, one a week. <a href="/archive/">See the archive</a>.</p>`}</div></section>
${older.length ? `<section class="section" aria-labelledby="recent"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Archive</p><h2 id="recent">Recent builds</h2></div></div><ul class="archive">${older.slice(0, 3).map((b) => `<li>${buildCard(b)}</li>`).join('')}</ul><p class="more"><a href="/archive/">See the full archive &rarr;</a></p></div></section>` : ''}
${faqHtml}
${signup()}`,
  jsonLd: { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebSite', '@id': `${C.SITE_URL}/#website`, url: `${C.SITE_URL}/`, name: C.SITE_NAME, description: C.TAGLINE, inLanguage: 'en-GB',
      publisher: { '@id': ORG_ID } },
    orgLd,
    { ...personLd },
    { '@type': 'ItemList', '@id': `${C.SITE_URL}/#builds`, name: 'Sport Builds tools', numberOfItems: builds.length, itemListOrder: 'https://schema.org/ItemListOrderAscending',
      itemListElement: byIssue.map((b, i) => ({ '@type': 'ListItem', position: i + 1, item: appLd(b) })) },
    faqLd,
  ] },
});
sitemap.push('/');

// ── Archive ─────────────────────────────────────────────────────────────
const archiveCrumbs = crumbsFor({ name: 'Archive', path: '/archive/' });
pages['/archive/'] = layout({
  path: '/archive/', title: 'Archive',
  description: 'Every Sport Builds tool so far, newest first, each with a live demo and open source code.',
  crumbs: archiveCrumbs,
  hero: hero('Archive', 'Every build so far', `${builds.length} ${builds.length === 1 ? 'tool' : 'tools'}, newest first. Each lives on its own address and has open source code.`, '', true),
  body: `<div class="wrap stack"><ul class="archive${builds.length === 1 ? ' single' : ''}">${builds.map((b, i) => `<li>${buildCard(b, { featured: builds.length === 1 && i === 0, heading: 'h2' })}</li>`).join('')}</ul>
${subscribeCta('archive-subscribe')}</div>`,
  jsonLd: { '@context': 'https://schema.org', '@graph': [crumbLd(archiveCrumbs)] },
});
sitemap.push('/archive/');

// ── Welcome (noindex) ───────────────────────────────────────────────────
// Shown after a reader confirms their subscription. Lists every live tool (oldest first) and sets expectations for the weekly builds.
pages['/welcome/'] = layout({
  path: '/welcome/', title: 'Welcome', noindex: true,
  description: 'You\u2019re confirmed. Welcome to Sport Builds.',
  hero: hero('Welcome', 'You\u2019re confirmed.', 'Welcome to Sport Builds. You\u2019re on the list for the weekly build.', '', true),
  body: `<div class="wrap stack"><section class="card prose" aria-labelledby="w-h">
  <p class="center"><span class="big-check" aria-hidden="true">&#10003;</span></p>
  <h2 id="w-h">Start with the tools so far</h2>
  <p>${builds.length === 1 ? 'One tool is' : `${builds.length} tools are`} live so far. Each one is free to use, runs in your browser and has open source code.</p>
  <ul class="welcome-tools">${byIssue.map((b) => `<li><h3><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.title)}</a> <span class="badge">Issue ${b.issue}</span></h3>
    <p>${esc(b.description)}</p>
    <p class="links"><a class="btn primary" href="${esc(b.url)}" target="_blank" rel="noopener">Open ${esc(b.title)} <span aria-hidden="true">&rarr;</span><span class="sr-only"> (${esc(toolPlace(b.url))}, opens in a new tab)</span></a><a class="btn" href="${esc(b.repo)}" rel="noopener">Source code</a></p>
    ${b.fallbackUrl ? `<p class="mirror">Also at <a href="${esc(b.fallbackUrl)}" rel="noopener">${esc(host(b.fallbackUrl))}</a>.</p>` : ''}</li>`).join('\n  ')}</ul>
</section>
<section class="card prose" aria-labelledby="w-next"><h2 id="w-next">What to expect</h2>
  <ul>
    <li>Each week I build a different small sports tool with AI and put it online at its own address.</li>
    <li>Each issue brings you the new tool, the prompts I used, what broke and how I fixed it.</li>
    <li>Every build so far, newest first, is in <a href="/archive/">the archive</a>.</li>
  </ul>
</section>
<section class="card prose center" aria-labelledby="w2"><h2 id="w2">What should I build next?</h2>
  <p>Reply to the newsletter email and tell me what I should build next: the sports tool you wish existed.</p>
  <p class="muted small">Can&rsquo;t find the email? Check your spam or promotions folder.</p>
</section>
<p class="center"><a href="/archive/">Browse the archive</a> &middot; <a href="/about/">About Sport Builds</a></p></div>`,
});

// ── About ───────────────────────────────────────────────────────────────
const contact = C.CONTACT_EMAIL ? `<a href="mailto:${esc(C.CONTACT_EMAIL)}">${esc(C.CONTACT_EMAIL)}</a>` : `<span class="placeholder">PLACEHOLDER: contact address to be confirmed</span>`;
const aboutCrumbs = crumbsFor({ name: 'About', path: '/about/' });
pages['/about/'] = layout({
  path: '/about/', title: 'About',
  description: 'Sport Builds is a weekly newsletter by Tim Norris, a developer who builds with AI.',
  crumbs: aboutCrumbs,
  hero: hero('About', 'About Sport Builds', '', '', true),
  body: `<div class="wrap stack"><section class="card prose" aria-labelledby="a1">
  <h2 id="a1">What this is</h2>
  <p>Sport Builds is a weekly newsletter. Each week I build a different sports app or tool with AI, put it online, publish the source code and write up how it went, including the parts that went wrong.</p>
  <h2>Who&rsquo;s behind it</h2>
  <p>I&rsquo;m Tim, a developer from Northern Ireland. I spent years building software, some of it in the elite sport industry, and now build with AI. Sport Builds is where I put that to the test in public: one small sports tool a week, the prompts I used, the code, and an honest account of what broke. My own projects live at <a href="https://nozza.co/" rel="noopener">Nozza.co</a>.</p>
  <p>I build these tools using public data and my own work only.</p>
  <h2>How the builds work</h2>
  <ul>
    <li>Each tool lives on its own address, so one week&rsquo;s build never gets in the way of another&rsquo;s.</li>
    <li>The code for every tool is open source, so you can see exactly how it works.</li>
    <li>Where a tool uses a published formula or table, the tool says where it comes from.</li>
  </ul>
  <h2>Get in touch</h2>
  <p>Idea for a build, or spotted a bug? Reply to any newsletter email${C.CONTACT_EMAIL ? `, or email ${contact}.` : '.'}</p>${C.CONTACT_EMAIL ? '' : `\n  <p>Other contact:</p>\n  <p>${contact}</p>`}
</section>
${subscribeCta('about-subscribe')}</div>`,
  jsonLd: { '@context': 'https://schema.org', '@graph': [
    { '@type': 'ProfilePage', '@id': `${C.SITE_URL}/about/#profile`, url: `${C.SITE_URL}/about/`, name: 'About Sport Builds', inLanguage: 'en-GB',
      isPartOf: { '@id': `${C.SITE_URL}/#website` }, mainEntity: { '@id': PERSON_ID }, about: { '@id': ORG_ID } },
    personLd,
    orgLd,
    crumbLd(aboutCrumbs),
  ] },
});
sitemap.push('/about/');

// ── Privacy ─────────────────────────────────────────────────────────────
// Real privacy page (first person, plain English). Facts checked on 26 Oct 2026: the built HTML has one same-origin script and no cookies;
// CSP script-src 'self'; the planner's code has no fetch/XHR/beacon/storage/cookies (connect-src 'none'); Kit's and Cloudflare's policy pages return 200.
const PRIVACY_UPDATED = '28 December 2026';
const privacyCrumbs = crumbsFor({ name: 'Privacy', path: '/privacy/' });
pages['/privacy/'] = layout({
  path: '/privacy/', title: 'Privacy',
  description: 'How Sport Builds handles your data: what the website, the newsletter signup and the tools collect, who processes it, and how to contact me.',
  crumbs: privacyCrumbs,
  hero: hero('Privacy', 'Privacy', '', '', true),
  body: `<div class="wrap stack"><section class="card prose" aria-labelledby="p0">
  <p id="p0">Sport Builds is a free weekly newsletter that I, Tim Norris, run as an individual. I decide how your data is used, so I am the &ldquo;controller&rdquo; under UK data protection law. This page says what happens to your data, in plain English.</p>
  <p class="muted small">Last updated: ${PRIVACY_UPDATED}</p>
  <h2>The short version</h2>
  <ul>
    <li>I collect your first name and email address only if you subscribe.</li>
    <li>This website sets no cookies and runs no analytics or tracking scripts of its own.</li>
    <li>I don&rsquo;t sell your data and I don&rsquo;t give it to sponsors.</li>
    <li>You can unsubscribe at any time, and ask me to delete your details.</li>
  </ul>
  <h2>This website</h2>
  <ul>
    <li>It sets no cookies and runs no analytics or tracking scripts of its own. Its scripts, fonts and images all come from sportbuilds.co itself.</li>
    <li>It is hosted on Cloudflare Pages. Cloudflare handles each request and keeps standard technical logs, and may collect aggregate traffic and security data (such as your IP address, browser type and the page requested). That is covered by <a href="https://www.cloudflare.com/privacypolicy/" rel="noopener">Cloudflare&rsquo;s privacy policy</a>. I may use Cloudflare&rsquo;s aggregate figures to see how many people visit.</li>
  </ul>
  <h2>Subscribing to the newsletter</h2>
  <ul>
    <li>I ask for your first name and email address. When you press subscribe, your browser sends them straight to Kit, the email service I use to run the newsletter. This website does not store them.</li>
    <li>Kit handles your details on my behalf, under <a href="https://kit.com/privacy" rel="noopener">Kit&rsquo;s privacy policy</a> and its terms. Kit may record whether you open my emails and click links in them.</li>
    <li>Signing up is double opt-in: Kit sends you one email asking you to confirm, and you only join the list once you do. Subscribing and confirming is how you give your consent. After that you get the weekly newsletter.</li>
    <li>Every email has an unsubscribe link. Withdrawing consent is as easy as that.</li>
    <li>Kit is based in the United States, so your details are processed there. Kit says it relies on the EU-U.S. Data Privacy Framework and its UK Extension and, where needed, standard contractual clauses with the UK addendum.</li>
    <li>I keep your subscriber details until you unsubscribe. If you want them deleted, email me and I will delete them.</li>
  </ul>
  <h2>The tools</h2>
  <p>Each weekly tool runs entirely in your browser, at its own page on sportbuilds.co, and each one should say what it does with your input.</p>
  <ul>
    <li><strong>Saturday 5K Pace Planner</strong> (<a href="/5k/">sportbuilds.co/5k/</a>) works entirely in your browser. What you type is not sent to me or to anyone else. It has no analytics, sets no cookies, saves nothing on your device between visits, and loads nothing from other websites. It used to live at 5k.sportbuilds.co; nothing was saved there between visits.</li>
    <li><strong>Court Night</strong> (<a href="/court-night/">sportbuilds.co/court-night/</a>) also works entirely in your browser: what you type is not sent to me or to anyone else, and it has no account, no analytics and no cookies. Unlike the planner, it does save the current night (the player names, pairings and scores) in your browser&rsquo;s local storage on your device, so a refresh does not lose it. I never receive it. You can remove it with &ldquo;Clear saved night&rdquo; in the tool, or by clearing this site&rsquo;s data in your browser. A night saved on the old address, court.sportbuilds.co, does not carry over to sportbuilds.co, because browsers keep local storage separately for each site.</li>
    <li>The <strong>five-a-side</strong> tool saves the player list, ratings, goalkeeper marks, team count, team size and the shuffle seed. All of it stays in this browser&rsquo;s localStorage only, and &ldquo;Clear saved data&rdquo; removes it.</li>
    <li>If you press &ldquo;Copy as text&rdquo; the result goes to your clipboard, and &ldquo;Download PNG card&rdquo; saves an image to your device. Both happen only when you press them. In Court Night, &ldquo;Copy snapshot link&rdquo; puts the standings, including the names, inside the link itself; anyone you send the link to can read them.</li>
  </ul>
  <h2>Emailing me</h2>
  <p>Messages to hello@sportbuilds.co are forwarded by Cloudflare Email Routing to my personal mailbox. I use them only to reply to you.</p>
  <h2>Sponsors</h2>
  <p>I don&rsquo;t sell your data, and I don&rsquo;t share it with sponsors.</p>
  <h2>Your rights</h2>
  <p>Under UK data protection law you can ask me for a copy of your data, ask me to correct it or delete it, object to how I use it, ask me to restrict it, and withdraw your consent at any time. To do any of these, email me at ${contact}.</p>
  <p>If you are unhappy with how I have handled your data, I would like the chance to put it right first. You can also complain to the Information Commissioner&rsquo;s Office (ICO) at <a href="https://ico.org.uk/make-a-complaint/" rel="noopener">ico.org.uk/make-a-complaint</a>.</p>
  <h2>Changes</h2>
  <p>If I change this page, I will update the date at the top.</p>
  <h2>Contact</h2>
  <p>Tim Norris, ${contact}</p>
</section></div>`,
  jsonLd: { '@context': 'https://schema.org', '@graph': [crumbLd(privacyCrumbs)] },
});
sitemap.push('/privacy/');
sitemap.push('/5k/');
sitemap.push('/court-night/');

// ── Issue pages (indexable write-ups, one per builds.json entry) ─────────
for (const b of byIssue) {
  const notes = issueNotes(b);
  const path = b.pagePath;
  const crumbs = crumbsFor({ name: 'Archive', path: '/archive/' }, { name: b.title, path });
  const shots = b.images ? `<figure class="issue-shots">
    ${[b.images.desktop, b.images.phone].filter(Boolean).map((im, i) => `<img src="${esc(im.src)}" width="${im.width}" height="${im.height}" alt="${esc(im.alt)}"${i === 0 ? '' : ' loading="lazy"'} decoding="async">`).join('\n    ')}
    <figcaption>Screenshots of ${esc(b.title)}, issue ${b.issue}.</figcaption>
  </figure>` : '';
  const faq = notes.faq;
  pages[path] = layout({
    path, title: b.title, description: notes.meta, ogType: 'article', published: b.date, crumbs,
    hero: hero(`Issue ${b.issue} · ${fmtDate(b.date)}${b.sport ? ` · ${b.sport}` : ''}`, b.title, `${esc(notes.ask)} ${esc(notes.answer)}`, '', true),
    body: `<div class="wrap stack">
${shots}
<section class="card prose" aria-labelledby="built-${b.issue}">
  <h2 id="built-${b.issue}">What I built</h2>
  <ul>${notes.built.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
  <p>${esc(notes.access)}</p>
  <p class="links"><a class="btn primary" href="${esc(b.url)}" target="_blank" rel="noopener">Open the tool <span aria-hidden="true">&rarr;</span><span class="sr-only"> (${esc(toolPlace(b.url))}, opens in a new tab)</span></a><a class="btn" href="${esc(b.repo)}" target="_blank" rel="noopener">Source code on GitHub <span class="sr-only">(opens in a new tab)</span></a></p>
</section>
<section class="card prose" aria-labelledby="privacy-${b.issue}">
  <h2 id="privacy-${b.issue}">Privacy notes</h2>
  <p>${esc(notes.privacy)}</p>
  <p>More detail is on the <a href="/privacy/">privacy page</a>.</p>
</section>
</div>
${faqBlock(faq, `faq-${b.issue}`)}
<div class="wrap stack">${subscribeCta(`issue-${b.issue}-subscribe`)}</div>`,
    jsonLd: { '@context': 'https://schema.org', '@graph': [
      { '@type': 'BlogPosting', '@id': `${C.SITE_URL}${path}#article`, headline: b.title, description: notes.meta,
        datePublished: b.date, dateModified: '2026-12-28', inLanguage: 'en-GB', url: `${C.SITE_URL}${path}`,
        image: `${C.SITE_URL}/assets/og.png`,
        author: { '@type': 'Person', '@id': PERSON_ID, name: 'Tim Norris' },
        publisher: { '@type': 'Organization', '@id': ORG_ID, name: C.SITE_NAME },
        mainEntityOfPage: `${C.SITE_URL}${path}` },
      { '@type': 'WebApplication', '@id': appId(b.url), name: b.title, url: b.url, description: b.description,
        applicationCategory: 'SportsApplication', ...(b.sport ? { genre: b.sport } : {}),
        datePublished: b.date, isAccessibleForFree: true, codeRepository: b.repo,
        offers: { '@type': 'Offer', price: 0 },
        author: { '@id': PERSON_ID }, publisher: { '@id': ORG_ID } },
      { '@type': 'FAQPage', '@id': `${C.SITE_URL}${path}#faq`, mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
      crumbLd(crumbs),
      personLd,
      orgLd,
    ] },
  });
  sitemap.push(path);
}
sitemap.push('/five-a-side/');

// ── 404 ─────────────────────────────────────────────────────────────────
const p404 = layout({
  path: '/404.html', title: 'Page not found', noindex: true, description: 'That page could not be found.',
  hero: hero('Off the course', 'Page not found', 'That page doesn\u2019t exist or has moved.', `<div class="cta"><a class="btn primary" href="/">Back to home</a><a class="btn ghost" href="/archive/">Browse the archive</a></div>`, true),
  body: `<div class="wrap stack flush"></div>`,
});

// ── Write ───────────────────────────────────────────────────────────────
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync('public', OUT, { recursive: true });
// Issue 3 tool: served at /five-a-side/.
cpSync('apps/five-a-side', join(OUT, 'five-a-side'), { recursive: true });
cpSync('apps/5k', join(OUT, '5k'), { recursive: true });
rmSync(join(OUT, '5k/data'), { recursive: true, force: true }); // age-grade source tables stay in the repo for tests, not in the published app
cpSync('apps/court-night', join(OUT, 'court-night'), { recursive: true });
{
  const fasPath = join(OUT, 'five-a-side/index.html');
  const fasHtml = readFileSync(fasPath, 'utf8');
  if (!fasHtml.includes('<!--LOGO-->')) throw new Error('five-a-side page is missing the logo placeholder');
  writeFileSync(fasPath, fasHtml.replace('<!--LOGO-->', logoSvg));
}
renameSync(join(OUT, 'apple-touch-icon.png'), join(OUT, 'assets/apple-touch-icon.png'));
writeFileSync(join(OUT, 'assets/favicon.svg'), readFileSync(`docs/logo-options/option-${C.LOGO_OPTION}-mark.svg`, 'utf8'));
for (const [path, html] of Object.entries(pages)) {
  const dir = join(OUT, path); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
}
writeFileSync(join(OUT, '404.html'), p404);
// lastmod per page: the date that page's content last changed (update the entry when you change a page).
const PAGE_UPDATED = { '/': '2026-12-28', '/archive/': '2026-12-28', '/about/': '2026-12-28', '/privacy/': '2026-12-28', '/five-a-side/': '2026-12-28', '/5k/': '2026-12-28', '/court-night/': '2026-12-28' };
// Pages that list the builds also move forward when a newer issue is added.
const LISTS_BUILDS = new Set(['/', '/archive/']);
const lastmodFor = (p) => {
  const issue = builds.find((b) => b.pagePath === p);
  return [PAGE_UPDATED[p] ?? (issue ? '2026-12-28' : '2026-10-26'), ...(LISTS_BUILDS.has(p) || issue ? [issue?.date ?? latest.date] : [])].sort().at(-1);
};
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((p) => `  <url><loc>${C.SITE_URL}${p}</loc><lastmod>${lastmodFor(p)}</lastmod></url>`).join('\n')}\n</urlset>\n`);
// llms.txt: a short plain-text summary for AI assistants and answer engines (https://llmstxt.org), generated from data/builds.json.
writeFileSync(join(OUT, 'llms.txt'), `# Sport Builds

> ${C.TAGLINE} Sport Builds is a free weekly newsletter by Tim Norris, a developer from Northern Ireland. Each week he builds a different small sports app or tool with AI, puts it online at its own address, publishes the source code, and writes up honestly how it went: the prompts, what broke and what was fixed.

Sport Builds is written for people who play or follow sport and for people curious about building software with AI. Every tool is free to use and open source.

## Sports tools so far

${byIssue.map((b) => `- [Issue ${b.issue}: ${b.title}](${C.SITE_URL}${b.pagePath})${b.sport ? ` (${b.sport})` : ''}: ${b.description} Live tool: [${b.url}](${b.url}) Source code: ${b.repo}`).join('\n')}

## Key pages

- [Home](${C.SITE_URL}/): the latest build, how Sport Builds works, frequently asked questions and the newsletter signup.
- [Archive](${C.SITE_URL}/archive/): every build so far, newest first, each with a live demo, source code and a link to the issue page.
- [About](${C.SITE_URL}/about/): what Sport Builds is, who is behind it (Tim Norris) and how the builds work.
- [Privacy](${C.SITE_URL}/privacy/): what the website, the newsletter signup and the tools do with data.
- [Newsletter signup](${C.SITE_URL}/#subscribe): free weekly email with the new tool and honest build notes.
- [Full fact sheet](${C.SITE_URL}/llms-full.txt): a longer plain-text summary of Sport Builds, Tim Norris and every issue.

## Contact

${C.CONTACT_EMAIL ? `- Email: ${C.CONTACT_EMAIL}\n` : ''}- Tim Norris's other projects: https://nozza.co/
`);
writeFileSync(join(OUT, 'llms-full.txt'), `# Sport Builds: full fact sheet

Sport Builds is a free weekly newsletter by Tim Norris. Each week he builds a different small sports app or tool with AI, puts it online at its own address, publishes the source code, and writes up how it went, including the parts that went wrong. The newsletter site is ${C.SITE_URL}/.

## Who writes it

Tim Norris is a developer from Northern Ireland. He spent years building software, some of it in the elite sport industry, and now builds with AI. Sport Builds is where he puts that to the test in public: one small sports tool a week, the prompts used, the code, and an honest account of what broke. His other projects are at https://nozza.co/. He builds these tools using public data and his own work only.

## How a build works

- Each tool lives on its own address, so one week's build never gets in the way of another's.
- The code for every tool is open source.
- Where a tool uses a published formula or table, the tool says where it comes from.
- The newsletter is free. Every tool so far is free to use.

## Issues and companion apps

${byIssue.map((b) => {
  const n = issueNotes(b);
  return `### Issue ${b.issue}: ${b.title}
- Issue page: ${C.SITE_URL}${b.pagePath}
- Published: ${b.date}
- Sport: ${b.sport ?? 'not stated'}
- Live tool: ${b.url}
- Source code: ${b.repo}
- What it does: ${b.description}
- Access: ${n.access}
- Privacy: ${n.privacy}`;
}).join('\n\n')}

## Key pages

- Home: ${C.SITE_URL}/
- Archive: ${C.SITE_URL}/archive/
- About: ${C.SITE_URL}/about/
- Privacy: ${C.SITE_URL}/privacy/
- Newsletter signup: ${C.SITE_URL}/#subscribe
- Short summary: ${C.SITE_URL}/llms.txt

## Contact

${C.CONTACT_EMAIL ? `- Email: ${C.CONTACT_EMAIL}\n` : ''}- Tim Norris's other projects: https://nozza.co/
`);
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${C.SITE_URL}/sitemap.xml\n`);
// ── Fingerprint every file under /assets (fonts, images, logo/favicon, CSS, JS) ─────────────────────
// Each file is renamed name.<10-hex content hash>.ext and every reference in the HTML and CSS is rewritten, so a redeploy
// always gets new URLs and browsers never keep stale styling. Order matters: fonts first (CSS refers to them), then CSS
// (its hash covers the rewritten font URLs), then everything else. Hashed files are served immutable (see _headers).
{
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const map = new Map(); // '/assets/old.ext' -> '/assets/old.<hash>.ext'
  const web = (p) => '/' + p.slice(OUT.length + 1).split('\\').join('/');
  const textFiles = () => [...walk(OUT).filter((f) => f.endsWith('.html')), ...walk(join(OUT, 'assets')).filter((f) => f.endsWith('.css'))];
  const rewrite = (files) => { for (const f of files) { let t = readFileSync(f, 'utf8'); const o = t; for (const [from, to] of [...map].sort((a, b) => b[0].length - a[0].length)) t = t.split(from).join(to); if (t !== o) writeFileSync(f, t); } };
  const hashOne = (f) => { const h = createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 10); const np = f.replace(/\.([^./\\]+)$/, `.${h}.$1`); renameSync(f, np); map.set(web(f), web(np)); };
  const STABLE_DIRS = ['issue-1', 'issue-2'];
  const isStable = (f) => STABLE_DIRS.some((d) => f.startsWith(join(OUT, 'assets', d) + sep)); // email images: stable file names on purpose (referenced from sent emails), NOT fingerprinted, served with a short cache (see _headers)
  const assets = walk(join(OUT, 'assets')).filter((f) => !isStable(f));
  for (const f of assets.filter((f) => /\.(woff2|webp|png|svg|txt)$/.test(f))) hashOne(f);
  rewrite(walk(join(OUT, 'assets')).filter((f) => f.endsWith('.css')));
  hashOne(join(OUT, 'assets/style.css')); hashOne(join(OUT, 'assets/subscribe.js'));
  rewrite(textFiles());
  const unhashed = walk(join(OUT, 'assets')).filter((f) => !isStable(f)).filter((f) => !/\.[0-9a-f]{10}\.[a-z0-9]+$/.test(f));
  if (unhashed.length) throw new Error('unfingerprinted assets: ' + unhashed.join(', '));
}
// Five-a-side assets keep stable names under /five-a-side/. HTML still revalidates.
{
  const fas = join(OUT, 'five-a-side/index.html');
  if (!existsSync(fas)) throw new Error('five-a-side page missing from output');
}
{
  if (!existsSync(join(OUT, '5k/index.html'))) throw new Error('5k page missing from output');
  if (!existsSync(join(OUT, 'court-night/index.html'))) throw new Error('court-night page missing from output');
}
// Cloudflare Pages reads _headers. `Cache-Control: no-transform` on /* stops Cloudflare injecting its Web Analytics beacon (the privacy page promises no analytics); Pages merges it with the per-path Cache-Control values. connect-src allows ONLY Kit's form endpoint (used when the visitor presses
// the subscribe button); nothing else can be fetched. form-action allows only Kit for the no-JavaScript POST.
const csp = `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src https://app.kit.com; form-action 'self' https://app.kit.com; base-uri 'none'; frame-ancestors 'none'; object-src 'none'`;
// Cloudflare Pages JOINS Cache-Control values from every matching rule (it cannot override), so the immutable rule must not match /assets/issue-1/*.
// Hashed assets live at /assets/<file> and /assets/<dir>/*, so those are listed explicitly (single-segment placeholder + one rule per subfolder), and the stable-named email images get a short cache.
const IMMUTABLE = 'Cache-Control: public, max-age=31536000, immutable';
const assetDirs = readdirSync(join(OUT, 'assets')).filter((d) => statSync(join(OUT, 'assets', d)).isDirectory() && !['issue-1', 'issue-2'].includes(d));
const assetRules = [['/assets/:file', IMMUTABLE], ...assetDirs.map((d) => [`/assets/${d}/*`, IMMUTABLE]), ['/assets/issue-1/*', 'Cache-Control: public, max-age=3600'], ['/assets/issue-2/*', 'Cache-Control: public, max-age=3600']].map(([p, h]) => `${p}\n  ${h}\n\n`).join('');
writeFileSync(join(OUT, '_headers'), `/*\n  Content-Security-Policy: ${csp}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Cache-Control: no-transform\n\n/welcome\n  X-Robots-Tag: noindex, nofollow\n\n/welcome/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: public, max-age=0, must-revalidate\n\n/five-a-side/*\n  Cache-Control: public, max-age=0, must-revalidate\n\n${assetRules}/\n  Cache-Control: public, max-age=0, must-revalidate\n\n/archive/*\n  Cache-Control: public, max-age=0, must-revalidate\n\n/about/*\n  Cache-Control: public, max-age=0, must-revalidate\n\n/privacy/*\n  Cache-Control: public, max-age=0, must-revalidate\n\n/issues/*\n  Cache-Control: public, max-age=0, must-revalidate\n\n/5k\n  Cache-Control: public, max-age=0, must-revalidate\n\n/5k/\n  Cache-Control: public, max-age=0, must-revalidate\n\n/5k/*\n  Cache-Control: public, max-age=0, must-revalidate\n\n/court-night\n  Cache-Control: public, max-age=0, must-revalidate\n\n/court-night/\n  Cache-Control: public, max-age=0, must-revalidate\n\n/court-night/*\n  Cache-Control: public, max-age=0, must-revalidate\n\n/404.html\n  Cache-Control: public, max-age=0, must-revalidate\n\n/sitemap.xml\n  Cache-Control: public, max-age=0, must-revalidate\n\n/robots.txt\n  Cache-Control: public, max-age=0, must-revalidate\n\n/llms.txt\n  Cache-Control: public, max-age=0, must-revalidate\n  Content-Type: text/plain; charset=utf-8\n\n/llms-full.txt\n  Cache-Control: public, max-age=0, must-revalidate\n  Content-Type: text/plain; charset=utf-8\n`);
console.log(`built ${Object.keys(pages).length + 1} pages, ${builds.length} build(s); Kit form ${kitConfigured ? 'CONFIGURED' : 'NOT configured (placeholder)'}`);
