# Pulse: a private explorer for your wearable data

Pulse turns an **Apple Health** or **WHOOP** data export into a calm dashboard. It covers sleep, resting heart rate, HRV, training, steps and WHOOP recovery, each compared with your own recent baseline. It also has an honest "Patterns" view, an explainer on how wearables measure things, and an ECG lab with a beat detector validated against PhysioNet's MIT-BIH Arrhythmia Database.

Everything runs in your browser. Your export is parsed on your device and stored only in this browser's IndexedDB. Nothing is uploaded.

> **Pulse is not a medical device.** It describes your data; it does not diagnose, classify heart rhythms or give medical advice. If something about your health worries you, talk to a clinician.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dashboard-desktop-dark.png">
  <img alt="Pulse overview: six cards (sleep, sleep consistency, resting heart rate, HRV, training, steps), each with a 7-day value, the change against the 30-day baseline and a sparkline, plus last night's sleep stages. Synthetic demo data." src="screenshots/dashboard-desktop-light.png">
</picture>

<sub>Synthetic demo data. More screenshots, at 1440×900 and 390×844 in both themes, are in [`screenshots/`](screenshots/).</sub>

## What's inside

| View | What it shows |
|---|---|
| **Overview** | Last 7 days against the 30 days before, per metric, with a sparkline and last night's hypnogram. |
| **Sleep** | Duration per night, stages per night (hypnogram), bedtime and wake drift, weekday vs weekend. |
| **Heart** | Resting heart rate and HRV with 7- and 30-day rolling baselines and a personal normal band. Apple reports HRV as SDNN and WHOOP as RMSSD; Pulse never mixes the two. |
| **Recovery** *(WHOOP only)* | WHOOP's recovery score and weekly strain, shown as exported and not recomputed. |
| **Month in review** | A short animated story of one month against the month before, with plain-word comparisons. |
| **Summary image** | A PNG of up to six Overview metrics, drawn in the browser and saved to your device. |
| **Training** | A calendar heatmap, weekly workout minutes (partial weeks marked and left out of averages), time by activity, and VO₂ max estimates. |
| **Steps** | Daily steps with a baseline. Duplicate iPhone and Apple Watch samples are counted once. |
| **Patterns** | A fixed set of questions about your own data, e.g. "Do late workouts go with shorter sleep?" Each answer has an effect size, a 95 % confidence interval, the number of days compared, a false-discovery-rate correction, and wording that matches the strength of the evidence. These are correlations in one person's data, not causes. |
| **How wearables measure** | A cited explainer on optical heart rate (PPG), wrist sleep staging vs polysomnography, why HRV is noisy, and why baselines beat single numbers. |
| **ECG lab** | Load an Apple Watch ECG CSV (or a sample) to see a zoomable trace with detected beats, heart rate, mean RR, SDNN and RMSSD. No rhythm classification. |
| **Privacy** | What happens to your data, how to check it, and one button that deletes everything. |

## Privacy model

- **No server.** Pulse is static files. Your export is read with the browser's File API and parsed in a Web Worker, so it never leaves the page.
- **Stored only on this device.** The parsed summary (daily and nightly values, workouts, ECGs) is kept in this browser's IndexedDB (`pulse-local`) so it is still there after a reload. The original export is not kept.
- **No network use of health data, no analytics, no trackers, no external fonts or CDNs.** Fonts are bundled, and the favicon is inline.
- **Works offline and installs as an app.** A service worker caches Pulse's own static files (code, styles, fonts, icons), never your data, so after the first visit the app opens without a connection. In Chrome or Edge use *Install app* in the address bar; on iPhone, *Share → Add to Home Screen*.
- **Delete in one click.** *Privacy → Delete all my data* clears IndexedDB and Pulse's local settings.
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

Then open the URL Vite prints (by default http://localhost:5173/wearable-explorer/). Choose **Try it with synthetic demo data** if you don't have an export to hand.

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Unit, parser, statistics and ECG-validation tests (Vitest). The browser test (zero-network check) runs when `CHROME_PATH` points to Chrome or Chromium; otherwise it is skipped. |
| `npm run build` | Type-check and build the static site into `dist/`. |
| `npm run preview` | Serve the built `dist/` locally. |
| `npm run screenshots` | Re-shoot every screen at 1440×900 and 390×844 in both themes into `screenshots/` (needs `CHROME_PATH`). |
| `npm run audit:a11y` | axe-core accessibility audit plus a keyboard-focus sweep (needs `CHROME_PATH`). |
| `npm run audit:perf` | Bundle size, parse speed for 100 MB and 500 MB synthetic exports, and time to first chart in Chrome; writes `docs/perf/results.md` (needs `CHROME_PATH`). Summary in [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md). |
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
- Fonts: Inter and JetBrains Mono (SIL Open Font License), bundled via Fontsource.

## Limitations

- **Not a medical device.** No diagnosis, no rhythm classification, no "normal/abnormal" labels, and no invented health scores. WHOOP's recovery and strain are shown as WHOOP computed them.
- **Export formats are partly unconfirmed.** Neither Apple nor WHOOP publishes a full file-level schema. WHOOP's CSV column names in particular are reconstructed from third-party sources, so the parser is deliberately tolerant. See [`docs/FORMATS.md`](docs/FORMATS.md).
- **Wearable measurements have known error.** Wrist sleep staging agrees with lab polysomnography only moderately, optical heart rate is less accurate during movement, and Apple's SDNN and WHOOP's RMSSD are different HRV measures. The explainer covers this with sources.
- **Patterns are correlations in one person's data.** They can't show cause and effect, and questions with too few days are hidden rather than guessed at.
- **ECG validation is on MIT-BIH, not Apple Watch recordings** (see above). The Pan–Tompkins paper itself is paywalled and was not opened. The algorithm stages were confirmed from an open-access description (Agostinelli et al. 2017); see `BLOCKERS.md`.
- **One export at a time**, Apple Health or WHOOP; the two aren't merged.
- **Fitbit and Garmin are not supported.**
- Data lives in one browser on one device. Clearing site data, or using a private window, removes it.
- Tested in recent Chrome. Other modern browsers should work but were not tested.
