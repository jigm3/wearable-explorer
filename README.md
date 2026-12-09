# Pulse: run a planned experiment on yourself, privately

Pulse helps one person get an honest answer to a question like **“does a caffeine cutoff actually change my sleep or recovery?”** You pick one everyday habit and one thing your wearable measures, Pulse plans a short randomized **n-of-1 trial** (alternating blocks of days, in an order set by a coin flip), locks the plan before any result is shown, gives you a one-tap daily check-in, and analyses the result when you re-import your **Apple Health** or **WHOOP** export. The answer can be “a clear difference”, “no meaningful difference” or “we can’t tell yet”, in words matched to the strength of the evidence.

**Try it:** https://jigm3.github.io/wearable-explorer/ (choose *See a finished demo experiment*; the demo data is synthetic).

Everything runs in your browser. Your export, your plan and your check-ins are stored only in this browser’s IndexedDB. Nothing is uploaded.

> **Pulse is not a medical device and this is not medical advice.** It describes your data and the result of your own experiment; it does not diagnose or recommend treatment. If you have a health condition, take medication, are pregnant, or are unsure whether a change is right for you, check with your doctor before changing anything health-related.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/results-report-desktop-dark.png">
  <img alt="Pulse results report for a synthetic demo experiment: “Does no caffeine after 12:00 change your HRV (SDNN)?” The answer is “A clear difference”, moderate evidence: HRV was 3.9 ms higher after plan A days, 95% interval +0.4 to +7.5 ms, randomization p = 0.031, 8 of 8 pairs. Below it, pair-by-pair and day-by-day charts, the randomization distribution, adherence and the locked pre-registration." src="screenshots/results-report-desktop-light.png">
</picture>

<sub>Synthetic demo data. Every screen, at 1440×900 and 390×844 in both themes, is in [`screenshots/`](screenshots/); the pre-pivot dashboard screenshots are in [`screenshots/before-pivot/`](screenshots/before-pivot/).</sub>

## How an experiment works

1. **Choose a habit and an outcome** (`#/new`). Six curated habits: caffeine cutoff time, no alcohol, no late workouts, screens off before bed, a consistent bedtime, an evening walk. One outcome your wearable measures: sleep duration, HRV, resting heart rate or WHOOP recovery. There are no custom habits, and no medication, supplement, diet-restriction, fasting or weight experiments.
2. **Design.** Pairs of blocks of 3–7 days; each pair runs plan A then B or B then A, decided by a seeded coin flip. The first day(s) of every block are a washout and are not analysed, so one habit’s after-effects don’t leak into the next block. Pulse estimates how long you need from **your own baseline**: the day-to-day spread and autocorrelation of the outcome over up to your last 120 days (the builder says, for example, “About N weeks to detect a 5 ms change in HRV”), aiming for an 80% chance of seeing a change that size.
3. **Pre-registration.** Habit, outcome, smallest change that matters, design, coin flips and analysis are locked before any result can be shown, with a timestamp and a SHA-256 fingerprint. The results page recomputes the fingerprint to show the protocol has not changed.
4. **Daily plan** (`#/plan`). A calendar with today’s condition and a one-tap “did you stick to it?” check-in, stored only on this device. Results stay sealed until the last day.
5. **Analysis** (`#/results`), after you import a newer export. Each block’s average is compared with its partner block. The p-value comes from a **randomization test** over every coin-flip order that could have happened (exact up to 14 pairs, 20,000 random orders above that), with a matching 95% confidence interval. Comparing block averages and randomizing whole blocks keeps the test honest when one day’s value predicts the next (autocorrelation), which a day-by-day t-test does not. Adherence is reported, with a secondary “days you stuck to it” analysis.
6. **An answer in plain words**: a clear difference, a clear but small difference, no meaningful difference, a hint (not an answer), or inconclusive, each with an evidence meter. The report can be printed or saved as a PNG drawn on your device.
7. **Learn** (`#/trials`): a short, cited explainer on n-of-1 trials and why a planned experiment beats looking back at correlations.

