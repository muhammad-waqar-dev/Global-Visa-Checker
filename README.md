# Global Visa Checker

A Chrome extension (Manifest V3) that adds badges to LinkedIn jobs. It covers 194 countries in two ways. Pakistan, India, Israel and Afghanistan are excluded by design.

**Company check (7 countries).** The government publishes a list of employers, so the company itself is checked:

| Country | Badge | Source | What being listed means |
|---|---|---|---|
| 🇬🇧 United Kingdom | UK Licensed Sponsor | Home Office register of licensed sponsors (daily CSV) | Licensed to sponsor work visas |
| 🇳🇱 Netherlands | IND Recognised Sponsor | IND public register | Recognised sponsor for labour / highly skilled migrants |
| 🇺🇸 United States | Recent H-1B sponsor | USCIS H-1B Employer Data Hub, last 2 fiscal years | Had an H-1B petition approved. History, not a licence |
| 🇨🇦 Canada | LMIA-approved employer | TFWP positive LMIA list, last 4 quarters | Recently got a positive LMIA |
| 🇮🇪 Ireland | Recent Irish permit employer | DETE permits issued to companies, this and last year | Was issued employment permits |
| 🇩🇰 Denmark | SIRI Fast-track certified | SIRI certified companies | Certified for the faster permit scheme |
| 🇳🇿 New Zealand | INZ accredited employer | MBIE list as at 25 June 2026 (OIA release) | Accredited for the AEWV. It's a snapshot, see below |

- **Green** badge: exact match, or through `data/aliases.json`.
- **Amber dashed** badge: a possible match, e.g. "Monzo" → "Monzo Bank Ltd".

**By default only green badges are shown.** Amber badges and the blue country badges below are opt-in, through "Also show possible matches" and "Also show country info" in the popup. If none of the selected countries has a sponsor list (e.g. only Russia), the popup says so and lists the countries that do.

**Country info (the other 187 countries).** There's no public employer list, so a **blue** badge on jobs located there names the main work-visa route. Examples: 🇩🇪 "EU Blue Card / skilled worker", 🇦🇪 "Employer-sponsored work visa", 🇸🇬 "Employment Pass". It appears only for countries you selected, and only when the job's location is clearly in that country.

**Job location.** With "Match job location" on (the default), a job is checked only against the country it's in. Many cards name only a city ("Geleen (Hybrid)"); for those, the extension uses the country of most other jobs on the page, if at least 3 of them can be placed and 70% agree, which is the case on a search filtered to one country. A card's own location always wins.

