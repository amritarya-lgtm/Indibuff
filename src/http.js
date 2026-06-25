// http.js — a tiny fetch wrapper with a timeout and a couple of retries.
//
// ATS endpoints are public but occasionally rate-limit or hiccup, so every
// request gets an AbortController timeout and exponential-backoff retries.

const DEFAULT_TIMEOUT = 20000;
const USER_AGENT =
  "IndibuffBot/1.0 (+https://github.com/amritarya-lgtm/indibuff; job board, direct-from-employer only)";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchJSON(url, { method = "GET", body, headers = {}, timeout = DEFAULT_TIMEOUT, retries = 2 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, {
        method,
        body,
        signal: controller.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
      });
      clearTimeout(timer);

      // 404 = this company has no board on this ATS; don't waste retries on it.
      if (res.status === 404) {
        const e = new Error(`404 Not Found: ${url}`);
        e.code = "NOT_FOUND";
        throw e;
      }
      if (!res.ok) {
        // 429 / 5xx are worth retrying; 4xx generally are not.
        if (res.status === 429 || res.status >= 500) {
          throw new Error(`HTTP ${res.status} for ${url}`);
        }
        const e = new Error(`HTTP ${res.status} for ${url}`);
        e.code = "CLIENT_ERROR";
        throw e;
      }
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (err.code === "NOT_FOUND" || err.code === "CLIENT_ERROR") throw err;
      if (attempt < retries) await sleep(800 * 2 ** attempt); // 800ms, 1.6s
    }
  }
  throw lastErr;
}