### Also in each experiment

- **Measured while asleep.** With Apple Watch data, HRV and heart rate can be averaged over the readings taken between falling asleep and waking rather than the whole day’s value; a night with too few readings uses the daily value, and the report counts how many did.
- **“Not a normal day.”** One tap marks a day as ill, travelling or disrupted. The plan locks the rule in advance (a marked day and the next are left out, at most 15% of days), and the report gives the answer with and without them.
- **Time needed, up front.** Before you choose anything, Pulse shows how long each outcome would take with your data.
- **Calendar reminders.** The plan can be saved as an `.ics` file, made on your device: one event per block and a daily check-in reminder. It contains no health data.
- **A second outcome (optional)**, declared before locking and Holm-corrected; it never changes the verdict.
- **Run it again, and combine runs.** Repeating a finished experiment makes a new plan with fresh coin flips; runs of the same question are pooled, and the report says plainly when they disagree.
- **“Test this properly”** on Patterns opens the builder already set up for that habit and outcome.
- **A result file anyone can check.** Opt-in: the report can save the locked plan, check-ins, the daily values used and the result as one JSON file. The **Check a result file** page (`#/verify`) re-computes the fingerprint and the analysis in the browser. The format is in [`docs/FORMATS.md`](docs/FORMATS.md).

Try it without an export: the home page offers a **finished demo experiment** (with a planted effect) and one **still in progress**. Both are synthetic and labelled as such.

## Is the analysis honest? Validation

`npm run validate:experiment` simulates experiments with the same analysis code the app uses and writes [`docs/EXPERIMENT-VALIDATION.md`](docs/EXPERIMENT-VALIDATION.md). Highlights (1,000 simulated experiments per row):

| Check | Result |
|---|---|
| False-positive rate with no real effect, 7 scenarios (independent days, autocorrelation up to ρ = 0.8 with a weekend bump and drift, missing days and 80% adherence, 3-day blocks, the smallest 6-pair design, Monte Carlo p-values) | **3.1%–5.1%** (target 5%) |
| Same data analysed naively, every day as an independent sample | up to **25.2%** |
| Power when the planted effect equals the target (HRV, sleep, resting HR) | **82.6%–84.9%** simulated vs 82.6%–83.3% predicted |
| 95% interval covers the true effect | 93.7%–96.9% |
| End to end through the synthetic Apple Health XML generator (8 exports, planted 6 ms) | 7 of 8 intervals cover 6 ms |
| False-positive rate with random “not a normal day” marks | 4.1%–4.5% |
| Two or three runs combined: false-positive rate / interval coverage | 4.4%–5.4% / 94.6%–95.6% |
| Second outcome: chance of any false “clear” result, with Holm / without | 4.1%–4.8% / 7.3%–9.1% |

`tests/experiment.validation.test.ts` re-runs 1,000 null experiments and a power study on every `npm test`, and fails if the false-positive rate leaves 3%–7% or power drifts from the prediction. Unit tests cover the analysis code at **96% of statements and 86% of branches** (`npm run test:coverage`, which fails below 85%).

Every number and claim the app shows was checked against its source or its computation; the log, with 18 corrections, is [`docs/FACT-CHECK.md`](docs/FACT-CHECK.md).

## What else is inside

