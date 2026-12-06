# Global Visa Checker — Idea

A Chrome extension that highlights LinkedIn jobs from companies on a government visa-sponsor register. It starts from the "NL Visa Checker" idea (IND-recognised sponsors in the Netherlands) and now covers **194 countries**: GCC, EU, the rest of Europe, Africa, Asia, the Americas and Oceania. The user picks the countries they care about.

**Excluded by design: Pakistan, India, Israel and Afghanistan.** They aren't in the country list. Jobs located there are recognised and never get a badge.

The extension part is easy to make multi-country. The hard part is the **data**, because every country publishes its sponsor information differently, and some don't publish any.

## Where the data comes from

| Country | Public source | Notes |
|---|---|---|
| 🇳🇱 Netherlands | IND Public Register of Recognised Sponsors | What the original extension uses |
| 🇬🇧 UK | Home Office "Register of licensed sponsors: workers" (CSV on gov.uk) | Updated daily, over 100k organisations. The best dataset of the lot |
| 🇨🇦 Canada | LMIA positive employers list (open.canada.ca) | Published every quarter |
| 🇺🇸 USA | USCIS H-1B Employer Data Hub and DOL LCA disclosure data | Shows past sponsorship history, not a formal "recognised" status |
| 🇮🇪 Ireland | DETE list of companies granted employment permits | Yearly. It shows who sponsored, not who is accredited |
| 🇩🇰 Denmark | SIRI list of certified companies (Fast-track scheme) | Small list |
| 🇳🇿 New Zealand | INZ accredited employers | Check the format before building on it |
| 🇩🇪 Germany, 🇸🇪 Sweden, many others | **No public register** | Needs another approach, for example a badge saying "Blue Card eligible, no employer licence required" |

Check each source's current format and licence before you depend on it. Government sites change these pages.

### Source formats as checked on 2026-12-07

- **NL**: HTML table at `ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants`. Columns are organisation and KvK number.
- **UK**: The gov.uk publication page links to a new dated CSV every day (`SP_-_Worker_and_Temporary_Worker_Web_Register_-_YYYY-MM-DD.csv`). Columns are Organisation Name, Town/City, County, Type & Rating and Route. About 142k rows. Many names include trading names (`X LTD T/A Y`).
- **CA**: CKAN dataset `90fed587-1364-4f33-a9ee-208181dc0b97` on open.canada.ca. Recent quarters are **XLSX** only (older years were CSV). One file per quarter.
- **US**: the yearly hub CSVs stop at FY2023. Current data is a public Tableau view on `bigdataanalyticspub-sb.uscis.dhs.gov`, exported as CSV per fiscal year (~100 MB, long format: one row per employer per measure). The host name ends in "-sb", so it may move.
- **IE**: yearly XLSX "permits issued to companies" files, linked from yearly pages under the DETE statistics page. File names and sheet layouts differ by year.
- **DK**: HTML table (company, CVR) at `nyidanmark.dk/en-GB/Words-and-concepts/SIRI/Certified-companies`. About 990 companies. The page moved once already.
- **NZ**: no bulk list from INZ (one-at-a-time search behind bot protection). The full list (30k employers, as at 25 June 2026) comes from an MBIE Official Information Act release on fyi.org.nz. It's a manual snapshot.

## Two kinds of country

A company can only be checked where the government publishes a **list of employer names**. Very few do, so countries come in two tiers:

1. **Company check (7)**: UK, NL, US, Canada, Ireland, Denmark, New Zealand. Green/amber badge on the employer. The lists don't all mean the same thing. UK and NL are true sponsor licences. US, Canada and Ireland show *past* sponsorship. Denmark is a fast-track certification. NZ is accreditation. Each badge's tooltip says which.
2. **Country info (187)**: every other country, including the whole GCC, the EU apart from NL, DK and IE, Asia, Africa and Latin America. They publish no employer list, so the company can't be checked. A blue badge on jobs located there names the main skilled-work route (e.g. "EU Blue Card / skilled worker", "Employment Pass", "Critical Skills Work Visa"). In the GCC the employer sponsors every work visa, so the badge says "Employer-sponsored work visa".

All countries live in one table, `scripts/world.mjs`. The visa-route names there are short summaries. Countries with no confident summary get the neutral "Work permit usually needed". Official links are checked with `npm run check-urls`.

### Why the first version had only three countries

NL, UK and Canada were the only lists a script could read with no extra work. NL was the original idea, UK is the best dataset anywhere, and Canada has an API listing every file. That proved the pipeline (download → normalise → bundle → match → badge). USA, Ireland, Denmark and NZ came next, once their current sources were found (see "Source formats" above).

## Suggested design

1. **Country selector in the popup.** Save the user's choice in `chrome.storage.sync`. Allow more than one country, plus an "auto" mode that reads the job's location text on LinkedIn.
2. **One dataset per country.** Keep separate JSON files (`nl.json`, `uk.json`, …) and load only the selected countries, since the UK list alone is several MB.
3. **Keep the data outside the extension package.** A scheduled GitHub Action downloads each source daily or weekly, normalises it and publishes the JSON. The extension fetches and caches it, so the lists stay current without a new Chrome Web Store release.
4. **Name matching is the hard part.** LinkedIn shows "ASN Bank", but the register may list "de Volksbank N.V.". You need:
   - normalisation that strips suffixes like B.V., N.V., Ltd, GmbH and Inc., and removes punctuation and case
   - an alias file for known brand-to-legal-entity mappings
   - optional fuzzy matching, marked as "Possible match" so it's clearly not confirmed
5. **Badges per country.** Use labels like "UK Licensed Sponsor", "IND Recognised" or "H-1B sponsor (2024: 120 filings)", so users know exactly what the badge claims.

## Caveats

- LinkedIn changes its page layout often, so the content script's selectors will need maintenance. They are kept together at the top of `src/content.js`.
- Scraping LinkedIn is against its terms. Reading the page in the user's own browser to add badges is a grey area, but it's much safer than bulk scraping. The extension never sends LinkedIn data anywhere.
- Add a clear disclaimer: being on a register doesn't mean that a specific job offers sponsorship.

## Roadmap

- [x] Manifest V3 extension: popup with country selector, LinkedIn content script, matching logic
- [x] Company check for NL, UK, Canada, USA, Ireland, Denmark, New Zealand
- [x] Country info badges for 187 more countries (GCC, EU, Europe, Africa, Asia, Americas, Oceania)
- [x] GitHub Action that refreshes the data weekly
- [ ] Remote data hosting (set `REMOTE_DATA_BASE_URL` in `src/background.js` once the repo is public)
- [ ] Automate NZ (needs a bulk source from INZ, or a new OIA release each time)
- [ ] More registers if they appear (watch: Australia, Sweden, Singapore, the GCC)
- [ ] Show the H-1B approval count on the US badge (the data has it)
- [ ] Grow `data/aliases.json` from user feedback ("report wrong match" button)
- [ ] Bundle flag images, since Windows shows flag emoji as letters
- [ ] Firefox build
