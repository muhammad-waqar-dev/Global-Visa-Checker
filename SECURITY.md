# Security policy

## What the extension does with your data

- It reads company names and job locations on linkedin.com job pages, in your browser.
- It matches them against lists bundled with the extension, refreshed at most once a day from this repository's `data/` folder (JSON data only, never code).
- It **never sends anything from LinkedIn anywhere**: no servers, no analytics, no tracking.
- Your settings (selected countries, options) are stored in Chrome's own sync storage.

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Report them privately through GitHub's [private vulnerability reporting](../../security/advisories/new) for this repository.

Please include:

- what the problem is and how to reproduce it
- which version (see `manifest.json`)
- what an attacker could do with it

You'll get an acknowledgement as soon as possible, and a fix or explanation once it's investigated.

## In scope

- Anything that sends user or LinkedIn data off the device
- Script injection through company names, locations or data files
- Permission or manifest changes that grant more access than needed
- Data poisoning: a way to make a company falsely show a green sponsor badge, e.g. through the remote data download
