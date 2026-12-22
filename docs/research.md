# Research notes, 22 December 2026

Main source, read in full: [ACM report on ten large webshops, 15 December 2026](https://www.acm.nl/system/files/documents/onderzoeksrapportage-toegankelijkheid.pdf).

## Why shops need this now
- All 106 services in ACM's first study had accessibility problems, most of them serious.
- Ten large shops had 37 problems on average in their core order process.
- ACM is starting a new round with a broader group of companies and expects more than it did in this one.
- ACM wants proof that accessibility is maintained, and recommends regular audits and automated tests before release.
- ACM warns that campaigns and updates undo earlier fixes. That is the case for monitoring.
- Many companies used only automated tests, which ACM says give an incomplete picture. Always sell a manual check with the scan.

## Common problems and our coverage

| WCAG | Problem | Shops failing at first | Coverage |
|---|---|---:|---|
| 4.1.2 | Name, role, value | 10/10 | Partly automatic |
| 1.1.1 | Image descriptions | 9/10 | Missing ones only |
| 1.3.1 | Structure | 9/10 | Partly automatic |
| 1.4.3 | Text contrast | 9/10 | Mostly automatic |
| 1.4.11 | Icon and control contrast | 9/10 | By hand |
| 2.1.1 | Keyboard | 7/10 | Automatic hint, confirm by hand |
| 2.4.3 | Focus order | 7/10 | Hidden focus only |
| 3.3.1 | Error messages | 7/10 | By hand |
| 4.1.3 | Status messages | 6/10 | Automatic hint, confirm by hand |

## Which standard
ACM tested against WCAG 2.1 AA (49 criteria) plus the extra requirements in EN 301 549. A new version of that standard, based on WCAG 2.2, was [published in September 2026](https://www.dwt.com/insights/2026/09/european-accessibility-act-ict-standards-update). According to that article it gains its main legal effect once cited in the EU's Official Journal. We have not confirmed whether that has happened. The report labels findings that apply only to WCAG 2.2.

## Still to verify
- Which small companies are exempt. Check the law or ask a lawyer before telling a shop it must comply.
- Rules for scanning without permission. Get written permission before any scan that fills in forms.
- Whether agencies will pay. This decides whether to build more.
