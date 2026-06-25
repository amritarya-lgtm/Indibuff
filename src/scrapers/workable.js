// Workable — public "careers" API used by their hosted job widget.
// GET https://apply.workable.com/api/v3/accounts/<slug>/jobs returns published roles.
// `url` is the direct apply link on apply.workable.com. published_on is our recency signal.
import { fetchJSON } from "../http.js";
import { makeJob } from "../normalize.js";

export async function scrape(company) {
  const url = `https://apply.workable.com/api/v3/accounts/${company.slug}/jobs`;
  // Newer Workable accounts expect a POST with an (empty) filter body.
  const data = await fetchJSON(url, { method: "POST", body: JSON.stringify({ query: "", location: [], department: [] }) });
  const results = data?.results || data?.jobs || [];

  return results.map((j) => {
    const loc = j.location || {};
    const locStr = [loc.city, loc.region, loc.country].filter(Boolean).join(", ");
    return makeJob({
      provider: "workable",
      company: company.name,
      companyDomain: company.domain,
      nativeId: j.shortcode || j.id,
      title: j.title,
      location: locStr || (loc.workplace === "remote" ? "Remote" : ""),
      department: j.department,
      employmentType: j.type,
      remote: loc.workplace === "remote" || j.remote === true,
      salary: j.salary,
      postedAt: j.published_on || j.created_at,
      applyUrl: j.url || j.application_url || `https://apply.workable.com/${company.slug}/j/${j.shortcode}/`,
      snippet: j.description,
    });
  });
}
