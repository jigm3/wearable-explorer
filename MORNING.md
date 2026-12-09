# Morning report

Everything is on the `overnight` branch (pushed; nothing on `main`). Pulse is now a **personal experiment tool**: it helps one person run a planned, randomized n-of-1 trial on a daily habit and get an honest answer to “does this actually change my sleep or recovery?”. The importers, privacy model and tests are kept; the old dashboard is the **Baseline** section and the ECG lab is under **Lab**.

## Latest night: experiment improvements E1–E10 (all 10 boxes checked)

Final checks after E10: `npm test` → **Test Files 30 passed (30), Tests 204 passed (204)**. `npm run build` → **✓ built**. `npm run lint` → **0 errors**. `npm run test:coverage` → **95.3% of statements, 88.6% of branches, 97.2% of functions** (threshold 85%). axe-core audit, now including the new pages → **128 page states, no violations** (one contrast problem on the red “Delete all my data” button when hovered was found and fixed).

- **E1. Overnight HRV and heart rate** from Apple Watch samples inside each night’s sleep, falling back to the daily value (and saying so) when a night has too few readings. A planted +6 ms effect is found overnight (6.3 ms) but missed by the daily value (0.2 ms) → 8b4675c, `docs/EXPERIMENT-VALIDATION.md` section 5.
- **E2. “Not a normal day”** (Ill / Travelling / Other disruption). The plan locks the rule “a marked day and the next are left out, at most 15% of days”; the results show the answer with and without them. False-positive rate with random marks: 4.5% / 4.1% → 6e1648b.
- **E3. Run it again, and combine runs** of the same question with inverse-variance weights and one randomization test, with a forest chart and a plain warning when runs disagree. Combined false-positive rate 4.4%–5.4%, coverage 94.6%–95.6%; power for a small effect rises from 51% (1 run) to 86% (2) and 95% (3) → b48351a.
- **E4. Optional second outcome**, declared before locking, never changes the verdict, Holm-corrected. Family-wise false-positive rate 4.1%–4.8% (uncorrected 7.3%–9.1%). Plans with a second outcome need at least 7 pairs → 5f6658d.
- **E5. “Chance it helps”: tested and not shipped.** The criterion was written down first; the figure was off by up to 20 points in some bins, so it was left out (BLOCKERS.md) → 9619e86, section 9 of the validation.
- **E6. Calendar file (.ics)** made on the device: one all-day event per block and a daily check-in reminder (19:00–22:00) with an alarm. It contains no health data → c1005bd.
- **E7. Time needed, shown up front**, for each outcome with your own data (for the demo: “HRV (SDNN) while asleep · about 5 months”), and step-by-step re-import instructions on the sealed results page → 730a4e0.
- **E8. “Test this properly”** on three Patterns cards opens the builder already set up for that habit and outcome → bc828c6.
- **E9. Result file anyone can check**: opt-in JSON with the locked plan, check-ins, the daily values used and the result, plus a **Check a result file** page (`#/verify`) that re-computes the fingerprint and the analysis in the browser. Tampering with the plan or a value is caught. It can’t prove the values are real, and the page says so → d9bb939, `docs/FORMATS.md`.
- **E10. Manual Safari and iPhone checklist** → e266901, `docs/MANUAL-TESTS.md`. **Not run** (no Safari here). This is your to-do, along with opening the .ics in Apple Calendar, which is the independent check of the calendar file that couldn’t be done here.

Decisions to check from this night (all in DECISIONS.md): the exclusion cap of 15% (above it nothing is excluded, and the report says so); the second outcome needing 7 pairs; combining only runs with the same habit, settings, outcome and measure; the result file including daily values (it is health data, so saving takes two taps).

## Earlier: the pivot

Final checks at the end of the pivot night: `npm test` → **Test Files 21 passed (21), Tests 139 passed (139)** (including the real-browser privacy test). `npm run build` → **✓ built**. `npm run test:coverage` → **96.1% of statements, 86.3% of branches, 98.2% of functions** on the analysis code (threshold 85%). axe-core audit → **116 page states, no violations** in the default look, and **5 × 116 page states, no violations** across the five design styles.

## Done (task number, one line each, with evidence pointer)

**Pivot (this night)**

