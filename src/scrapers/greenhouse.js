// Greenhouse — https://developers.greenhouse.io/job-board.html
// Public board API: GET https://boards-api.greenhouse.io/v1/boards/<slug>/jobs?content=true
// absolute_url is the direct, company-hosted apply link. updated_at is our recency signal.
import { fetchJSON } from "../http.js";
import { makeJob } from "../normalize.js";

export async function scrape(company) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${company.slug}/jobs?content=true`;
  const data = await fetchJSON(url);
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];

  return jobs.map((j) => {
    // Greenhouse exposes salary, if any, in metadata fields named loosely.
    const salaryMeta = (j.metadata || []).find((m) => /salary|compensation|pay/i.test(m.name || ""));
    return makeJob({
      provider: "greenhouse",
      company: company.name,
      companyDomain: company.domain,
      nativeId: j.id,
      title: j.title,
      location: j.location?.name,
      locations: (j.offices || []).map((o) => o.name),
      department: (j.departments || [])[0]?.name,
      employmentType: null,
      salary: salaryMeta?.value || j.content,
      postedAt: j.first_published || j.updated_at,
      applyUrl: j.absolute_url,
      snippet: j.content,
    });
  });
}
