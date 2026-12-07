# Chrome Web Store listing

Text to paste into the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole), field by field. Keep it in step with the code: if a permission or the data handling changes, update this file and [PRIVACY.md](PRIVACY.md) in the same pull request.

## Before you submit

- [x] Denmark: kept. Reuse terms for the SIRI list aren't published (see [DATA-SOURCES.md](DATA-SOURCES.md)). If SIRI ever objects, remove `dk` from `REGISTERS` in `scripts/world.mjs`, run `npm run countries`, change "7 countries" below to 6 and publish an update.
- [x] Version `1.0.0` in `manifest.json` and `package.json`.
- [ ] `npm run package`, then test the zip: unzip it, load the folder at `chrome://extensions` → **Load unpacked**, and check a UK, US and Netherlands job search.
- [x] Screenshots and promo tile ready in `store/` (see "Graphics").
- [ ] Upload `dist/global-visa-checker-<version>.zip`.

## Store listing tab

**Name**
```
Global Visa Checker
```

**Summary** (comes from `manifest.json` `description`, max 132 characters)
```
Highlights LinkedIn jobs from government-listed visa sponsors in 7 countries and shows the work-visa route for 180+ more.
```

**Description**
```
Looking for a job abroad that comes with a work visa? Global Visa Checker marks LinkedIn job listings from companies that appear on official government lists of visa sponsors, so you can spot them while you scroll.

HOW IT WORKS
Pick the countries you're interested in. On LinkedIn job pages, a small badge appears next to companies on that country's official list:

• Green badge: the company is on the official list.
• Amber badge (optional): a possible match, such as a similar name. Check before relying on it.
• Blue badge (optional): for 180+ countries without a public sponsor list, the main work-visa route for jobs located there, with a link to the official information.
• Purple badge (optional): a company the community reported as a sponsor, with a public evidence link. Not an official list.

Hover any badge to see what it's based on.

OFFICIAL LISTS INCLUDED
• Netherlands: IND recognised sponsors
• United Kingdom: Home Office licensed sponsors (Skilled Worker)
• United States: H-1B employers (Department of Labor LCA data)
• Canada: employers with positive LMIAs
• Ireland: employment permits issued to employers
• Denmark: SIRI certified companies
• New Zealand: INZ accredited employers
The lists update automatically every week.

PRIVATE BY DESIGN
• Everything runs in your browser. Nothing from LinkedIn is sent anywhere.
• No account, no tracking, no analytics, no ads.
• Free and open source: https://github.com/muhammad-waqar-dev/Global-Visa-Checker

GOOD TO KNOW
Being on a list means a company is licensed or has sponsored visas before. It doesn't mean every job it posts offers sponsorship. Always confirm with the employer. Visa rules change, so check the official sources linked in each badge.

Not affiliated with, endorsed by or sponsored by LinkedIn or any government.
```

**Category:** Productivity (or Tools, if Productivity isn't offered)
**Language:** English

**Graphics**
- Store icon: `icons/icon128.png` (already in the zip; upload it again here)
- Screenshots (1280×800, up to 5), in upload order:
  1. `store/screenshot-1-search.png`: LinkedIn search with a green badge and the popup
  2. `store/screenshot-2-badges.png`: green and amber badges explained
  Worth adding later: a badge with its hover text, and blue country badges (e.g. Germany or the UAE).
- Small promo tile (440×280): `store/promo-tile-440x280.png`
- Don't use the LinkedIn logo or LinkedIn's colours as the main element of any image.

**Homepage URL:** `https://github.com/muhammad-waqar-dev/Global-Visa-Checker`
**Support URL:** `https://github.com/muhammad-waqar-dev/Global-Visa-Checker/issues`

## Privacy practices tab

**Single purpose**
```
Shows, on LinkedIn job pages, which employers appear on official government lists of visa sponsors for the countries the user selects, and the main work-visa route for countries without such a list.
```

**Permission justifications**

| Permission | Justification to paste |
|---|---|
| `storage` | Saves the user's settings (selected countries and display options) and a local cache of the sponsor lists. |
| `unlimitedStorage` | The cached sponsor lists are large (the UK and US lists alone are about 10.6 MB), which exceeds the default 10 MB local storage limit. They are kept locally so matching works offline and without repeated downloads. |
| `alarms` | Schedules a once-a-day refresh of the sponsor lists from the project's public GitHub repository. |
| Host: `https://raw.githubusercontent.com/*` | Downloads updated sponsor lists (JSON data files only, no code) from the project's public GitHub repository, at most once a day. No user data is sent. |
| Content script on `https://www.linkedin.com/*` | Reads the company name and job location on LinkedIn job listings and adds a badge next to companies on an official visa-sponsor list. Runs only on linkedin.com; nothing read from the page leaves the browser. |

**Remote code**
- Are you using remote code? **No, I am not using remote code.**
  (All JavaScript is in the package. Only JSON data files are downloaded, never executed.)

**Data usage**
- Data types collected: tick **none**. The extension reads company names and locations on LinkedIn pages, but processes them only in the browser and never transmits or stores them. Google counts data as "collected" when it leaves the device.
  If a reviewer asks you to declare it anyway, tick **Website content** and keep all three certifications below.
- Certify all three:
  - [x] I do not sell or transfer user data to third parties, outside of the approved use cases
  - [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
  - [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL**
```
https://github.com/muhammad-waqar-dev/Global-Visa-Checker/blob/main/PRIVACY.md
```

## Distribution tab

- Visibility: **Public** (or **Unlisted** for a first round with friends, then switch to Public)
- Regions: all regions
- Price: free

## Notes for the reviewer (optional field, if offered)

```
Open source: https://github.com/muhammad-waqar-dev/Global-Visa-Checker
To test: open https://www.linkedin.com/jobs/search/?keywords=software%20engineer&location=London (sign-in required). With the default settings the Netherlands is selected; select United Kingdom in the popup to see green badges next to UK licensed sponsors.
The only network requests are to raw.githubusercontent.com for JSON sponsor-list data from the repository above.
```
