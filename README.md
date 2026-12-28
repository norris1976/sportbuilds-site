# Sport Builds: master site

The website for **Sport Builds**, Tim Norris's weekly newsletter where a different sports app is built with AI each week.
Static, no runtime dependencies, no analytics, no cookies. Built to be hosted on **Cloudflare Pages**.

Pages: Home (`/`), Archive (`/archive/`), issue pages (`/issues/1-saturday-5k-pace-planner/`, `/issues/2-court-night/`, `/issues/3-five-a-side-team-picker/`, generated from `data/builds.json`), Welcome (`/welcome/`, noindex, shown after email confirmation), About, Privacy, 404. Also generated: `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt` (plain-text summaries for AI assistants and answer engines, built from `data/builds.json`).
Each week's tool lives in this repo and is served from a sportbuilds.co folder:
- Saturday 5K Pace Planner: `/5k/` (`apps/5k/`), source also at https://github.com/norris1976/saturday-5k-pace-planner
- Court Night: `/court-night/` (`apps/court-night/`), source also at https://github.com/norris1976/court-night
- Five-a-side Team Picker: `/five-a-side/` (`apps/five-a-side/`)
`/5k/`, `/court-night/` and `/five-a-side/` are indexable and listed in the sitemap. Ready-to-deploy Cloudflare Pages redirect bundles for the old subdomains are in `redirects/5k/` and `redirects/court-night/` (`_redirects` 301s every path to the new folder; query strings are preserved because the destination has no query string of its own). Each bundle also has a fallback `index.html` whose `/redirect.js` keeps path, query and hash, including Court Night `#s=` snapshot links.

## How it works

`node build.mjs` reads `data/builds.json` and `site.config.mjs`, copies `public/` and writes the finished site to `dist/`. Node 18+ only, nothing to `npm install`.

```bash
npm run build     # writes dist/
npm test          # site tests in test/run.mjs, Five-a-side balancer, 5K planner tests, Court Night tests
npm run serve     # http://localhost:5174 (mimics Cloudflare Pages: /about/ -> about/index.html, custom 404)
```

Browser checks (need `playwright-core` and Chrome): `node tools/verify.mjs http://localhost:5174 docs/screenshots v6`
loads every page at 390px and 1280px and checks status, console errors, external requests, overflow, headings, tap targets,
internal links, noindex and the form. `node tools/verify-kit-form.mjs <baseUrl> <dir> <tag>` exercises the real form (success, Kit error, network failure,
HTTP 500, validation, JavaScript off) with every request to Kit intercepted, so Kit is never contacted. `node tools/make-images.mjs` regenerates the social image and touch icon.

## Add a week (one entry)

Add one object to `data/builds.json` and push. The archive, the home page ("This week's build", "Recent builds" and the FAQ), `/welcome/`, the issue page under `/issues/`, `llms.txt`, `llms-full.txt`, the JSON-LD `ItemList` and the sitemap update on the next build.

```json
{
  "issue": 2,
  "title": "Name of the tool",
  "description": "One line on what it does.",
  "date": "2026-11-02",
  "url": "https://sportbuilds.co/two/",
  "repo": "https://github.com/norris1976/the-repo",
  "tags": ["cycling", "training"]
}
```

