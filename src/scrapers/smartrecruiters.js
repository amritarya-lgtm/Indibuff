// SmartRecruiters — https://developers.smartrecruiters.com/reference/postingapilist
// Public API: GET https://api.smartrecruiters.com/v1/companies/<slug>/postings
// The apply link lives at jobs.smartrecruiters.com/<slug>/<id>. releasedDate is recency.
import { fetchJSON } from "../http.js";
import { makeJob } from "../normalize.js";

export async function scrape(company) {
  const url = `https://api.smartrecruiters.com/v1/companies/${company.slug}/postings?limit=100`;
  const data = await fetchJSON(url);
  const content = data?.content || [];

  return content.map((p) => {
    const loc = p.location || {};
    const locStr = [loc.city, loc.region, loc.country].filter(Boolean).join(", ");
    return makeJob({
      provider: "smartrecruiters",
      company: company.name,
      companyDomain: company.domain,
      nativeId: p.id,
      title: p.name,
      location: locStr,
      department: p.department?.label || p.function?.label,
      employmentType: p.typeOfEmployment?.label,
      remote: loc.remote === true,
      salary: null,
      postedAt: p.releasedDate || p.createdOn,
      applyUrl: p.ref || `https://jobs.smartrecruiters.com/${company.slug}/${p.id}`,
    });
  });
}
