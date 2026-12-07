# Contributing

Thanks for helping! The most useful contributions are small and need no deep knowledge of the code:

| You noticed | What to change |
|---|---|
| A company is missing its badge, or has the wrong one | Add an alias in `data/aliases.json` |
| A company sponsors visas but isn't on any official list | Add a report to `data/community.json` |
| Badges stopped appearing on LinkedIn | Fix job detection in `src/content.js` (see below) |
| A country's visa-route text is wrong or outdated | Edit its row in `scripts/world.mjs` |
| A government now publishes a sponsor list | Add a fetch script (see below) |

If you're not sure, [open an issue](../../issues/new/choose) first.

## Setup

```sh
npm install
npm test          # must pass before every pull request
```

On a network that inspects TLS (a company proxy), commands that download data need `NODE_OPTIONS=--use-system-ca`.

## Adding an alias

LinkedIn shows brand names ("ING"), while registers use legal names ("ING Bank N.V."). In `data/aliases.json`, under the country id:

```json
"nl": { "ING": "ING Bank N.V." }
```

The right-hand side must be the name **exactly as it appears on the register**. Aliases pointing to a name that isn't on the register are ignored. `npm run lookup -- "ING"` shows how a name currently matches. Add a test case to `tests/matcher.test.mjs` for anything non-obvious.

Please only add aliases you can verify. An alias makes a badge green, so a wrong one tells job seekers a company sponsors visas when it might not.

### Alias or community report?

- The company **is** on the official register under a different name (LinkedIn says "ING", the IND list says "ING Bank N.V."): add an **alias**. The badge stays green and official.
- The company is **not** on any official register: add a **community report**. It gets the purple "Reported sponsor" badge, never green.

For example, a Dutch company that only appears on the IND list as a sister entity ("Example Projects B.V." while LinkedIn shows "Example Systems") needs a community report, not an alias, unless you can show both names are the same legal entity.

## Reporting a sponsor

You can [open a "Report a sponsor" issue](../../issues/new/choose) or edit `data/community.json` directly. Each entry:

```json
{
  "country": "nl",
  "name": "Example Systems",
  "evidence": "https://careers.example.com/jobs/123",
  "evidenceType": "job-ad",
  "reported": "2026-12-07",
  "lastChecked": "2026-12-07",
  "note": "Job ad says: visa sponsorship available"
}
```

| Field | Rule |
|---|---|
| `country` | Country id from `data/countries.json` (`nl`, `de`, `ae`, ...) |
| `name` | Company name **exactly as LinkedIn shows it**. Legal suffixes (B.V., GmbH, Ltd) don't matter; anything else must match exactly |
| `evidence` | One public `https://` link that says the company sponsors visas or work permits |
| `evidenceType` | `job-ad`, `careers-page`, `company-statement`, `government` or `other` |
| `reported` / `lastChecked` | Dates as `YYYY-MM-DD`, not in the future |
| `note` | Optional, 200 characters or fewer |

Rules:

- **Public, checkable evidence only.** Job ads, careers pages and company statements are good evidence. "A friend got a visa there", screenshots and private messages are not.
- **No personal data.** Don't link to personal LinkedIn profiles (`linkedin.com/in/...`) or name individuals.
- Job ads disappear, so prefer a careers page if one exists. Entries expire 12 months after `lastChecked`; re-checking a link and updating the date keeps it alive.
- `npm test` validates the file and warns if the company is already on the official list (then the report isn't needed) or the entry has expired.
- Once merged, a report reaches users within a day (the extension refreshes `data/` from this repo daily), so maintainers open the evidence link before merging.

## Fixing LinkedIn selectors

All LinkedIn-specific code is in `src/content.js`. LinkedIn's current layout uses generated class names that change with every release, so jobs are found by page structure: `cardJobs()` for search result cards, `detailJobs()` for the job detail pane, and `legacyJobs()` for the older layout with readable class names. Add support for a new layout rather than removing the old one, since LinkedIn often runs several layouts at once. If you can, add the new markup to `tests/content-2026.test.cjs` (current layout) or `tests/content.test.cjs` (older layout).

## Editing country info

Every country is one row in `scripts/world.mjs`: `[iso2, name, region, visa, officialUrl, aliases, cities]`. After editing:

```sh
npm run countries     # regenerates data/countries.json and the empty country files
npm run check-urls    # official links must work
npm test
```

Keep the visa text short (it's a badge) and link an official government page, not a law firm or blog. City names must be unambiguous: leave out names shared with other countries or US states.

Pakistan, India, Israel and Afghanistan are excluded by project decision. Pull requests adding them won't be merged.

## Adding a sponsor list for a country

1. Write `scripts/fetch-<id>.mjs`. Use `scripts/fetch-uk.mjs` as a template: download the official source, collect the organisation names, call `writeDataset()`, and throw a clear error if the format changed.
2. Add it to `scripts/build-all.mjs`.
3. Add the country to `REGISTERS` in `scripts/world.mjs`, with badge text that says **exactly** what being on the list means.
4. Add the source and its license to `DATA-SOURCES.md`.
5. Run `npm run data -- <id>`, then `npm test`, and add a few test cases.

Use official government sources only, and check that their license allows redistribution.

## Rules for pull requests

- `npm test` passes. CI runs it on every pull request.
- **Permission changes need a strong reason.** `tests/manifest.test.cjs` fails if `manifest.json` gains a permission or a new site. Update that test in the same pull request and explain why.
- No remote code, no analytics, no tracking. The extension must never send LinkedIn data anywhere.
- No new runtime dependencies in the extension (`src/`, `popup/`). Build-time dependencies in `scripts/` are fine.
- Don't hand-edit `data/<id>.json` sponsor files. Change the fetch script instead, so the data can be reproduced.

## Code of conduct

Be kind and assume good faith. Many users are going through stressful visa and job searches. Keep that in mind when wording badges and replying to issues.