- `issue` is unique; the highest issue number is treated as the latest. Order in the file does not matter.
- `url` is the canonical link (the tool's page on sportbuilds.co, for example `https://sportbuilds.co/5k/`). Optional `fallbackUrl` shows an "Also available at" line, handy while DNS or a certificate is still settling.
- `/welcome/` lists every live tool, oldest first, with links to each tool and its source code, plus what to expect from the weekly builds and a link to the archive. (`WELCOME_ISSUE` in `site.config.mjs` is no longer used.)

## Subscribe form (Kit)

Wired to Kit form `10098455` (hosted page https://sport-builds.kit.com/7b44b294d8). Everything is in **`site.config.mjs`**:

| Constant | Value |
|---|---|
| `KIT_FORM_ID` | `'10098455'` (posts to `https://app.kit.com/forms/10098455/subscriptions`). Set to `REPLACE_ME` to switch the form off with a clear "not connected" message |
| `KIT_UID` | `'7b44b294d8'` |
| `KIT_HOSTED_URL` | Kit's hosted page, shown only as a fallback link if an in-page sign-up cannot be confirmed |
| `KIT_CONSENT_TEXT` | the consent line above the button; the words "privacy page" become a link to `/privacy/` |
| `CONTACT_EMAIL` | `hello@sportbuilds.co` |

Our own styled form: first name and email only, no checkbox, no Kit badge, no Kit JavaScript. How it submits:
- **JavaScript on** (`public/assets/subscribe.js`): after browser validation, `fetch()` POSTs the form data to Kit with the same two headers Kit's own embed uses (`Accept: application/json`, `X-CKJS-Version: 6`). Kit's preflight allows any origin and these headers. On `status: success` (or `quarantined`) the form is replaced by "Check your inbox to confirm your subscription."; Kit's own error messages are shown if it rejects; if the request fails the page says it couldn't confirm the sign-up (never a fake success) and links to Kit's hosted page.
- **JavaScript off**: the plain HTML `POST` goes to Kit and the browser shows whatever Kit returns.
- CSP in `dist/_headers`: `connect-src https://app.kit.com` and `form-action 'self' https://app.kit.com`, nothing broader.

Kit settings (done by the Editor): double opt-in on, confirmation email from hello@sportbuilds.co, after-confirm redirect to `https://sportbuilds.co/welcome/` (that URL only resolves once the domain is attached).

The About page bio and the privacy policy are finished (the privacy page went live on 26 Oct 2026; earlier draft in `docs/DRAFT_COPY.md`). The only remaining `PLACEHOLDER` text is the fallback shown if the Kit form is switched off (`KIT_FORM_ID = 'REPLACE_ME'`).

## Cache safety (fingerprinted assets)
`build.mjs` renames every file under `/assets` (fonts, images, logo/favicon/touch icon, OG image, CSS, JS, licence) to `name.<10-hex content hash>.ext` and rewrites every reference in the HTML and CSS. `_headers` serves the hashed files (`/assets/:file`, `/assets/fonts/*`, `/assets/img/*`) as `public, max-age=31536000, immutable` (safe because every file there is hashed, and the build fails if one is not). The one exception is `public/assets/issue-1/`: email images with stable names (`planner-desktop` and `planner-phone`, each `.webp` and `.jpg`), referenced from sent newsletters, so they are not fingerprinted and are served with `public, max-age=3600`. Cloudflare Pages joins `Cache-Control` values from every matching rule, so the immutable rules deliberately do not match `/assets/issue-1/*` (there is no bare `/assets/*` rule). `node tools/make-issue-1-email-images.mjs` regenerates the four images from the live planner (example data only, asserts zero green pixels and under 200 KB) and the HTML, sitemap and robots.txt as `max-age=0, must-revalidate`. A redeploy therefore always shows fresh styling. Edit the sources in `public/` as before; never link `/assets/...` by hand.

## Design and logo
- Design system lives in `public/assets/style.css` (tokens at the top; dark-first near-black + off-white + gold scoreboard look, with a warm off-white light theme; no green anywhere, guarded by a test; gold is used only as a fill behind dark text on light, or as text on dark, so it passes AA). Motion is wrapped in `prefers-reduced-motion: no-preference`.
- Final logo: option B "Track", recoloured with no green (`option-b-final*.svg`; near-black tile, off-white track, gold baton; `-dark`/`-light` lockups and a `-mark-light` for other uses). To swap, change the single `LOGO_OPTION` line in `site.config.mjs` ('b-final', or the older 'a', 'b', 'c'), then run `node tools/make-images.mjs` to refresh the OG image and touch icon. Favicon and header lockup are generated at build time.
- `node tools/fullpage.mjs <baseUrl> <outDir> [suffix] [--theme=dark|light] [--themes]` takes full-page screenshots of the five pages at 1280 and 390 (dark by default; `--themes` adds home in dark and light). `node tools/logo-final-sheet.mjs` renders the final logo preview. `node tools/logo-sheet.mjs` re-renders the logo preview sheet; `/workspace/fv/bin/python tools/make-logos.py` regenerates the logo SVGs (needs fontTools; text is converted to paths).
- Unused hero directions: `docs/design-alternatives/`.

## Deploy to Cloudflare Pages

Option A (in use): direct upload, see the next section. Option B (not in use): connect this GitHub repo in the Cloudflare dashboard (Workers & Pages > Create > Pages > Connect to Git) with:

| Setting | Value |
|---|---|
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | (leave blank) |
| Production branch | `main` |
| Environment variable (optional) | `NODE_VERSION` = `20` (a `.node-version` file already says 20) |

That gives a `https://<project>.pages.dev` preview. Do the custom-domain steps in `docs/CLOUDFLARE_AND_DNS.md` separately.
Keep Cloudflare Web Analytics switched **off** unless the privacy page is updated first.

## Deploy (direct upload to Cloudflare Pages)

The site is a Cloudflare Pages project named `sportbuilds-site` created with **direct upload** (no Git auto-deploy). Adding a week is: edit `data/builds.json`, commit and push, then deploy.

```bash
export CLOUDFLARE_API_TOKEN=...      # scoped token, Cloudflare Pages: Edit. Never commit it or paste it in logs
export CLOUDFLARE_ACCOUNT_ID=...     # the Cloudflare account ID
npm run deploy
```

`npm run deploy` runs `npm run build`, then `npm test`, then
`npx --yes wrangler@4.86.0 pages deploy dist --project-name sportbuilds-site --branch main`. Branch `main` is the production branch, so this updates `https://sportbuilds-site.pages.dev` (and the custom domain once attached). Other branch names create preview URLs only. The first run downloads wrangler through `npx`, so it needs network access.

A direct-upload project **cannot be switched to Git integration later**. If Git auto-deploy is wanted, create a new Pages project connected to the repo instead and move the custom domain across.

## Licence and credits

Site code: MIT (see `LICENSE`). Fonts (self-hosted, SIL OFL 1.1, licences in `public/assets/fonts/LICENSE.txt`): Barlow Condensed, Inter, IBM Plex Mono. No third-party code. Colours and feel follow the Saturday 5K Pace Planner.

## SEO and answer engines (AEO)

- Each build gets an indexable issue page at `/issues/<n>-<slug>/`, with a unique title and description, canonical URL, Open Graph/Twitter tags, a short "What is …?" summary, links to the live tool and source code, a short FAQ, a signup CTA, and JSON-LD (`BlogPosting`, `WebApplication`, `FAQPage`, `BreadcrumbList`).
- `/archive/`, `/about/`, `/privacy/` and the issue pages show a breadcrumb trail and `BreadcrumbList` JSON-LD. Every indexable page has a self-referencing canonical. `/welcome/` stays `noindex` and out of the sitemap.
- `llms.txt` and `llms-full.txt` are generated at the site root on every build from `data/builds.json` and `site.config.mjs`. `_headers` serves both as `text/plain`.
- The home page carries JSON-LD (`WebSite`, `Organization`, `Person`, `ItemList` of every tool as a `WebApplication`, and `FAQPage`). The visible FAQ and the `FAQPage` data come from the same `FAQ` array in `build.mjs`.
- `/about/` carries `ProfilePage` + `Person` (Tim Norris) JSON-LD, using only facts from the published bio. `Person.sameAs` lists only profiles already linked on the site (`https://nozza.co/`).
- JSON-LD is an `<script type="application/ld+json">` data block, which browsers do not execute, so the `script-src 'self'` CSP is unchanged.
- `sitemap.xml` `lastmod` comes from `PAGE_UPDATED` in `build.mjs`; update that date when you change a page. `/` and `/archive/` also move forward to the latest issue date. Issue pages use the later of the page update date and the issue date.