| Section | What it shows |
|---|---|
| **Experiment** | Home, today’s plan, the calendar, results, and the builder (above). |
| **Baseline** | The former dashboard: last 7 days against the 30 before for each metric, and detail pages for sleep, heart (resting HR and HRV), recovery *(WHOOP only)*, training and steps, plus **Patterns** (correlations in your own data with effect sizes, intervals and false-discovery-rate correction, clearly labelled as not causes), a month-in-review story and a summary image. Useful for choosing what to test. |
| **Lab** | ECG lab: load an Apple Watch ECG CSV (or a sample) to see a zoomable trace with detected beats, heart rate, RR, SDNN and RMSSD. No rhythm classification. The beat detector is validated on PhysioNet’s MIT-BIH database (below). |
| **Learn** | N-of-1 trials, and how wearables measure (optical heart rate, wrist sleep staging vs polysomnography, why HRV is noisy, why baselines beat single numbers). Every claim cites an opened source listed in [`SOURCES.md`](SOURCES.md). |
| **Privacy** | What happens to your data, how to check it, and one button that deletes everything. |
| **Design styles** | Five alternative looks, chosen with `?style=<name>` (see below). |

## Design styles

The default look is unchanged. Five complete alternatives can be tried by adding `?style=<name>` before the `#` in the address: `clinical` (Lab report), `editorial` (Weekend magazine), `notebook` (Lab notebook), `calm` (Soft and calm) and `mono` (Terminal). The gallery at `#/styles` previews all of them; [`docs/STYLE-PITCHES.md`](docs/STYLE-PITCHES.md) has screenshots, the accessibility results per style and a ranked recommendation.

## Accessibility

`npm run audit:a11y` runs axe-core (WCAG 2 A/AA rules) and a keyboard focus sweep on every page and experiment state (no data, an experiment in progress, a finished one, every builder step), at desktop and phone sizes in both themes: 128 page states, **no violations**. `--style <name>` runs the same audit in a design style.

Automated browser tests run in Chromium only. [`docs/MANUAL-TESTS.md`](docs/MANUAL-TESTS.md) has step-by-step checks with expected results for Safari on iPhone and Mac.

## Privacy model

- **No server.** Pulse is static files. Your export is read with the browser's File API and parsed in a Web Worker, so it never leaves the page.
- **Stored only on this device.** The parsed summary (daily and nightly values, workouts, ECGs), your experiment plans and your daily check-ins are kept in this browser's IndexedDB (`pulse-local`) so they are still there after a reload. The original export is not kept.
- **No network use of health data, no analytics, no trackers, no external fonts or CDNs.** Fonts are bundled, and the favicon is inline.
- **Works offline and installs as an app.** A service worker caches Pulse's own static files (code, styles, fonts, icons), never your data, so after the first visit the app opens without a connection. In Chrome or Edge use *Install app* in the address bar; on iPhone, *Share → Add to Home Screen*.
- **Downloads only when you ask.** A report image, a calendar file or a result file is made on the device and saved as a download; nothing is shared for you.
- **Delete in one click.** *Privacy → Delete all my data* clears IndexedDB (data, experiments and check-ins) and Pulse's local settings.
- **Verify it yourself.** Open your browser's developer tools → Network, then import a file. You should see no requests carrying your data; once the app has loaded, it only fetches its own `/assets/` files (or none at all, once the service worker has cached them). `tests/network.test.ts` checks this automatically in Chrome. It imports the demo and a zip with the network blocked, then fails on any cross-origin, non-GET, WebSocket or query-string request. It also reloads the page offline to check the installed app opens with no network.
- **Synthetic data only in this repo.** The samples and the in-app demo come from a seeded generator and are labelled synthetic. The only real recordings are de-identified PhysioNet ECGs (MIT-BIH), used for validation.

## Get your data

### Apple Health (iPhone)

1. Open the **Health** app and tap your **profile picture** (top right).
2. Scroll down and tap **Export All Health Data**, then **Export**. This can take several minutes for years of data.
3. Save or AirDrop the resulting **`export.zip`** to the computer where you'll open Pulse.
4. In Pulse, drop `export.zip` onto the page or pick it with **Choose export files**. You don't need to unzip it. Pulse streams the zip and reads `apple_health_export/export.xml` and any Apple Watch ECGs in `electrocardiograms/`. A loose `export.xml` also works.

On a cloud test machine, Chrome turns a 100 MB `export.xml` into charts in about 1.4 s and a 500 MB one in about 6.6 s, with the parser's memory staying under about 70 MB whatever the file size. Phones will be slower. See [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md).