- **P1. Experiment builder**: six curated habits (caffeine cutoff, alcohol, late workouts, screens before bed, bedtime consistency, evening walk) × four outcomes (sleep duration, HRV, resting HR, WHOOP recovery); no medication, supplement, diet, fasting, weight or custom habits; new navigation Experiment / Baseline / Lab / Learn / Privacy → commit cfe2dfb, `src/experiment/templates.ts`, `screenshots/builder-*.png`.
- **P2. Design**: randomized AB/BA pairs of 3–7-day blocks with washout days; duration from your own baseline spread and autocorrelation (the builder says, for example, “About N weeks to detect a 5 ms change in HRV”) → `src/experiment/design.ts`, `tests/experiment.design.test.ts`, `screenshots/builder-design-*.png`.
- **P3. Pre-registration**: habit, outcome, design, coin flips and analysis locked with a timestamp and a SHA-256 fingerprint before any result shows; the results page re-verifies it → `src/experiment/protocol.ts`, `screenshots/builder-lock-*.png`.
- **P4. Daily plan**: calendar plus today’s condition and a one-tap check-in, stored only in IndexedDB → `screenshots/experiment-today-*.png`, `plan-calendar-*.png`.
- **P5. Analysis**: block means, exact randomization (sign-flip) test, CI by test inversion, autocorrelation reported, adherence and a per-protocol check, six verdicts including “inconclusive”, wording matched to evidence → commit 3eb10e4, `src/experiment/analysis.ts`, `words.ts`, `tests/experiment.analysis.test.ts`.
- **P6. Results report and PNG export** → commit 5f78cd3, `screenshots/results-report-*.png`, `screenshots/experiment-report-example-{dark,light}.png`.
- **P7. Explainer** on n-of-1 trials and why planned experiments beat looking back, every claim citing an opened source, plus a doctor note → commit 65644d3, `#/trials`, `SOURCES.md`, `tests/explainer.test.ts`.
- **P8. Validation**: 1,000 simulated null experiments per scenario, false-positive rate **3.1%–5.1%** across 7 scenarios (naive day-level test up to 25.2%); power at the target effect 82.6%–84.9% vs 82.6%–83.3% predicted; guard tests → commit a6ee834, `docs/EXPERIMENT-VALIDATION.md`, `tests/experiment.validation.test.ts`.
- **P9. Fact-check** of every number and claim, 18 corrections → commit 3c9fb3b, `docs/FACT-CHECK.md`.
- **P10. Quality**: axe audit of every page and experiment state (116 states, 0 violations), coverage thresholds at 85%, three screenshot critique-and-fix rounds at desktop and phone in both themes → commits 3590edd, 8aefc60, 26ffc35, `PROGRESS.md`.
- **P11. Design pitches**: five complete styles via `?style=clinical|editorial|notebook|calm|mono`, a `#/styles` gallery with live previews, per-style screenshots and audits, ranked recommendation (keep the default; test *Weekend magazine* next) → `docs/STYLE-PITCHES.md`, `screenshots/styles/`, `tests/styles.test.ts`.
- **P12. README and this report** updated for the pivot → `README.md`.

**Before the pivot (earlier nights):** importers for Apple Health and WHOOP, the dashboard (now Baseline), Patterns, the wearables explainer, the ECG lab validated on MIT-BIH, the privacy page and zero-network test, polish, GitHub Pages workflow, summary image, offline PWA, month in review and a performance audit. Details in `PROGRESS.md`; the old screenshots are in `screenshots/before-pivot/`.

## Not done or partial (why)

- **The experiment has only been run on synthetic data.** The demo plants a known effect and the validation simulates thousands of experiments, but no real person has run a 16-week trial with it yet; the outcome lag (habit day → next morning’s value) is a modelling choice that real Apple Watch data may stretch, because Apple’s daily resting HR and HRV are day-level summaries (DECISIONS.md).
- **Two n-of-1 references could not be read** (the AHRQ n-of-1 user’s guide and the CENT 2015 reporting statement), so the explainer cites only the four sources that were opened. See Blockers.
- **Design styles are pitches, not a redesign.** They change tokens and a few component details; none was user-tested, and the default look is unchanged as asked.
- **Fitbit / Garmin import: still skipped** (no official documentation of the export files). **The Pages workflow has not run** (it only runs on `main`). **Browsers:** tested in Chrome only; `docs/MANUAL-TESTS.md` has the Safari and iPhone steps for you to run.

## ECG validation results (overall sensitivity and PPV, records used)

