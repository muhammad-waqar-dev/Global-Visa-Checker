# Data sources

The files in `data/` are built from public government sources by the scripts in `scripts/`. The code in this repository is MIT licensed. **The data is not ours**: each dataset stays under its publisher's terms, and the credits below must be kept when you redistribute it.

| File | Publisher | Source | License |
|---|---|---|---|
| `uk.json` | UK Home Office | [Register of licensed sponsors: workers](https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers) | [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) |
| `ca.json` | Employment and Social Development Canada | [TFWP positive LMIA employers list](https://open.canada.ca/data/en/dataset/90fed587-1364-4f33-a9ee-208181dc0b97) | [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada) |
| `us.json` | U.S. Citizenship and Immigration Services | [H-1B Employer Data Hub](https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub) | U.S. federal government work, public domain (17 U.S.C. § 105) |
| `nl.json` | IND (Immigration and Naturalisation Service) | [Public register of recognised sponsors](https://ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants) | Reuse allowed with source credit: "Reuse of content is allowed, if you mention the source" ([IND disclaimer](https://ind.nl/en/disclaimer)) |
| `ie.json` | Department of Enterprise, Tourism and Employment | [Employment permit statistics](https://enterprise.gov.ie/en/what-we-do/workplace-and-skills/employment-permits/statistics/) | Irish PSI Licence (CC BY 4.0). DETE: material "may be reproduced and/or re-used subject to the latest PSI licence" ([DETE re-use page](https://enterprise.gov.ie/en/re-use-of-public-service-info/)); the Irish standard licence is [CC BY 4.0](https://data.gov.ie/pages/opendatalicence) |
| `dk.json` | SIRI | [Certified companies (Fast-track scheme)](https://www.nyidanmark.dk/en-GB/Words-and-concepts/SIRI/Certified-companies) | **No published terms found.** See below |
| `nz.json` | MBIE / Immigration New Zealand | [AEWV accredited employer list, OIA release](https://fyi.org.nz/request/35092-official-information-act-request-aewv-accredited-employer-list) (as at 25 June 2026) | Crown copyright, [CC BY 4.0](https://www.mbie.govt.nz/copyright) (MBIE's default licence; this release isn't marked otherwise) |

Checked on 2026-12-07 against each publisher's own pages.

### Notes

- **Ireland:** DETE's general [copyright page](https://enterprise.gov.ie/en/copyright/) uses older wording ("personal use only; acknowledge the source when issuing to others"). Its [re-use page](https://enterprise.gov.ie/en/re-use-of-public-service-info/) is the one that covers reuse, and it applies the PSI licence.
- **New Zealand:** MBIE licenses its material under CC BY 4.0 "unless indicated otherwise", and its published OIA responses carry the same licence. This particular release (an XLSX on fyi.org.nz) has no separate licence mark, so the default applies. The list contains businesses' trading names as released by MBIE.
- **Denmark:** neither nyidanmark.dk nor SIRI publishes copyright or reuse terms for the certified-companies list. The list is a public government record and the dataset keeps only company names, but reuse permission is **not confirmed**. Ask SIRI (siri@siri.dk) before a public release, or remove `dk` from `REGISTERS` in `scripts/world.mjs` until they reply.

## Required credits

- Contains public sector information licensed under the Open Government Licence v3.0 (UK Home Office).
- Contains information licensed under the Open Government Licence – Canada.
- Source: IND (Immigration and Naturalisation Service), public register of recognised sponsors.
- Contains Irish Public Sector Information licensed under a Creative Commons Attribution 4.0 International (CC BY 4.0) licence (Department of Enterprise, Tourism and Employment).
- Contains data from the Ministry of Business, Innovation and Employment (MBIE), licensed under CC BY 4.0.

## What each list means

These lists mean different things, and the badge text reflects that. Only the UK and NL lists are actual sponsor licences. See the table in [README.md](README.md).

## Countries with no list

The other 187 country files are empty (`"entries": []`) because those governments publish no list of sponsoring employers. Their visa-route text in `scripts/world.mjs` is a short summary written by contributors, not official data. Always check the linked official page.