### WHOOP

1. In the WHOOP app, go to **More → App Settings → Data Export** (on Android: **More → Data Export**) and request an export.
2. WHOOP emails you a download link. Download the files: `physiological_cycles.csv`, `sleeps.csv` and `workouts.csv` (Pulse ignores `journal_entries.csv`).
3. In Pulse, drop the CSVs (select them all at once) or the zip they came in.

WHOOP doesn't publish its CSV headers, so Pulse matches columns by keywords. If your export's columns differ, the import still works for every column it can recognise. See [`docs/FORMATS.md`](docs/FORMATS.md) for the details and the sources behind them. WHOOP exports contain no step counts.

Pulse holds one export at a time; importing another replaces it.

## Run it

You need Node.js 20.19+ or 22.12+ (developed on Node 22).

```bash
npm ci
```

```bash
npm run dev
```

Then open the URL Vite prints (by default http://localhost:5173/wearable-explorer/). Choose **See a finished demo experiment** (or the one still in progress) if you don't have an export to hand.

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Unit, parser, statistics, experiment-analysis, validation, style and ECG-validation tests (Vitest). The browser test (zero-network check) runs when `CHROME_PATH` points to Chrome or Chromium; otherwise it is skipped. |
| `npm run test:coverage` | The same tests with v8 coverage of the analysis code (`src/experiment`, `src/stats`, `src/ecg`); fails below 85%. |
| `npm run build` | Type-check and build the static site into `dist/`. |
| `npm run preview` | Serve the built `dist/` locally. |
| `npm run screenshots` | Re-shoot every screen at 1440×900 and 390×844 in both themes into `screenshots/` (needs `CHROME_PATH`). Add `-- --style editorial` for a design style (into `screenshots/styles/`). |
| `npm run audit:a11y` | axe-core accessibility audit plus a keyboard-focus sweep (needs `CHROME_PATH`). |
| `npm run audit:perf` | Bundle size, parse speed for 100 MB and 500 MB synthetic exports, and time to first chart in Chrome; writes `docs/perf/results.md` (needs `CHROME_PATH`). Summary in [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md). |
| `npm run validate:experiment` | Re-run the 1,000-experiment simulations and rewrite `docs/EXPERIMENT-VALIDATION.md` and `src/experiment/validation-summary.json`. |
| `npm run validate:ecg` | Re-run the MIT-BIH validation and rewrite `docs/ECG-VALIDATION.md` (needs the converted records; see that page). |
| `npx tsx scripts/make-synthetic.ts` | Regenerate the synthetic samples in `samples/`. |

### Deploying to GitHub Pages

`.github/workflows/pages.yml` runs the tests, builds, and publishes `dist/` to GitHub Pages on every push to `main`. To turn it on, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The site is then served at `https://<owner>.github.io/<repo>/`. The Vite `base` defaults to `/wearable-explorer/` (`pages-base.ts`); the workflow sets `PULSE_BASE` from the repository name, so a renamed fork works too. Pulse uses hash routes (`#/sleep`), so deep links work on Pages without any rewrite rules.

## ECG beat detection: validation results

Pulse's QRS detector is a TypeScript implementation of the Pan–Tompkins algorithm (Pan & Tompkins 1985). It uses a 5–15 Hz band-pass, a derivative, squaring, 150 ms moving-window integration, dual adaptive thresholds, a 200 ms refractory period, search-back and a T-wave check. It was scored against the reference beat annotations of the **MIT-BIH Arrhythmia Database**, using the standard **150 ms** one-to-one matching window (as PhysioNet's `bxb` does).

