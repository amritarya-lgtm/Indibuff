// seed.js — generate a realistic jobs.json without touching the network.
//
// The live scraper (npm run scrape) needs egress to the ATS APIs. When that's
// not available (CI sandboxes, locked-down networks, "just let me see the UI"),
// this produces a believable dataset in the exact same schema, with real
// company-hosted apply-link formats and post dates spread over the last ~24 days
// so the recency filters and "Posted Xd ago" labels have something to chew on.
//
// Run with:  npm run seed

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { makeJob, dedupe, slugify } from "./normalize.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const COMPANIES_FILE = join(ROOT, "data", "companies.json");
const OUT_FILE = join(ROOT, "jobs.json");

// Small seeded PRNG so the sample set is stable across runs.
let _seed = 1337;
const rnd = () => ((_seed = (_seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const pickN = (arr, n) => [...arr].sort(() => rnd() - 0.5).slice(0, n);
const chance = (p) => rnd() < p;
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

const ROLES = {
  Engineering: [
    ["Senior Software Engineer", [170, 230]],
    ["Staff Software Engineer", [220, 300]],
    ["Backend Engineer", [150, 210]],
    ["Frontend Engineer", [150, 205]],
    ["Full Stack Engineer", [155, 215]],
    ["Machine Learning Engineer", [185, 260]],
    ["Site Reliability Engineer", [175, 240]],
    ["Engineering Manager", [230, 320]],
    ["iOS Engineer", [160, 220]],
    ["Data Engineer", [165, 225]],
  ],
  Design: [
    ["Product Designer", [140, 195]],
    ["Senior Product Designer", [170, 225]],
    ["Design Systems Engineer", [160, 215]],
    ["UX Researcher", [135, 185]],
    ["Brand Designer", [120, 165]],
  ],
  Product: [
    ["Product Manager", [160, 220]],
    ["Senior Product Manager", [185, 250]],
    ["Group Product Manager", [220, 300]],
    ["Technical Program Manager", [165, 225]],
  ],
  "Data & Analytics": [
    ["Data Scientist", [165, 230]],
    ["Senior Data Scientist", [195, 265]],
    ["Analytics Engineer", [150, 200]],
    ["Data Analyst", [110, 150]],
  ],
  Marketing: [
    ["Growth Marketing Manager", [120, 170]],
    ["Content Marketer", [95, 135]],
    ["Product Marketing Manager", [140, 190]],
    ["Lifecycle Marketing Lead", [130, 180]],
  ],
  Sales: [
    ["Account Executive", [110, 160]],
    ["Enterprise Account Executive", [140, 210]],
    ["Sales Development Rep", [70, 100]],
    ["Solutions Engineer", [150, 205]],
  ],
  Operations: [
    ["Business Operations Lead", [130, 180]],
    ["Recruiter", [100, 145]],
    ["People Operations Manager", [115, 160]],
    ["Customer Success Manager", [95, 140]],
  ],
};

const LOCATIONS = [
  "San Francisco, CA",
  "New York, NY",
  "Seattle, WA",
  "Austin, TX",
  "Boston, MA",
  "Los Angeles, CA",
  "Denver, CO",
  "Chicago, IL",
  "London, UK",
  "Berlin, Germany",
  "Toronto, Canada",
  "Bengaluru, India",
  "Remote — US",
  "Remote — Global",
  "Remote — EU",
];

const TYPES = ["Full-time", "Full-time", "Full-time", "Contract", "Part-time"];

// Build the provider-specific direct apply URL the way each ATS actually formats it.
function applyUrl(provider, slug, titleSlug, id) {
  switch (provider) {
    case "greenhouse":
      return `https://boards.greenhouse.io/${slug}/jobs/${id}`;
    case "lever":
      return `https://jobs.lever.co/${slug}/${id}`;
    case "ashby":
      return `https://jobs.ashbyhq.com/${slug}/${id}`;
    case "workable":
      return `https://apply.workable.com/${slug}/j/${String(id).toUpperCase().slice(0, 10)}/`;
    case "smartrecruiters":
      return `https://jobs.smartrecruiters.com/${slug}/${id}`;
    case "recruitee":
      return `https://${slug}.recruitee.com/o/${titleSlug}`;
    default:
      return `https://example.com/${slug}/${id}`;
  }
}

// Pseudo-uuid for Lever/Ashby-style ids; numeric for the others.
function nativeId(provider) {
  if (provider === "lever" || provider === "ashby") {
    const hex = () => Math.floor(rnd() * 16).toString(16);
    const block = (n) => Array.from({ length: n }, hex).join("");
    return `${block(8)}-${block(4)}-${block(4)}-${block(4)}-${block(12)}`;
  }
  return String(int(1000000, 7999999));
}

async function main() {
  const { companies } = JSON.parse(await readFile(COMPANIES_FILE, "utf8"));
  const now = Date.now();
  const DAY = 86400000;
  const raw = [];

  for (const company of companies) {
    const openings = int(2, 5); // a handful of roles per company
    for (let k = 0; k < openings; k++) {
      const dept = pick(Object.keys(ROLES));
      const [title, band] = pick(ROLES[dept]);
      const remote = chance(0.38);
      const locs = remote
        ? [pick(["Remote — US", "Remote — Global", "Remote — EU"])]
        : pickN(LOCATIONS.filter((l) => !l.startsWith("Remote")), chance(0.3) ? 2 : 1);

      const titleSlug = `${slugify(title)}-${slugify(company.name)}`;
      const id = nativeId(company.provider);
      // Spread posts across the last ~24 days; bias toward recent so "new" feels alive.
      const ageDays = Math.floor(rnd() * rnd() * 24);
      const postedAt = new Date(now - ageDays * DAY - int(0, 23) * 3600000).toISOString();

      const showSalary = chance(0.62);
      const min = band[0] * 1000;
      const max = band[1] * 1000;
      // Currency follows the primary location so a US role isn't priced in euros.
      const primaryLoc = locs[0] || "";
      const currency = /London|UK/.test(primaryLoc)
        ? "GBP"
        : /Berlin|Germany|EU/.test(primaryLoc)
        ? "EUR"
        : "USD";

      raw.push(
        makeJob({
          provider: company.provider,
          company: company.name,
          companyDomain: company.domain,
          nativeId: id,
          title,
          locations: locs,
          department: dept,
          employmentType: pick(TYPES),
          remote,
          salary: showSalary ? { min, max, currency } : null,
          postedAt,
          applyUrl: applyUrl(company.provider, company.slug, titleSlug, id),
        })
      );
    }
  }

  const jobs = dedupe(raw).sort((a, b) => new Date(b.postedAt || 0) - new Date(a.postedAt || 0));

  const payload = {
    generatedAt: new Date().toISOString(),
    source: "seed-sample",
    note: "Sample data generated offline by `npm run seed`. Run `npm run scrape` on a networked machine to replace this with live listings.",
    count: jobs.length,
    providers: [...new Set(jobs.map((j) => j.source))].sort(),
    companies: [...new Set(jobs.map((j) => j.company))].sort(),
    jobs,
  };

  await writeFile(OUT_FILE, JSON.stringify(payload, null, 2));
  console.log(`Seeded ${jobs.length} sample jobs from ${payload.companies.length} companies → ${OUT_FILE}`);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
