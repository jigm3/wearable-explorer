# Fact-check

Checked 2026-12-09 (pivot part 9). Every page's visible text was dumped from the built app with a
headless browser (empty state, the in-progress demo, the finished demo, every Baseline, Lab and
Learn page, all four builder steps) and each factual claim or number was compared with its source:
a document listed in `SOURCES.md` that was opened, Pulse's own code, or Pulse's own validation
(`docs/EXPERIMENT-VALIDATION.md`, `docs/ECG-VALIDATION.md`). Numbers computed from the user's data
(averages, counts, dates) are not listed one by one; their formulas are covered by tests.

**Result:** 18 corrections, listed first. Everything else in the tables matched its source.

## Corrections made

| # | Page | Was | Problem | Now |
|---|---|---|---|---|
| 1 | Builder (lock step), Results (pre-registration) | "an exact randomization test" | With more than 14 pairs the test uses 20,000 random orders (Monte Carlo), not all orders | Says "exact … over every possible order" up to 14 pairs, otherwise "over 20,000 randomly drawn orders"; level taken from the plan's alpha |
| 2 | Builder (design step) | "there is about an 80% chance of a clear result" | Printed the target, not the plan's actual predicted power (e.g. 83%) | Prints the predicted power for the recommended pairs |
| 3 | Builder (design step) | "one day resembles the next (lag-1 autocorrelation 0.00)" | False when autocorrelation is near zero | Two wordings, by whether autocorrelation is at least 0.1 |
| 4 | Results ("Why blocks") | "one day's HRV resembled the next (lag-1 autocorrelation −0.16)" | Same problem for a negative or near-zero value | Two wordings, as above |
| 5 | Results, report PNG | Evidence meter showed "Strong evidence" for every clear result (the demo's p = 0.031) | Overstated: "1 in 30" is moderate evidence | "Strong" only when p < 0.01; "Moderate" between 0.01 and 0.05; "No meaningful difference" is moderate (it rules out large effects, not small ones). Guarded by `tests/experiment.analysis.test.ts` |
| 6 | Results (footer) | "measurements to November 29" | Gave the last habit day, not the last measurement (the next morning) | Adds the outcome lag: "measurements to November 30" |
| 7 | Results (inconclusive verdict) | "any effect is too small to see in 8 pairs" | Overclaims: a real effect can also be missed by chance | "with this much day-to-day noise, 8 pairs were not enough to tell" |
| 8 | Results ("no meaningful difference" verdict) | "this habit change did not move … enough to matter" | Too certain for a 95% interval | "most likely did not" |
| 9 | Results (low-adherence caveat) | "which hides real differences" | Too certain | "which can hide real differences" |
| 10 | Heart page (Apple HRV) | "Apple reports HRV as SDNN from short readings taken at different times" | "Short readings at different times" was not in an opened source | "Apple Watch records HRV automatically and reports it as SDNN" (HealthKit docs) |
| 11 | Heart page (both charts) | "N of 90 days fell outside your usual range…, about what you would expect by chance (~32%)" | Said "about what you would expect" whatever N was | Compares the share with ~32% (the share of a normal distribution outside ±1 SD) and says more, about the same, or fewer; says nothing when fewer than 30 days are compared |
| 12 | Heart page (WHOOP HRV) | "RMSSD measured during sleep" | "During sleep" not in an opened source | "WHOOP reports HRV as RMSSD" |
| 13 | Recovery page | "day strain (0–21)" | WHOOP's developer docs (Cycle page, opened today) give no range | Range removed; recovery "a percentage from 0 to 100" kept (WHOOP Recovery docs: "a percentage between 0 - 100%") |
| 14 | Recovery page (no WHOOP data) | "Resting heart rate and HRV, the main ingredients of such scores" | "Main ingredients" not supported | "which WHOOP lists among the measurements that factor into its recovery score" (WHOOP Recovery docs) |
| 15 | ECG lab | "use your device's own FDA-cleared feature" | No opened source mentions FDA clearance | "your device's own ECG feature" |
| 16 | ECG lab (accuracy) | 99.70% / 99.85% without the exclusion | The 99.85% excludes ventricular flutter/fibrillation episodes (EC57 style); with nothing excluded it is 99.47% | Sentence now says the episodes are left out, as EC57 does |
| 17 | How wearables measure | "A clinical ECG instead records the heart's electrical activity through electrodes." | Uncited | Removed |
| 18 | How wearables measure | "The gold standard … at several scalp sites plus … chin-muscle activity … trained scorers"; "±8 to ±92 ms"; "In two years of wrist-tracker data" | Details beyond the opened sources; rounding | "lab reference method … EEG at six sites plus EOG, EMG and ECG" (Chinoy 2021); "±7.6 to ±92 ms" (Miller 2022); "In wrist-tracker data from 92,457 adults" (Quer 2020) |

Also fixed while reading: "Sats were your most active day" now names the weekday in full; the
Patterns page said its intervals were "if anything, a little too narrow", but the simulation shows a
day-level test gives 18% false alarms with modest autocorrelation, so it now says they are too narrow
"sometimes by a lot"; the Privacy page now points to "the Learn pages" (there are two with source links).

## Experiments on yourself (`#/trials`)

| Claim | Source | Status |
|---|---|---|
| "Clinical trials provide good estimates of average effects. But averages do not apply to everyone." | Kravitz 2004 (quote) | ✓ |
| The same treatment can produce different results in different people | Kravitz 2004 ("HTE is present when…") | ✓ |
| Individual treatment effects cannot be estimated in parallel-group trials | Kravitz 2004 (quote) | ✓ |
| An n-of-1 trial treats one person as the whole study; aims to find what works best for that individual | Lillie 2011 ("sole unit of observation", "optimal or best intervention for an individual patient") | ✓ |
| Suits chronic conditions with easily measurable end points | Lillie 2011 (quote) | ✓ |
| Other factors "likely confounded the exposure-outcome relationships" in a self-tracking case study | Daza 2018 (quote) | ✓ |
| Randomization makes the comparison fair on average and lets an n-of-1 study estimate an effect | Daza 2018 ("ignorability is implied if the treatment is randomized"; "rely on randomization to enable estimation of an ATE") | ✓ (plain-language paraphrase) |
| Looking back can suggest relationships to test in a randomized n-of-1 trial | Daza 2018 (abstract, quote) | ✓ |
| Classic designs use randomization, washout and crossover; order randomized; washout combats carry-over | Lillie 2011 (quotes) | ✓ |
| Repeated measurements are correlated; ignoring it leads to wrong conclusions | Lillie 2011 ("serial correlation", "erroneous inferences owing to dependencies") | ✓ |
| t-tests and OLS give inflated false-alarm rates on positively autocorrelated data | Wolfe & Ferron 2026 (quotes) | ✓ |
| Randomization tests control the false-alarm rate with or without autocorrelation, in randomized designs | Wolfe & Ferron 2026 (quote) | ✓ |
| Randomization tests assume researchers do not respond to their data | Wolfe & Ferron 2026 (quote) | ✓ |
| Blinding is arguably essential | Lillie 2011 (quote) | ✓ |
| 4% / 18% false alarms; 83% power vs 83% predicted | `src/experiment/validation-summary.json` (1,000 runs per scenario), shown live | ✓ matches docs/EXPERIMENT-VALIDATION.md |
| Blocks of 3–7 days, coin flip at lock time, washout at the start of each block, next-morning outcome | `src/experiment/design.ts`, `protocol.ts`, `analysis.ts` | ✓ |

## Experiment pages (Home, Builder, Plan, Results, report PNG)

| Claim | Source | Status |
|---|---|---|
| Six everyday habits; outcomes sleep duration, HRV, resting heart rate, WHOOP recovery | `src/experiment/templates.ts` | ✓ |
| No medication, supplement, diet, fasting or weight experiments; no free-text habits | `templates.ts`; `tests/experiment.templates.test.ts` guards both | ✓ |
| "6 pairs is the minimum: with fewer, no result could ever be clear" | 5 pairs: smallest exact two-sided p = 2/32 = 0.0625 > 0.05 (`tests/experiment.analysis.test.ts`) | ✓ |
| Blocks with fewer than half their analyzed days measured are dropped ("at least 3 measured days" for 7-day blocks with 1 washout) | `defaultAnalysisPlan`: ceil(6/2) = 3 | ✓ |
| One-week blocks give every block the same weekday mix | All blocks start on the same weekday by construction | ✓ |
| Duration estimate ("about N weeks", predicted power) | AR(1) block-mean variance and a shifted-t power formula (`design.ts`); simulated power within about 6 points of predicted (docs/EXPERIMENT-VALIDATION.md §2) | ✓ |
| "a gap this large would come up by chance about 1 in 30 times" | Two-sided randomization p = 0.031 → 1/0.031 ≈ 32, rounded by `oneIn` | ✓ |
| "the bars show … all 256 possible orders" | 2^8 for 8 pairs | ✓ |
| Lock time, fingerprint, "Protocol unchanged since locking" | SHA-256 of canonical JSON, re-verified on every render (`protocol.ts`, `tests/experiment.protocol.test.ts`) | ✓ |
| Results sealed until the morning after the last plan day | `resultsOpenOn` = last plan day + outcome lag | ✓ |
| Adherence figures (83%, 82% / 84%, 106 answered) | Demo check-ins (88% planned stuck rate, 5% unanswered, which count as not confirmed) | ✓ |
| Demo planted effect +6 ms; main estimate +3.9 ms (95% CI +0.4 to +7.5); stuck-days-only +5.3 ms | `src/experiment/demo.ts`; the interval for stuck days contains 6; ITT is diluted by adherence and missing check-ins (`tests/experiment.demo.test.ts`) | ✓ |
| Check-ins and plans stored only in this browser | IndexedDB stores `experiments`, `checkins` (`src/store/db.ts`); `tests/network.test.ts` shows no cross-origin requests | ✓ |

## Baseline, Lab, Privacy, Import

| Claim | Source | Status |
|---|---|---|
| Night dates are the morning you woke up | `appleHealth.ts` night key (start + 12 h) | ✓ |
| Sleep stages: several cycles a night, longer deep early, longer REM late | NINDS Brain Basics | ✓ |
| Consumer stages from movement and heart rate; agree with lab staging far less well than sleep/wake | Chinoy 2021; Miller 2022 (86–89% vs 50–65%) | ✓ |
| Apple Watch estimates resting HR from sedentary readings | HealthKit `restingHeartRate` docs | ✓ |
| Apple HRV is SDNN; WHOOP's is RMSSD; not comparable | HealthKit docs; WHOOP Recovery docs (`hrv_rmssd_milli`); Shaffer & Ginsberg 2017 | ✓ |
| ~32% of days outside ±1 SD by chance | Normal distribution: P(|Z| > 1) = 0.317 | ✓ (wording now depends on the actual share) |
| WHOOP recovery is a percentage from 0 to 100, WHOOP's own calculation | WHOOP Recovery docs (re-opened 2026-12-09) | ✓ |
| VO₂ max is a sub-maximal estimate from outdoor walks, runs and hikes | HealthKit `vo2Max` docs | ✓ |
| Steps: each hour counts the larger of phone and watch | `dedupHourly` in `appleHealth.ts` | ✓ |
| Workouts logged by two apps at once counted once | Overlap > 50% rule in `appleHealth.ts` | ✓ |
| ECG: Lead I, 512 Hz, 30 s; CSV per recording in `electrocardiograms/` | Apple ECG IFU; dataset card; AI Health Export guide | ✓ |
| ECG detector 99.70% sensitivity / 99.85% PPV on 44 records, 100,733 beats, 150 ms window | docs/ECG-VALIDATION.md (EC57-style row) | ✓ (exclusion now stated) |
| ECG lab does not detect atrial fibrillation or other conditions | Pulse's code does no rhythm classification | ✓ |
| No server, analytics, third-party scripts, fonts or CDNs; nothing uploaded | `tests/network.test.ts` (real browser, zero cross-origin requests, demo + zip import + every page) | ✓ |
| F12 / ⌘⌥I opens developer tools | Browser documentation (general knowledge, not a health claim) | ✓ |

## How wearables measure (`#/learn`)

Checked line by line against the notes in `SOURCES.md` (task 5). Corrections 17–18 above; all other
statements (PPG, error sources and the skin-tone finding, ~30% higher error during activity, sleep
sensitivity ≥ 0.93 and specificity 0.18–0.54, 86–89% and 50–65% agreement, timing and duration valid,
worse on disrupted nights, HRV definitions and context, 92,457 adults, 40–109 bpm, 20% with a
≥ 10 bpm week, "HRV fingerprint") match their sources.

## Claims added after the fact-check (E1–E10)

Each new claim, checked when it was written.

| Claim | Where | Source | Status |
|---|---|---|---|
| "Apple’s daily resting heart rate is estimated from inactive readings throughout the day" | Builder, “Measured overnight” note | HealthKit `restingHeartRate`: "the system estimates the resting heart rate by analyzing sedentary heart rate samples throughout the day" (SOURCES.md, E1) | ✓ |
| "Apple Watch records HRV automatically, and how often depends on how still you are" | Builder, “Measured overnight” note | HealthKit `heartRateVariabilitySDNN`: "The system automatically records samples on Apple Watch"; Apple Support 120277: "HRV is sampled while you're still, so the number of measurements … will vary according to your activity level" | ✓ |
| Overnight value = mean of samples between sleep onset and wake; fallback to the daily value below 1 HRV or 10 heart-rate samples | Builder, Results | `src/experiment/design.ts` (`MIN_OVERNIGHT_*`), `tests/experiment.overnight.test.ts` | ✓ computed |
| Code comment in `design.ts` cited "AHRQ user's guide, chapter 4" | (code only) | AHRQ could not be opened (BLOCKERS.md) | Corrected: now points to the opened n-of-1 sources |
| "Your plan leaves out a marked day and the day after" / "unless that would leave out more than 15% of days" | Today card, Plan day detail, builder lock step, Results “Days that were not normal” | `EXCLUSION_RULE` in `src/experiment/protocol.ts`, applied in `analysis.ts` `dayValues`/`analyze`; `tests/experiment.exclusion.test.ts` | ✓ computed |
| Leaving marked days out keeps the false-positive rate near 5% | Results card (implied), docs/EXPERIMENT-VALIDATION.md §6 | 1,000-run simulations, `scripts/validate-experiment.ts` | ✓ computed |
| "If the habit itself caused those days, leaving them out hides its effect" | Results caveat when marks are imbalanced | Reasoning about the design (an outcome-related exclusion); stated as a possibility, not a finding | ✓ (no source needed) |
| "Each run counts in proportion to how precise it was (inverse-variance weighting); the p-value re-flips every pair's coin in every run at once" | Results, “All runs of this question” | `src/experiment/combine.ts`; `tests/experiment.combine.test.ts` (one run reproduces the single-run test exactly) | ✓ computed |
| "The runs disagree by more than chance would usually explain" | Results, when Cochran's Q p < 0.10 | docs/EXPERIMENT-VALIDATION.md §7 (false-alarm rate 10–15% stated there) | ✓ computed |
| "Checking two outcomes raises the bar for each (a Holm correction…), which makes the plan a little longer" | Builder, outcome step | Holm step-down in `analysis.ts` (`holm`); duration sized at α = 0.025 (`estimateDuration`); docs/EXPERIMENT-VALIDATION.md §8 | ✓ computed |
| "p-value, corrected for 2 outcomes" / "On its own this difference would have counted as clear…" | Results verdict, second-outcome card, caveats | `tests/experiment.secondary.test.ts` | ✓ computed |
| "How long it would take, with your data": per-outcome durations | Experiment intro, builder step 1 | `src/experiment/commitment.ts` (same `estimateDuration` as the builder); `tests/experiment.commitment.test.ts` | ✓ computed |
| Apple export steps (Health app → profile picture → Export All Health Data → Export) and WHOOP's (More → App Settings → Data Export) | Sealed results page | SOURCES.md, "Export formats (task 1)": Dray 2021; Eriksson 2026 | ✓ |

## Not checked against a primary source

- The AHRQ n-of-1 user's guide and the CENT 2015 reporting guideline could not be opened (BLOCKERS.md), so the app cites neither.
- Pan & Tompkins (1985) constants: see BLOCKERS.md and docs/ECG-VALIDATION.md.