| Set | Records | Reference beats | Sensitivity | Positive predictive value |
|---|---:|---:|---:|---:|
| **All 44 non-paced records, VF episodes excluded (EC57 style)** | 44 | 100,733 | **99.70 %** | **99.85 %** |
| Same records, nothing excluded | 44 | 100,733 | 99.70 % | 99.47 % |
| Ectopic-heavy records (106, 119, 200, 203, 208, 213, 221, 223, 233) | 9 | 23,912 | 99.57 % | 99.85 % |

Weak points: aberrated atrial premature beats (68.7 % found) and unclassifiable beats (73.3 %). Most misses are beats much smaller than the beat before them. Per-record results, method, exclusions and how to reproduce are in [`docs/ECG-VALIDATION.md`](docs/ECG-VALIDATION.md). A regression test fails if overall sensitivity or PPV on the bundled fixtures drops below 99.0 %.

These numbers are for a high-quality 360 Hz Holter lead (MLII). A 30-second Apple Watch recording (Lead I, 512 Hz) is a different signal, and this validation says nothing about how well Pulse detects beats on one.

## Data sources and credits

- **MIT-BIH Arrhythmia Database:** Moody GB, Mark RG. *MIT-BIH Arrhythmia Database* (version 1.0.0). PhysioNet (2005). https://doi.org/10.13026/C2F305. Licensed under the Open Data Commons Attribution License v1.0. Original publication: Moody GB, Mark RG. The impact of the MIT-BIH Arrhythmia Database. *IEEE Eng Med Biol* 20(3):45–50 (2001).
- **PhysioNet:** Pollard T, Moody BE, Lehman L, et al. PhysioNet as a global platform for biomedical research. *Nature Health* (2026). https://doi.org/10.1038/s44360-026-00096-z.
- **Pan–Tompkins:** Pan J, Tompkins WJ. A real-time QRS detection algorithm. *IEEE Trans Biomed Eng* 32(3):230–236 (1985).
- Every physiology and accuracy claim in the app cites a source that was opened and checked. The full list, with what each source supports, is in [`SOURCES.md`](SOURCES.md). How the export formats were worked out is in [`docs/FORMATS.md`](docs/FORMATS.md).
- N-of-1 trials: Kravitz, Duan & Braslow (2004), Lillie et al. (2011), Daza (2018) and Wolfe & Ferron (2026); quotes and links in [`SOURCES.md`](SOURCES.md).
- Fonts: Inter, JetBrains Mono and Source Serif 4 (SIL Open Font License), bundled via Fontsource.

## Limitations

- **Not a medical device.** No diagnosis, no rhythm classification, no "normal/abnormal" labels, and no invented health scores. WHOOP's recovery and strain are shown as WHOOP computed them.
- **An experiment answers a question about you, in that period.** You know which plan you are on, so expectations can play a part (this kind of experiment cannot be blinded), and a result may not hold in another season or routine. Only the six built-in habits and four outcomes are offered.
- **Export formats are partly unconfirmed.** Neither Apple nor WHOOP publishes a full file-level schema. WHOOP's CSV column names in particular are reconstructed from third-party sources, so the parser is deliberately tolerant. See [`docs/FORMATS.md`](docs/FORMATS.md).
- **Wearable measurements have known error.** Wrist sleep staging agrees with lab polysomnography only moderately, optical heart rate is less accurate during movement, and Apple's SDNN and WHOOP's RMSSD are different HRV measures. The explainer covers this with sources.
- **Patterns are correlations in one person's data.** They can't show cause and effect (that is what the experiment is for), and questions with too few days are hidden rather than guessed at.
- **ECG validation is on MIT-BIH, not Apple Watch recordings** (see above). The Pan–Tompkins paper itself is paywalled and was not opened. The algorithm stages were confirmed from an open-access description (Agostinelli et al. 2017); see `BLOCKERS.md`.
- **One export at a time**, Apple Health or WHOOP; the two aren't merged.
- **Fitbit and Garmin are not supported.**
- Data lives in one browser on one device. Clearing site data, or using a private window, removes it.
- Tested in recent Chrome. Other modern browsers should work but were not tested.
