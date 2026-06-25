// server.js — a zero-dependency static server + tiny JSON API for Indibuff.
//
//   npm start            → http://localhost:3000
//
// Routes:
//   GET  /               → the job board UI (index.html)
//   GET  /jobs.json      → the raw dataset (also served statically)
//   GET  /api/jobs       → { ...meta, jobs: [...] }, supports ?q= &remote= &source= &since=
//   POST /api/refresh    → kicks off `node src/scrape.js` to pull fresh live data
//   GET  /api/health     → liveness + dataset summary
//
// Everything is Node built-ins (http, fs, path, child_process) — no install step.

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, normalize, extname } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const JOBS_FILE = join(ROOT, "jobs.json");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Cache-Control": "no-cache", ...headers });
  res.end(body);
}

async function readJobs() {
  try {
    return JSON.parse(await readFile(JOBS_FILE, "utf8"));
  } catch {
    return { generatedAt: null, source: "missing", count: 0, providers: [], companies: [], jobs: [] };
  }
}

// --- API: filtered jobs -----------------------------------------------------
async function apiJobs(url, res) {
  const data = await readJobs();
  let jobs = data.jobs || [];
  const q = (url.searchParams.get("q") || "").toLowerCase().trim();
  const remote = url.searchParams.get("remote");
  const source = url.searchParams.get("source");
  const since = parseInt(url.searchParams.get("since") || "", 10); // days

  if (q) {
    jobs = jobs.filter((j) =>
      [j.title, j.company, j.department, j.location].filter(Boolean).join(" ").toLowerCase().includes(q)
    );
  }
  if (remote === "true") jobs = jobs.filter((j) => j.remote);
  if (source) jobs = jobs.filter((j) => j.source.toLowerCase() === source.toLowerCase());
  if (Number.isFinite(since)) {
    const cutoff = Date.now() - since * 86400000;
    jobs = jobs.filter((j) => j.postedAt && new Date(j.postedAt).getTime() >= cutoff);
  }

  send(res, 200, JSON.stringify({ ...data, count: jobs.length, jobs }), {
    "Content-Type": MIME[".json"],
  });
}

// --- API: trigger a live scrape (single-flight) -----------------------------
let scrapeRunning = false;
function apiRefresh(res) {
  if (scrapeRunning) {
    return send(res, 409, JSON.stringify({ ok: false, error: "A scrape is already running." }), {
      "Content-Type": MIME[".json"],
    });
  }
  scrapeRunning = true;
  const child = spawn(process.execPath, [join(ROOT, "src", "scrape.js")], { cwd: ROOT });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  child.on("close", (code) => {
    scrapeRunning = false;
    console.log(`[refresh] scrape exited with code ${code}`);
  });
  // Don't hold the request open for a multi-minute scrape; report that it started.
  send(res, 202, JSON.stringify({ ok: true, started: true, message: "Live scrape started. Reload jobs in a minute." }), {
    "Content-Type": MIME[".json"],
  });
}

// --- Static files -----------------------------------------------------------
async function serveStatic(pathname, res) {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  let filePath = join(ROOT, rel === "/" || rel === "" ? "index.html" : rel);
  // Confine to ROOT.
  if (!filePath.startsWith(ROOT)) return send(res, 403, "Forbidden");
  try {
    const info = await stat(filePath);
    if (info.isDirectory()) filePath = join(filePath, "index.html");
    const buf = await readFile(filePath);
    send(res, 200, buf, { "Content-Type": MIME[extname(filePath)] || "application/octet-stream" });
  } catch {
    send(res, 404, "Not found");
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const { pathname } = url;

  if (pathname === "/api/health") {
    const data = await readJobs();
    return send(
      res,
      200,
      JSON.stringify({
        ok: true,
        generatedAt: data.generatedAt,
        source: data.source,
        count: data.count,
        providers: data.providers,
      }),
      { "Content-Type": MIME[".json"] }
    );
  }
  if (pathname === "/api/jobs") return apiJobs(url, res);
  if (pathname === "/api/refresh" && req.method === "POST") return apiRefresh(res);

  return serveStatic(pathname, res);
});

server.listen(PORT, () => {
  console.log(`Indibuff running → http://localhost:${PORT}`);
});