**Community reports (opt-in).** A **purple dotted** "Reported sponsor" badge marks companies that are *not* on an official list but that someone reported with public evidence, such as a job ad saying visa sponsorship is offered. It works for any country, is turned on with "Also show community reports", matches exact names only, never replaces an official badge, and stops showing 12 months after the report was last checked. Reports live in `data/community.json`; see [CONTRIBUTING.md](CONTRIBUTING.md#reporting-a-sponsor).

Hover any badge to see what it's based on. See [idea.md](idea.md) for the background and the roadmap.

## Install (developer mode)

1. `chrome://extensions` → turn on **Developer mode**
2. **Load unpacked** → select this folder
3. Click the toolbar icon, choose countries (search box, or All/None per region), and open LinkedIn Jobs

The datasets in `data/` are bundled, so it works with no further setup.

## Refresh the data

```sh
npm install
npm run data              # all 7 registers, then data/countries.json
npm run data -- uk dk     # only some countries
npm test                  # matcher, location detection, and content script on a mock LinkedIn page
npm run lookup -- "Some Company"   # see how a name matches in each country
npm run check-urls        # check the official links in the country table
```

On a network that inspects TLS traffic (a company proxy), Node may fail with `unable to get local issuer certificate`. Run it with the OS certificate store instead:

```sh
NODE_OPTIONS=--use-system-ca npm run data
```

If you change `src/lib/normalize.js`, rebuild the data: the stored keys come from the normaliser. `npm run data` does this; `npm run reindex` recomputes the precomputed lookup keys from the names already in `data/` without downloading anything.

**New Zealand is manual.** INZ only offers a one-employer-at-a-time search behind bot protection. The full list comes from an Official Information Act release that MBIE published on fyi.org.nz. When a newer release appears, update `SOURCE` in `scripts/fetch-nz.mjs` (or set `NZ_XLSX_URL`).

### Automatic updates

`.github/workflows/update-data.yml` rebuilds the data every Monday and commits it. Installed extensions pick that up without a store release: `REMOTE_DATA_BASE_URL` in [src/background.js](src/background.js) points at this repo's raw `data/` folder, and the extension downloads the selected countries' lists, `aliases.json` and `community.json` at most once a day. It only ever downloads JSON data, never code. If a download fails or a file looks wrong, it keeps using its cached or bundled copy.

Because of this, **anything merged into `data/` on `main` reaches users within a day**. Review data pull requests with that in mind.

New countries and changes to `countries.json` (visa routes, location keywords) still need a store release.

## Publish to the Chrome Web Store

```sh
npm run package     # runs the tests, then builds dist/global-visa-checker-<version>.zip
```

The zip holds only `manifest.json`, `src/`, `popup/`, `icons/` and `data/`. Bump `version` in both `manifest.json` and `package.json` first; the script refuses to build if they differ. Listing text, permission justifications and privacy answers are in [STORE-LISTING.md](STORE-LISTING.md); the privacy policy is [PRIVACY.md](PRIVACY.md).

## Layout

```
manifest.json
src/background.js        service worker: loads datasets, detects country from location, matches
src/content.js           LinkedIn page: finds company names, shows badges (all selectors at the top)
src/lib/normalize.js     name normalisation shared by extension and build scripts
src/lib/matcher.js       exact / alias / possible matching
popup/                   country selector (search, regions) and options
scripts/world.mjs        THE country table: regions, visa routes, links, location keywords, registers
scripts/build-countries.mjs  world.mjs -> data/countries.json
scripts/fetch-<id>.mjs   one data builder per register country
data/aliases.json        LinkedIn brand -> legal register name
data/community.json      community-reported sponsors (purple badge, opt-in)
data/<id>.json           one file per country (194). 7 hold sponsor names; the rest are empty
                         ({"entries": []}) until that country publishes a list
tests/                   matcher, location, page country, community and content-script (jsdom) tests
```

## Editing countries

- **Visa route text or link:** edit the row in `scripts/world.mjs`, then run `npm run countries` and `npm run check-urls`.
- **New register country:** write `scripts/fetch-<id>.mjs` (collect names, call `writeDataset()`), add it to `scripts/build-all.mjs` and to `REGISTERS` in `world.mjs`, then run `npm run data -- <id>`. A country only becomes a company-check country once its data file has entries. The empty files are created by `npm run countries` and never overwrite a file that has data.

## Privacy and limits

- Everything runs locally. Nothing read from LinkedIn is sent anywhere. The only network request is the daily data download from this repo, which sends nothing about you or the page. See [PRIVACY.md](PRIVACY.md).
- LinkedIn changes its markup often. If badges disappear, the job detection in `src/content.js` needs updating.
- Being on a list doesn't mean a specific job offers sponsorship. The US, Canada and Ireland lists show past sponsorship, not a licence.
- Visa-route badges are short summaries for orientation. Rules change, so always check the official source.
- Windows doesn't draw flag emoji, so on Windows the flags show as two letters (e.g. "DE"). On macOS, Linux and ChromeOS they show as flags.

## Contributing

Contributions are welcome, especially aliases for missed companies, LinkedIn selector fixes and corrections to country visa info. See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## License

Code: [MIT](LICENSE) © 2026 Muhammad Waqar.
Data: each sponsor list stays under its publisher's terms. See [DATA-SOURCES.md](DATA-SOURCES.md).