- **Overall: sensitivity 99.70 %, positive predictive value 99.85 %.** That is 100,733 reference beats, 100,430 found, 148 false positives and 303 missed, matched within 150 ms (the `bxb` / EC57 convention), with ventricular-flutter episodes excluded as EC57 does. Counting everything including VF: 99.70 % / 99.47 %.
- **Records used:** all **44 non-paced records** of the MIT-BIH Arrhythmia Database v1.0.0, MLII lead. The paced records 102, 104, 107 and 217 are excluded, as is conventional.
- Ectopic-heavy subset (106, 119, 200, 203, 208, 213, 221, 223, 233): 99.57 % / 99.85 %.
- 12 records are committed as test fixtures (100, 101, 105, 106, 108, 119, 200, 203, 208, 213, 221, 233; 99.60 % / 99.71 %). The test fails below 99.0 % overall or 97.0 % for any one record.
- Weakest beat types: aberrated atrial premature beats (68.7 %) and unclassifiable beats (73.3 %). Full tables: `docs/ECG-VALIDATION.md`.

## Decisions I made that you should check (top 5 from DECISIONS.md)

1. **Outcome lag of one day**: a habit day is judged by the next morning’s sleep, HRV, resting HR or recovery. For Apple Watch, daily resting HR and HRV are day-level summaries, so this is an imperfect “next morning” measure. If your watch reports overnight values differently, this is the first thing to revisit (`src/experiment/templates.ts`).
2. **Randomized pairs of blocks with a sign-flip randomization test on block-mean differences.** This keeps the false-positive rate near 5% under autocorrelation (validated), but needs at least 6 pairs: the shortest possible plan is 36 days (6 pairs of 3-day blocks), and with the default 7-day blocks and 1 washout day it is 12 weeks.
3. **Intention to treat is the main answer**; the “days you stuck to it” analysis is shown as secondary, with a warning below 70% adherence. A person may expect the reverse.
4. **Results are sealed until the morning after the last plan day**; ending early is allowed but irreversible and marks the result exploratory. This protects against peeking but means no interim look.
5. **Design styles are not saved** (`?style=` is read on each load) so the default always stays the default; only *Weekend magazine* adds a font (Source Serif 4, bundled, fetched only when that style is on).

## Blockers (from BLOCKERS.md, with what you need to do)

- **AHRQ n-of-1 user’s guide and the CENT 2015 statement could not be read.** The AHRQ site returned an empty response and the NCBI copy is behind a reCAPTCHA; the CENT statement (BMJ 2015) is not open access. **You:** if you can open either, check the explainer’s wording against them; nothing in the app depends on them.
- **Pan & Tompkins (1985) is paywalled** (from an earlier night). The ECG validation numbers stand either way; a few constants are unverified against the original paper. **You:** check them if you have IEEE Xplore access.
- **GitHub Pages needs switching on (one-time).** **You:** merge `overnight` into `main`, then go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The site then serves at `https://jigm3.github.io/wearable-explorer/`.
- Note, not a blocker: Vite 8 refuses to start a second preview server for the same project; the audit, screenshot and network-test scripts now pass `--bypass-lock`.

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

**Running your first experiment:** after importing, open **Experiment → Plan an experiment**. Pulse needs a few weeks of data for the outcome you pick, to size the plan from your own variability. Lock the plan, follow the calendar and tap the check-in each day (it stays in this browser). When the last plan day has passed, export again from Apple Health or WHOOP and import it: the results unseal. Before changing anything health-related, check with your doctor if you have a condition, take medication or are pregnant.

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

Run the app, then open http://localhost:5173/wearable-explorer/ and choose **See a finished demo experiment** (or the one still in progress):

```bash
npm run dev
```

Try a design style, for example http://localhost:5173/wearable-explorer/?style=editorial#/results, or open the gallery at http://localhost:5173/wearable-explorer/#/styles.

Run the tests (the real-browser privacy test runs only when `CHROME_PATH` points to Chrome; on a Mac that’s `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`):

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm test
```

Coverage of the analysis code, and the 1,000-experiment validation:

```bash
npm run test:coverage
```

```bash
npm run validate:experiment
```

Re-shoot screens or re-run the accessibility audit (both need `CHROME_PATH` as above; add `-- --style editorial` for a design style):

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run screenshots
```

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run audit:a11y
```

Without running anything: `screenshots/` has every screen at both sizes and themes, `screenshots/styles/` the design pitches, and `docs/` has the validation (`EXPERIMENT-VALIDATION.md`), the fact-check (`FACT-CHECK.md`) and the style pitches (`STYLE-PITCHES.md`). History is in `PROGRESS.md` and every choice in `DECISIONS.md`.
