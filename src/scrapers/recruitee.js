// Recruitee — public careers API.
// GET https://<slug>.recruitee.com/api/offers/ returns published offers.
// careers_url is the direct apply link on the company's Recruitee careers site.
import { fetchJSON } from "../http.js";
import { makeJob } from "../normalize.js";

export async function scrape(company) {
  const url = `https://${company.slug}.recruitee.com/api/offers/`;
  const data = await fetchJSON(url);
  const offers = data?.offers || [];

  return offers
    .filter((o) => o.status === "published" || !o.status)
    .map((o) =>
      makeJob({
        provider: "recruitee",
        company: company.name,
        companyDomain: company.domain,
        nativeId: o.id,
        title: o.title,
        location: o.location || [o.city, o.country_code].filter(Boolean).join(", "),
        department: o.department,
        employmentType: o.employment_type_code || o.kind,
        remote: o.remote === true || /remote/i.test(o.location || ""),
        salary: o.salary,
        postedAt: o.published_at || o.created_at,
        applyUrl: o.careers_url || o.careers_apply_url,
        snippet: o.description,
      })
    );
}
