// Lever — https://github.com/lever/postings-api
// Public API: GET https://api.lever.co/v0/postings/<slug>?mode=json
// hostedUrl is the direct apply link on jobs.lever.co. createdAt is epoch ms.
import { fetchJSON } from "../http.js";
import { makeJob } from "../normalize.js";

export async function scrape(company) {
  const url = `https://api.lever.co/v0/postings/${company.slug}?mode=json`;
  const data = await fetchJSON(url);
  const postings = Array.isArray(data) ? data : [];

  return postings.map((p) => {
    const cat = p.categories || {};
    const locations = [cat.location, ...(p.additionalPlain ? [] : [])]
      .concat(cat.allLocations || [])
      .filter(Boolean);
    return makeJob({
      provider: "lever",
      company: company.name,
      companyDomain: company.domain,
      nativeId: p.id,
      title: p.text,
      location: cat.location,
      locations,
      department: cat.team || cat.department,
      employmentType: cat.commitment,
      remote: /remote/i.test(p.workplaceType || ""),
      salary: p.salaryRange || p.descriptionPlain,
      postedAt: p.createdAt,
      applyUrl: p.hostedUrl || p.applyUrl,
      snippet: p.descriptionPlain,
    });
  });
}
