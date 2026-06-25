// normalize.js — shared helpers that turn raw ATS payloads into one common job shape.
//
// Every scraper funnels its provider-specific JSON through makeJob(), so the rest
// of the app (server, frontend, dedupe) only ever deals with a single schema.

const PROVIDER_LABEL = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  workable: "Workable",
  smartrecruiters: "SmartRecruiters",
  recruitee: "Recruitee",
};

export function providerLabel(provider) {
  return PROVIDER_LABEL[provider] || provider;
}

export function slugify(str = "") {
  return String(str)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Collapse whitespace and strip stray HTML that some ATS location fields carry.
export function clean(str) {
  if (!str) return "";
  return String(str)
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const REMOTE_RX = /\b(remote|work from home|wfh|distributed|anywhere|virtual)\b/i;

// A job counts as remote if the ATS told us so, or if "remote" shows up in the
// location / title / a short snippet of the description.
export function detectRemote({ explicit, location = "", title = "", snippet = "" } = {}) {
  if (explicit === true) return true;
  if (explicit === false && !REMOTE_RX.test(location) && !REMOTE_RX.test(title)) {
    return false;
  }
  return REMOTE_RX.test(location) || REMOTE_RX.test(title) || REMOTE_RX.test(snippet);
}

const CURRENCY_SIGNS = { "$": "USD", "£": "GBP", "€": "EUR", "₹": "INR", "C$": "CAD", "A$": "AUD" };

// Expand "120k" -> 120000, "1.2k" -> 1200, plain numbers pass through.
function toNumber(raw) {
  if (raw == null) return null;
  let s = String(raw).toLowerCase().replace(/[, ]/g, "");
  const k = s.endsWith("k");
  if (k) s = s.slice(0, -1);
  const n = parseFloat(s);
  if (!isFinite(n)) return null;
  return Math.round(k ? n * 1000 : n);
}

// Accepts either a structured comp object (min/max/currency) or a free-text
// string and returns { min, max, currency, raw } — or null if nothing usable.
export function parseSalary(input) {
  if (!input) return null;

  if (typeof input === "object" && (input.min != null || input.max != null)) {
    const min = toNumber(input.min);
    const max = toNumber(input.max) ?? min;
    if (min == null && max == null) return null;
    return {
      min: min ?? max,
      max: max ?? min,
      currency: input.currency || "USD",
      raw: formatSalary(min ?? max, max ?? min, input.currency || "USD"),
    };
  }

  const text = clean(typeof input === "string" ? input : "");
  if (!text) return null;

  // e.g. "$120,000 - $150,000", "£90k–£110k", "€80000 to €95000"
  const rx = /([$£€₹]|C\$|A\$)?\s*([\d.,]+\s*k?)\s*(?:-|–|—|to)\s*([$£€₹]|C\$|A\$)?\s*([\d.,]+\s*k?)/i;
  const m = text.match(rx);
  if (m) {
    const min = toNumber(m[2]);
    const max = toNumber(m[4]);
    if (min && max && min < max && min > 1000) {
      const currency = CURRENCY_SIGNS[(m[1] || m[3] || "$").trim()] || "USD";
      return { min, max, currency, raw: formatSalary(min, max, currency) };
    }
  }
  return null;
}

const CURRENCY_PREFIX = { USD: "$", GBP: "£", EUR: "€", INR: "₹", CAD: "C$", AUD: "A$" };

export function formatSalary(min, max, currency = "USD") {
  const sign = CURRENCY_PREFIX[currency] || "$";
  const fmt = (n) => (n >= 1000 ? `${sign}${Math.round(n / 1000)}k` : `${sign}${n}`);
  if (min && max && min !== max) return `${fmt(min)}–${fmt(max)}`;
  return fmt(min || max);
}

// Coerce whatever date the ATS gave us (ISO string, epoch ms, epoch s) into ISO.
export function toISODate(value) {
  if (!value) return null;
  let d;
  if (typeof value === "number") {
    // Heuristic: 10-digit numbers are seconds, 13-digit are milliseconds.
    d = new Date(value < 1e12 ? value * 1000 : value);
  } else {
    d = new Date(value);
  }
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

// Build the single canonical job object every other module relies on.
export function makeJob(raw) {
  const company = clean(raw.company);
  const title = clean(raw.title);
  if (!title || !raw.applyUrl) return null; // a job with no title or no direct link is useless

  const locations = (raw.locations || [raw.location])
    .map(clean)
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i);

  const remote = detectRemote({
    explicit: raw.remote,
    location: locations.join(" "),
    title,
    snippet: raw.snippet,
  });

  return {
    id: `${raw.provider}:${slugify(company)}:${raw.nativeId}`,
    title,
    company,
    companyDomain: raw.companyDomain || null,
    department: clean(raw.department) || null,
    employmentType: clean(raw.employmentType) || null,
    location: locations[0] || (remote ? "Remote" : "—"),
    locations: locations.length ? locations : remote ? ["Remote"] : [],
    remote,
    salary: parseSalary(raw.salary),
    postedAt: toISODate(raw.postedAt),
    applyUrl: raw.applyUrl,
    source: providerLabel(raw.provider),
    // By construction every scraper here pulls from a company-hosted ATS board,
    // so the apply link always goes straight to the employer — never an aggregator.
    directFromCompany: true,
  };
}

// Drop duplicates that show up when a company posts the same role to two boards.
export function dedupe(jobs) {
  const seen = new Set();
  const out = [];
  for (const job of jobs) {
    if (!job) continue;
    const key = job.applyUrl || `${job.company}|${job.title}|${job.location}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(job);
  }
  return out;
}
