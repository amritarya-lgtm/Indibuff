// Ashby — https://developers.ashbyhq.com/docs/public-job-posting-api
// Public API: GET https://api.ashbyhq.com/posting-api/job-board/<slug>?includeCompensation=true
// jobUrl is the direct apply link on jobs.ashbyhq.com. publishedAt is our recency signal.
import { fetchJSON } from "../http.js";
import { makeJob } from "../normalize.js";

export async function scrape(company) {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${company.slug}?includeCompensation=true`;
  const data = await fetchJSON(url);
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];

  return jobs
    .filter((j) => j.isListed !== false)
    .map((j) => {
      // Compensation can arrive as a structured tier list; pull the first range.
      let salary = null;
      const comp = j.compensation?.compensationTiers?.[0] || j.compensation;
      if (comp?.components?.length) {
        const cash = comp.components.find((c) => /salary|base/i.test(c.summary || c.compensationType || ""));
        if (cash) salary = { min: cash.minValue, max: cash.maxValue, currency: cash.currencyCode };
      }
      return makeJob({
        provider: "ashby",
        company: company.name,
        companyDomain: company.domain,
        nativeId: j.id,
        title: j.title,
        location: j.location,
        locations: (j.secondaryLocations || []).map((l) => l.location).concat(j.location),
        department: j.department || j.team,
        employmentType: j.employmentType,
        remote: j.isRemote,
        salary: salary || j.compensation?.summary,
        postedAt: j.publishedAt || j.updatedAt,
        applyUrl: j.jobUrl || j.applyUrl,
        snippet: j.descriptionPlain,
      });
    });
}
