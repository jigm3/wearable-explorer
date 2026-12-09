# Morning report

Everything is on the `overnight` branch (pushed; nothing on `main`). Pulse is a private, in-browser explorer for Apple Health and WHOOP exports. Final checks: `npm test` → **Test Files 12 passed (12), Tests 65 passed (65)** (including the real-browser privacy test). `npm run build` → **✓ built**. The axe accessibility audit → **"No problems found"**.

## Done (task number, one line each, with evidence pointer)

- **0. Pre-flight**: Vite 8 + React 19 + TS, Vitest, Playwright on the preinstalled Chrome, `wfdb`, PhysioNet reachable → `PROGRESS.md` "Task 0", `screenshots/preflight.png`.
- **1. Formats and synthetic data**: `docs/FORMATS.md` (sources cited; WHOOP headers marked unconfirmed), a seeded 2-year generator, labelled samples in `samples/` → `PROGRESS.md` "Task 1", `tests/samples.test.ts`.
- **2. Importers**: streaming Apple XML/zip and WHOOP CSV parsing in a Web Worker, IndexedDB, progress UI, a tested duplicate-source rule; a 200 MB file parses in a 160 MB heap → `PROGRESS.md` "Task 2", `tests/bigfile.test.ts`, `screenshots/importing-*.png`.
- **3. Dashboard**: Overview cards plus sleep, heart, recovery, training and steps detail views with baselines, normal bands, hypnogram, heatmap and range picker → `PROGRESS.md` "Task 3", `screenshots/dashboard-*.png`, `sleep-*`, `heart-*`, `training-*`, `steps-*`, `recovery-whoop-*`.
- **4. Patterns**: 5 fixed questions with effect sizes, 95 % intervals, n, Benjamini–Hochberg FDR, evidence-matched wording; tests recover the generator's planted effects and its planted null → `PROGRESS.md` "Task 4", `tests/stats.test.ts`, `screenshots/patterns-*.png`.
- **5. Explainer**: PPG, wrist sleep staging vs PSG, HRV noise, baselines; every claim cited to an opened source → `PROGRESS.md` "Task 5", `SOURCES.md`, `tests/explainer.test.ts`, `screenshots/explainer-*.png`.
- **6. ECG lab**: Pan–Tompkins in TypeScript, validated on MIT-BIH, plus a regression test and a zoomable lab UI with RR/SDNN/RMSSD → `docs/ECG-VALIDATION.md`, `tests/ecg.test.ts`, `screenshots/ecg-lab-*.png`, `ecg-mitbih-*`.
- **7. Privacy**: privacy page, one-click delete, and a real-Chrome test that fails on any data-carrying request (most of it runs with the network off) → `PROGRESS.md` "Task 7", `tests/network.test.ts`, `screenshots/privacy-*.png`.
- **8. Polish**: skeletons, transitions, keyboard and focus, responsive layout, favicon, titles, theme toggle, reduced motion, specific error messages; axe audit clean → `PROGRESS.md` "Task 8", `scripts/a11y-audit.ts`.
- **9. Visual QA loop**: 4 rounds (15 screens × 2 sizes × 2 themes), including 2 data-labelling bugs found and fixed → `PROGRESS.md` "Task 9, QA round 1–4", `screenshots/`.
- **10. GitHub Pages**: Vite base `/wearable-explorer/`, `.github/workflows/pages.yml` (tests, then build, then deploy on push to `main`), `README.md` → `PROGRESS.md` "Task 10".
- **Stretch: summary image (PNG)**, drawn on a canvas and saved locally, checked offline in the network test → `PROGRESS.md`, `screenshots/summary-card-example-dark.png`.
- **Stretch: installable offline PWA**: manifest, icons, build-generated service worker; the test reloads the app offline → `PROGRESS.md`, `build/serviceWorker.ts`.
- **Stretch: month in review**: animated story of a month vs the month before (reduced-motion aware) → `PROGRESS.md`, `screenshots/month-review-*.png`, `tests/monthReview.test.ts`.
- **Stretch: performance self-audit**: bundle −18 %; a zip-memory bug fixed (156 → 46 MB peak heap); 500 MB parsed to first chart in 6.6 s → `docs/PERFORMANCE.md`, `docs/perf/results.md`.

## Not done or partial (why)

- **Fitbit / Garmin import: skipped.** The rule was "only if the format can be confirmed from official documentation". Google's official Fitbit schema covers only device events (battery, touch…), not sleep, heart rate or steps. Garmin doesn't document the files in its bulk export. Details in `TASKS.md` and `SOURCES.md`.
- **The Pages workflow has not run yet.** It only runs on a push to `main`, which I'm not allowed to do. Its YAML parses, and every step it runs (`npm ci`, `npm test` with Chrome, `npm run build`) passes locally, but the deploy itself is untested.
- **Not tested with a real export.** Only synthetic data and PhysioNet ECGs were used, as the rules require. WHOOP's CSV headers are my reconstruction (matched by keywords), so your real files are the first true test; see the next sections.
- **Browsers:** tested in Chrome only (desktop and phone-sized viewports), not Safari, Firefox or a physical phone. Phone parse speed is unmeasured (Chrome's CPU throttling doesn't slow workers).

## ECG validation results (overall sensitivity and PPV, records used)

