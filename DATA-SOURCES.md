# Data sources

The files in `data/` are built from public government sources by the scripts in `scripts/`. The code in this repository is MIT licensed. **The data is not ours**: each dataset stays under its publisher's terms, and the credits below must be kept when you redistribute it.

| File | Publisher | Source | License |
|---|---|---|---|
| `uk.json` | UK Home Office | [Register of licensed sponsors: workers](https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers) | [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) |
| `ca.json` | Employment and Social Development Canada | [TFWP positive LMIA employers list](https://open.canada.ca/data/en/dataset/90fed587-1364-4f33-a9ee-208181dc0b97) | [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada) |
| `us.json` | U.S. Citizenship and Immigration Services | [H-1B Employer Data Hub](https://www.uscis.gov/tools/reports-and-studies/h-1b-employer-data-hub) | U.S. federal government work, public domain (17 U.S.C. § 105) |
| `nl.json` | IND (Immigration and Naturalisation Service) | [Public register of recognised sponsors](https://ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants) | Public register. **Reuse terms not yet confirmed** |
| `ie.json` | Department of Enterprise, Tourism and Employment | [Employment permit statistics](https://enterprise.gov.ie/en/what-we-do/workplace-and-skills/employment-permits/statistics/) | **Reuse terms not yet confirmed** |
| `dk.json` | SIRI | [Certified companies (Fast-track scheme)](https://www.nyidanmark.dk/en-GB/Words-and-concepts/SIRI/Certified-companies) | **Reuse terms not yet confirmed** |
| `nz.json` | MBIE / Immigration New Zealand | [AEWV accredited employer list, OIA release](https://fyi.org.nz/request/35092-official-information-act-request-aewv-accredited-employer-list) (as at 25 June 2026) | Official Information Act release. **Reuse terms not yet confirmed** |

The rows marked **not yet confirmed** need checking against the publisher's copyright or reuse page before a public release. Please open an issue or a pull request if you can confirm one.

## Required credits

- Contains public sector information licensed under the Open Government Licence v3.0 (UK Home Office).
- Contains information licensed under the Open Government Licence – Canada.

## What each list means

These lists mean different things, and the badge text reflects that. Only the UK and NL lists are actual sponsor licences. See the table in [README.md](README.md).

## Countries with no list

The other 187 country files are empty (`"entries": []`) because those governments publish no list of sponsoring employers. Their visa-route text in `scripts/world.mjs` is a short summary written by contributors, not official data. Always check the linked official page.
