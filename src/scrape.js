// scrape.js — the orchestrator.
//
// Reads data/companies.json, runs the matching ATS scraper for each company
// (bounded concurrency so we stay polite), normalizes + dedupes everything,
// sorts newest-first, and writes the result to jobs.json for the site to serve.
//
// Run with:  npm run scrape
//
// NOTE: this needs outbound network access to the ATS APIs (Greenhouse, Lever,
// Ashby, Workable, SmartRecruiters, Recruitee). In a locked-down/sandboxed
// environment those hosts may be blocked — run it on a machine with normal
// egress, or use `npm run seed` to populate jobs.json with sample data instead.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { dedupe } from "./normalize.js";
import { scrape as greenhouse } from "./scrapers/greenhouse.js";
import { scrape as lever } from "./scrapers/lever.js";
import { scrape as ashby } from "./scrapers/ashby.js";
import { scrape as workable } from "./scrapers/workable.js";
import { scrape as smartrecruiters } from "./scrapers/smartrecruiters.js";
import { scrape as recruitee } from "./scrapers/recruitee.js";

const SCRAPERS = { greenhouse, lever, ashby, workable, smartrecruiters, recruitee };

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const COMPANIES_FILE = join(ROOT, "data", "companies.json");
const OUT_FILE = join(ROOT, "jobs.json");

const CONCURRENCY = 5;

// Run an async mapper over items, at most `limit` in flight at once.
async function mapLimit(items, limit, fn) {
  const results = [];
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

async function main() {
  const { companies } = JSON.parse(await readFile(COMPANIES_FILE, "utf8"));
  const targets = companies.filter((c) => SCRAPERS[c.provider]);
  console.log(`Indibuff scraper · ${targets.length} companies across ${new Set(targets.map((t) => t.provider)).size} ATS providers\n`);

  const perCompany = await mapLimit(targets, CONCURRENCY, async (company) => {
    const label = `${company.name} (${company.provider})`;
    try {
      const jobs = await SCRAPERS[company.provider](company);
      const valid = jobs.filter(Boolean);
      console.log(`  ✓ ${label.padEnd(34)} ${valid.length} jobs`);
      return valid;
    } catch (err) {
      const reason = err.code === "NOT_FOUND" ? "no board found" : err.message;
      console.log(`  ✗ ${label.padEnd(34)} skipped — ${reason}`);
      return [];
    }
  });

  let jobs = dedupe(perCompany.flat());

  // Newest first. Jobs with no usable date sink to the bottom.
  jobs.sort((a, b) => new Date(b.postedAt || 0) - new Date(a.postedAt || 0));

  const payload = {
    generatedAt: new Date().toISOString(),
    source: "live-scrape",
    count: jobs.length,
    providers: [...new Set(jobs.map((j) => j.source))].sort(),
    companies: [...new Set(jobs.map((j) => j.company))].sort(),
    jobs,
  };

  await writeFile(OUT_FILE, JSON.stringify(payload, null, 2));
  console.log(`\nWrote ${jobs.length} jobs from ${payload.companies.length} companies → ${OUT_FILE}`);
}

main().catch((err) => {
  console.error("Scrape failed:", err);
  process.exit(1);
});
