# ☕ Indibuff

**A [hiring.cafe](https://hiring.cafe)-style job board that scrapes openings _straight from company career pages_.**

Every listing links directly to the employer's own application page, is tagged
with how recently it was posted, and comes from a real Applicant Tracking System
(ATS) — never a third-party aggregator like Indeed or ZipRecruiter, and never a
stale repost.

![Indibuff](https://img.shields.io/badge/jobs-direct%20from%20source-5b46e5) ![deps](https://img.shields.io/badge/runtime%20deps-0-107a52) ![node](https://img.shields.io/badge/node-%E2%89%A518-3f2dc4)

---

## Why it exists

The two requirements that shaped this project:

1. **Direct links only.** Indibuff pulls jobs from the public APIs that power
   companies' own careers pages — Greenhouse, Lever, Ashby, Workable,
   SmartRecruiters, Recruitee. Every `applyUrl` therefore points at the
   employer's own ATS-hosted posting (`boards.greenhouse.io/…`,
   `jobs.lever.co/…`, `jobs.ashbyhq.com/…`, …). There is no aggregator in the
   middle, which is exactly how hiring.cafe stays clean and scam-free.
2. **Recency.** Each ATS exposes a published/created timestamp. Indibuff
   normalizes it, sorts newest-first, shows a human "Posted 3h ago / 2d ago"
   label (with a green **New** badge for anything under 48h), and lets you
   filter by 24h / 3d / 7d / 14d / 30d.

This repo deliberately does **not** use the available Indeed / Dice /
ZipRecruiter integrations — those are aggregators, which is the opposite of the
"direct from the source" guarantee.

## Quick start

```bash
# 1. Generate a realistic sample dataset (no network needed) …
npm run seed

# 2. … and serve the site.
npm start
# → http://localhost:3000
```

To pull **live** jobs instead of sample data (needs internet access to the ATS
APIs — see the note below):

```bash
npm run scrape     # writes a fresh jobs.json from data/companies.json
npm start
```

> [!NOTE]
> **Network access.** The live scraper talks to public ATS endpoints
> (`boards-api.greenhouse.io`, `api.lever.co`, `api.ashbyhq.com`, …). Some
> sandboxed / corporate environments block outbound HTTPS to those hosts — if a
> scrape returns "skipped — …" for every company, you're behind such a policy.
> Run it from a machine with normal egress, or just use `npm run seed` to explore
> the UI. The sample dataset is clearly labelled as such in the banner at the top
> of the page.

## How it works

```
data/companies.json   ──►  src/scrape.js  ──►  jobs.json  ──►  index.html (UI)
   (who to scrape)         (orchestrator)      (dataset)       served by server.js
                                │
                                ├─ src/scrapers/greenhouse.js
                                ├─ src/scrapers/lever.js
                                ├─ src/scrapers/ashby.js
                                ├─ src/scrapers/workable.js
                                ├─ src/scrapers/smartrecruiters.js
                                └─ src/scrapers/recruitee.js
                                        (all funnel through src/normalize.js)
```

Each scraper hits one ATS's public board API, then `normalize.js` maps the
provider-specific payload onto a single shape:

```jsonc
{
  "id": "greenhouse:stripe:5113879",
  "title": "Senior Software Engineer",
  "company": "Stripe",
  "department": "Engineering",
  "location": "San Francisco, CA",
  "locations": ["San Francisco, CA", "Remote — US"],
  "remote": true,
  "salary": { "min": 180000, "max": 240000, "currency": "USD", "raw": "$180k–$240k" },
  "postedAt": "2026-06-22T14:03:00.000Z",   // recency
  "applyUrl": "https://boards.greenhouse.io/stripe/jobs/5113879", // direct
  "source": "Greenhouse",
  "directFromCompany": true
}
```

The frontend (`index.html`) is a dependency-free vanilla-JS SPA that loads this
dataset and does all search / filter / sort client-side. It prefers the live
`/api/jobs` endpoint when the Node server is running and falls back to the static
`jobs.json`, so the page also works as a plain static site (e.g. GitHub Pages).

## Adding companies

Edit `data/companies.json` — each entry is just the ATS provider plus the
company's slug on that ATS:

```json
{ "provider": "greenhouse", "slug": "stripe", "name": "Stripe", "domain": "stripe.com" }
```

Find a company's slug by opening its careers page and reading the URL
(`boards.greenhouse.io/<slug>`, `jobs.lever.co/<slug>`,
`jobs.ashbyhq.com/<slug>`, etc.), then run `npm run scrape` again.

## HTTP API (when running `npm start`)

| Method & path        | Description                                                            |
| -------------------- | --------------------------------------------------------------------- |
| `GET /`              | The job board UI.                                                     |
| `GET /api/jobs`      | Full dataset. Supports `?q=`, `?remote=true`, `?source=`, `?since=` (days). |
| `POST /api/refresh`  | Kicks off a live scrape in the background (single-flight).            |
| `GET /api/health`    | Dataset summary (count, providers, when it was generated).           |
| `GET /jobs.json`     | The raw generated dataset.                                            |

## Project layout

```
index.html              hiring.cafe-style UI (zero-dependency SPA)
server.js               zero-dependency static server + JSON API
jobs.json               generated dataset (by seed or scrape)
data/companies.json     curated list of employers + their ATS slug
src/
  scrape.js             orchestrator → writes jobs.json from live APIs
  seed.js               offline sample-data generator
  normalize.js          shared schema + salary/date/remote helpers
  http.js               tiny fetch wrapper (timeout + retries)
  scrapers/*.js         one module per ATS provider
```

## Scheduling fresh pulls

Indibuff is stateless — the dataset is just `jobs.json`. To keep it current,
re-run the scraper on a schedule, e.g. a cron entry or a CI job:

```bash
# every 6 hours
0 */6 * * *  cd /path/to/indibuff && npm run scrape
```

…or POST to `/api/refresh` from anything that can make an HTTP call.

## License

MIT.
