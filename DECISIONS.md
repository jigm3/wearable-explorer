# Decisions

One line each: the choice and why.

- 2026-12-09 · Branch `overnight` was created from `origin/main` (the default branch), as instructed, rather than the session's auto-created `claude/...` branch.
- 2026-12-09 · Scaffolded with the current `create-vite` react-ts template (Vite 8, React 19, TypeScript 7, oxlint) into a scratch folder and copied the config in, because the repo was not empty; dropped the template's demo assets and wrote a minimal app shell instead.
- 2026-12-09 · Vitest is configured inside `vite.config.ts` (`test` block, node environment, `src/**/*.test.ts(x)` and `tests/**/*.test.ts`) to keep a single config file.
- 2026-12-09 · Fonts: Inter (400/500/600) for UI and JetBrains Mono (400/600) for numbers, self-hosted via `@fontsource`, so the build makes no font CDN requests.
- 2026-12-09 · Added `tsx` as a dev dependency so later TypeScript scripts (`scripts/make-synthetic.ts`, `scripts/screenshot.ts`) can run with `npx tsx`.
- 2026-12-09 · Raw PhysioNet downloads in `data/physionet/` are gitignored and reproducible with `scripts/fetch-physionet.sh`; task 6 will commit compact derived fixtures instead of ~2 MB per record of raw signal.
- 2026-12-09 · PhysioNet file URLs redirect (HTTP 302) to `physionet-open.s3.amazonaws.com`, so the fetch script uses `curl -L` and fails on empty files.
- 2026-12-09 · Kept `screenshots/preflight.png` in git as task 0 evidence (21 kB); task 9 will write its screenshots to the same folder.
- 2026-12-09 · Wrote a small custom streaming XML tokenizer (`src/parsers/xmlStream.ts`) instead of adding a SAX library: Apple's export only needs start/end tags with attributes, and a custom one handles the DTD internal subset and chunk boundaries with no dependency.
- 2026-12-09 · Steps/active energy de-duplication: per local hour take the largest source, then sum hours (documented in docs/FORMATS.md#duplicates). Chosen because watch and phone overlap mostly; the max avoids double counting while keeping phone-only hours.
- 2026-12-09 · Sleep: a night is keyed by the wake-up date (samples starting at/after local noon go to the next date); stages from the source with most asleep minutes; in-bed span is the union of all sources.
- 2026-12-09 · Days are keyed by the local date written in each timestamp (not the browser's time zone) so travel does not move data across days.
- 2026-12-09 · WHOOP headers are unconfirmed by any official source, so the importer maps columns by keywords; the synthetic WHOOP files use my best-guess headers, documented as unconfirmed.
- 2026-12-09 · WHOOP HRV (RMSSD) and Apple HRV (SDNN) are kept apart (`hrvMethod`) and never plotted together.
- 2026-12-09 · Committed samples cover 30 days (2.6 MB export.xml) to keep the repo light; the in-browser demo generates the full 2 years on the fly with the same generator.
- 2026-12-09 · Synthetic CSVs start with a `# SYNTHETIC DATA ...` line (no commas) and the WHOOP importer skips `#` lines; real WHOOP files are unaffected.
- 2026-12-09 · Generator timestamps are rounded to whole seconds so parsed values equal ground truth exactly (the export format has 1 s resolution).
- 2026-12-09 · Family colors (validated with the dataviz skill's palette validator, all-pairs): dark sleep #9887ef, heart #ec6a78, recovery/HRV #22a9c4, training #43ad4f, steps #c99010; light #6a4ce2, #d63d55, #0a87a6, #1f8a2e, #a87300. They pass lightness, chroma, normal-vision (ΔE ≥ 16) and 3:1 contrast, but red-vs-green and amber-vs-green fail colorblind separation, which no palette can fix while keeping the required coral/green/amber families. Mitigation: families are never plotted together in one chart, and every card/chart carries an icon + text label, so color is never the only cue.
- 2026-12-09 · Sleep stages use one violet ordinal ramp (awake lightest → deep darkest), validated with `--ordinal` in both themes, and the hypnogram also encodes stage by vertical position, so stage never depends on color alone.
- 2026-12-09 · Memory: strings kept past a chunk (dates, source names, map keys) are built fresh or copied (`detach`) because V8 substrings keep their parent chunk alive; this took the 200 MB parse from 419 MB to 56 MB peak heap.
- **Task 5: explainer content.** Cited primary studies via Europe PMC abstracts and open full texts rather than secondary blogs. Device names from Chinoy 2021 and Miller 2022 are deliberately not repeated (the task forbids product rankings); only ranges across devices are quoted. The 1996 Task Force HRV guideline is not cited because only its bibliographic record was reachable. NINDS says REM first appears ~90 min after sleep onset, not that every cycle is 90 min, so the Sleep view wording was changed to match. The explainer route works without any data loaded.
- **Task 5: no scroll-reveal animation.** Hiding content until it scrolls into view broke full-page screenshots and can hide text from find-in-page and printing; the page uses the standard fade-in only.