- **Overall: sensitivity 99.70 %, positive predictive value 99.85 %.** That is 100,733 reference beats, 100,430 found, 148 false positives and 303 missed, matched within 150 ms (the `bxb` / EC57 convention), with ventricular-flutter episodes excluded as EC57 does. Counting everything including VF: 99.70 % / 99.47 %.
- **Records used:** all **44 non-paced records** of the MIT-BIH Arrhythmia Database v1.0.0, MLII lead. The paced records 102, 104, 107 and 217 are excluded, as is conventional.
- Ectopic-heavy subset (106, 119, 200, 203, 208, 213, 221, 223, 233): 99.57 % / 99.85 %.
- 12 records are committed as test fixtures (100, 101, 105, 106, 108, 119, 200, 203, 208, 213, 221, 233; 99.60 % / 99.71 %). The test fails below 99.0 % overall or 97.0 % for any one record.
- Weakest beat types: aberrated atrial premature beats (68.7 %) and unclassifiable beats (73.3 %). Full tables: `docs/ECG-VALIDATION.md`.

## Decisions I made that you should check (top 5 from DECISIONS.md)

1. **Step de-duplication:** when iPhone and Apple Watch both log steps, Pulse takes the larger source *per hour* and sums the hours (`docs/FORMATS.md#duplicates`). Compare a few days of Pulse's step totals with what the Health app shows.
2. **WHOOP columns are matched by keywords** (e.g. any header containing "resting heart rate"), because WHOOP doesn't publish its CSV headers. If a card is missing with your real export, a header didn't match. The mapping is `CYCLE_FIELDS` and `WORKOUT_FIELDS` in `src/parsers/whoop.ts`.
3. **A night belongs to the date you wake up**; stages come from the source with the most asleep minutes, and time in bed is the union of all sources. This decides which date a night shows under, and which device's stages you see.
4. **Pan–Tompkins is the offline variant:** zero-phase Butterworth filters and a centred integration window instead of the paper's causal integer filters, since Pulse has the whole recording. Validation above is for this variant. The search-back, T-wave and refractory constants follow the commonly described algorithm, because the original paper is paywalled (see Blockers).
5. **Fitbit/Garmin skipped** rather than built from community reverse-engineering (see above). If you'd accept unofficial formats with an "unconfirmed" label, as with WHOOP, that's a reasonable next task.

## Blockers (from BLOCKERS.md, with what you need to do)

- **Pan & Tompkins (1985) is paywalled.** The algorithm's core stages are confirmed from an open-access paper (Agostinelli et al. 2017), but these constants are unverified against the original: 200 ms refractory, search-back at 166 % of the RR average, 360 ms T-wave test, halved thresholds for irregular rhythm. **You:** if you have IEEE Xplore or library access, check them against the paper's threshold and search-back sections. The validation numbers stand either way.
- **GitHub Pages needs switching on (one-time).** **You:** merge `overnight` into `main` (it's a fast-forward), then go to the repository's **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The next push to `main`, or *Actions → Deploy to GitHub Pages → Run workflow*, publishes to `https://jigm3.github.io/wearable-explorer/`.
- Nothing else is blocked. Wikipedia rate-limited one request (HTTP 429), and I used Europe PMC instead; no action needed.

## How to try it with my real data: exact steps to export from Apple Health / WHOOP and load it

Your data never leaves the browser tab. Don't commit export files to this repo: `*.zip` and `data/private/` are gitignored, but keep them outside the repo folder anyway.

**Apple Health (iPhone)**
1. Open the **Health** app → tap your **profile picture** (top right) → scroll down → **Export All Health Data** → **Export**. Wait; years of data can take several minutes.
2. Send the resulting **`export.zip`** to your computer (AirDrop, Files, or email to yourself).
3. Start Pulse (next section) and open it in Chrome.
4. Drop `export.zip` onto the page, or click **Choose export files** and pick it. Don't unzip it. Your Apple Watch ECGs come along automatically and appear in the **ECG lab**.

**WHOOP**
1. In the WHOOP app: **More → App Settings → Data Export** (Android: **More → Data Export**) → request the export.
2. Open WHOOP's email and download the files: `physiological_cycles.csv`, `sleeps.csv`, `workouts.csv`. Download the zip if that's how they arrive.
3. In Pulse, click **Choose export files** and select the three CSVs together, or the zip.
4. Check the **Recovery** page and the Overview. If something is missing, note which column headers your CSVs have; the keyword mapping may need a tweak (decision 2 above).

Pulse holds one export at a time; importing another replaces it. **Privacy → Delete all my data** wipes it from the browser.

## How to look at it: exact commands

Get the branch and install:

```bash
git fetch origin overnight
```

```bash
git checkout overnight
```

```bash
npm ci
```

Run the app (development server), then open http://localhost:5173/wearable-explorer/ and click **Try it with synthetic demo data** or load your own export:

```bash
npm run dev
```

Or run the production build, including the offline/installable service worker, at http://localhost:4173/wearable-explorer/:

```bash
npm run build && npm run preview
```

Run the tests. The real-browser privacy test runs only when `CHROME_PATH` points to Chrome; on a Mac that's `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`:

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm test
```

Re-shoot every screen, re-run the accessibility audit, or re-measure performance (each needs `CHROME_PATH` as above):

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run screenshots
```

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run audit:a11y
```

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run audit:perf
```

Without running anything: the 76 screenshots are in `screenshots/` (`{screen}-{desktop,phone}-{dark,light}.png`), and the README shows the dashboard. The project history is in `PROGRESS.md` (what was done, with evidence), `DECISIONS.md` (every choice) and `docs/` (formats, ECG validation, performance).
