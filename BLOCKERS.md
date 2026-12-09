# Blockers

Anything blocked, what I did instead, and what the user needs to do.

- **AHRQ n-of-1 user's guide and the CENT 2015 statement could not be read (P7).** effectivehealthcare.ahrq.gov returned an empty HTTP 202; the NCBI Bookshelf copy is behind a reCAPTCHA; the CENT statement (BMJ 2015;350:h1738) is not open access and its explanation paper lookup timed out twice. Worked around: the explainer cites only sources that were opened (Lillie 2011, Kravitz 2004, Daza 2018, Wolfe & Ferron 2026). **What you can do:** if you can open either document, it would be a stronger primary citation for the design guidance.

Notes (not blockers):
- 2026-12-09 · First PhysioNet download produced three 0-byte files because `curl` did not follow the 302 redirect to the S3 mirror. Fixed on the second attempt with `-L`; no action needed.
- 2026-12-09 · The project's `.claude/settings.json` denies `rm -rf`, so scratch folders are left in place instead of being deleted (they live outside the repo).
- **Pan & Tompkins (1985) paper is paywalled (task 6).** IEEE Xplore needs a subscription and PubMed has no abstract. Worked around: the core stages are confirmed by an open-access paper (Agostinelli et al. 2017). The remaining constants (200 ms refractory, search-back at 166% of the RR average, 360 ms T-wave test, halved thresholds for irregular rhythm) follow the algorithm as it is widely described; docs/ECG-VALIDATION.md says this. **What you can do:** if you have library access, check those constants against the paper's sections on thresholds and search-back.
- **Wikipedia rate-limited this session (HTTP 429)** when I tried to read its Pan–Tompkins article. Not retried; used Europe PMC instead.
