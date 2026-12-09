# Export formats

What Pulse reads, what it assumes, and how confident each assumption is. Neither Apple nor WHOOP publishes a full file-level schema for these exports, so every importer is deliberately tolerant and every unconfirmed detail is marked **unconfirmed**. Sources are listed at the end of each section and in `SOURCES.md`.

## Apple Health (`export.zip`)

Created in the iPhone Health app: profile picture → **Export All Health Data**. The zip contains a folder `apple_health_export/` with:

| File | What it is | Pulse uses it |
|---|---|---|
| `export.xml` | Every HealthKit sample, as XML elements. Commonly 100 MB–1 GB+. | Yes (streamed) |
| `export_cda.xml` | Clinical Document Architecture records from connected providers | No |
| `electrocardiograms/*.csv` | One CSV per Apple Watch ECG recording | Yes (ECG lab) |
| `workout-routes/*.gpx` | GPS tracks of outdoor workouts | No |

### `export.xml` structure

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [ ...internal DTD subset... ]>
<HealthData locale="en_US">
 <ExportDate value="2026-11-30 09:00:00 -0500"/>
 <Me HKCharacteristicTypeIdentifierDateOfBirth="..." .../>
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="..." sourceVersion="..." device="..."
         unit="count" creationDate="..." startDate="2026-11-01 08:00:00 -0500" endDate="..." value="523"/>
 <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" ... unit="ms" value="48.2">
  <HeartRateVariabilityMetadataList>
   <InstantaneousBeatsPerMinute bpm="62" time="..."/>
  </HeartRateVariabilityMetadataList>
 </Record>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="42.1" durationUnit="min"
          sourceName="..." startDate="..." endDate="...">
  <MetadataEntry key="HKIndoorWorkout" value="0"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="412" unit="Cal" .../>
  <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="148" minimum="..." maximum="171" unit="count/min" .../>
 </Workout>
</HealthData>
```

- **Confirmed** (opened sources): a single `HealthData` root; `Record` elements with `type`, `sourceName`, `unit`, `creationDate`, `startDate`, `endDate`, `value` (example record shown verbatim in the rostrum.blog walkthrough); `Workout` and `Correlation` elements; `WorkoutStatistics` as a child of `Workout` (Apple Developer Forums thread 714063 and an Apple Support Communities thread about the DTD not listing it); dates in the form `YYYY-MM-DD HH:MM:SS ±HHMM`; files commonly hundreds of MB.
- **Unconfirmed / handled tolerantly:** the exact attribute list of `Workout` (Pulse reads `duration` + `durationUnit` if present, otherwise end − start; energy from `totalEnergyBurned` *or* a `WorkoutStatistics` child); whether older exports use numeric sleep values (Pulse accepts `0/1/2` as in-bed/asleep/awake as well as the named values). The `WorkoutStatistics` element is reported to sometimes carry two `startDate` attributes (forum thread 714063); Pulse does not depend on its dates.
- The tokenizer accepts the internal DTD subset, comments, entity-escaped attribute values (the `device` attribute contains `&lt;&lt;HKDevice...&gt;`) and `>` inside quoted values.

### Record types Pulse reads

| `type` | Unit | Meaning (Apple Developer documentation) | Pulse field |
|---|---|---|---|
| `HKQuantityTypeIdentifierStepCount` | count | Steps, cumulative | `steps` (daily, de-duplicated) |
| `HKQuantityTypeIdentifierActiveEnergyBurned` | Cal (= kcal) or kJ | Active energy, cumulative | `activeEnergyKcal` |
| `HKQuantityTypeIdentifierHeartRate` | count/min | Heart-rate samples | `hrAvg`, `hrMin`, `hrMax` |
| `HKQuantityTypeIdentifierRestingHeartRate` | count/min | An *estimate* of the lowest heart rate at rest, computed from sedentary samples during the day; earlier samples may be replaced by better estimates | `restingHr` |
| `HKQuantityTypeIdentifierHeartRateVariabilitySDNN` | ms | HRV as **SDNN**: the standard deviation of beat-to-beat (RR) intervals between normal beats; recorded automatically by Apple Watch | `hrv` (method `sdnn`) |
| `HKQuantityTypeIdentifierVO2Max` | mL/(kg·min) | Estimated from heart-rate response during outdoor walks, runs or hikes; sub-maximal prediction; range 14–60 | `vo2max` |
| `HKCategoryTypeIdentifierSleepAnalysis` | – | Sleep category samples (below) | `nights` |

### Sleep analysis values

From Apple's `HKCategoryValueSleepAnalysis` documentation: one set of samples tracks time **in bed**; a second, more detailed set partitions it into **awake**, **asleepCore**, **asleepDeep** and **asleepREM** (plus **asleepUnspecified** and the deprecated **asleep**). Detailed samples overlap the in-bed sample but not each other, and Apple Watch only writes awake samples that fall *between* two sleep samples. `asleepCore` corresponds to AASM stage N2 and also includes N1.

| Value in `export.xml` | Pulse stage |
|---|---|
| `HKCategoryValueSleepAnalysisInBed` | in-bed window |
| `HKCategoryValueSleepAnalysisAsleepCore` | `light` (shown as "Core / light") |
| `HKCategoryValueSleepAnalysisAsleepDeep` | `deep` |
| `HKCategoryValueSleepAnalysisAsleepREM` | `rem` |
| `HKCategoryValueSleepAnalysisAwake` | `awake` |
| `HKCategoryValueSleepAnalysisAsleepUnspecified`, `...Asleep` | `unspecified` |

### Day and night keys

- A **day** is the local calendar date written in the timestamp (the device's time zone at recording), so travel does not shift data onto the wrong day.
- A **night** is keyed by the morning you woke: a sleep sample starting at or after local noon belongs to the next date; one starting before noon belongs to the same date.

### <a id="duplicates"></a>Duplicate sources: the rules (tested in `tests/importers.test.ts`)

1. **Cumulative quantities (steps, active energy):** sum records within each (local hour, source); within each hour keep the **largest** source; sum the hours. An iPhone and an Apple Watch counting the same walk therefore count once, while an hour where only the phone was carried (watch charging) still counts.
2. **Discrete quantities (heart rate, resting HR, HRV, VO2 max):** average all samples of the day across sources (duplicates of the same measurement do not move a mean much).
3. **Sleep:** per night, stages come from the **single source with the most asleep minutes** (normally the watch); the in-bed window is the union of all sources' in-bed samples, widened to cover the stages.
4. **Workouts:** two workouts from different sources overlapping by more than 50 % of the shorter one are one workout; the longer is kept.

### `electrocardiograms/*.csv`

```
Name,<name>
Date of Birth,<date>
Recorded Date,2026-11-20 08:14:02 -0500
Classification,<Apple's classification>
Symptoms,<...>
Software Version,<...>
Device,<...>
Sample Rate,512 hertz

Lead,Lead I
Unit,µV

-12.345
...one sample per line...
```

- **Confirmed:** key,value metadata lines, then blank lines, then `Lead` and `Unit` lines, then one value per line (observed in the `m-jeu/ammit` exploration notebook, whose file had six metadata rows, two blank rows, lead and unit rows, then samples). Single lead, microvolts, 512 Hz, 30-second recordings (Hugging Face dataset card for ten Apple Watch ECG exports; AI Health Export guide: "one CSV per ECG reading", 30 s).
- **Localization (confirmed by the notebook):** labels are translated (Dutch: `Meetfrequentie`, `Afleiding`, `Eenheid`) and with a decimal comma the sample rate appeared as `511,023 hertz`, split across two CSV cells. Pulse matches labels in several languages and rejoins split decimals.
- **Unconfirmed:** the exact English labels and line order. Pulse finds the sample rate by keyword and treats the first purely numeric line as the start of the samples; if no rate is found it assumes 512 Hz and says so.

Apple's ECG app Instructions for Use describe the recording as "similar to a Lead I ECG" (Apple, ECG app IFU 2.0). Pulse never shows Apple's classification as its own and does not classify rhythms.

### Apple sources opened (2026-12-09)

- Apple Developer Documentation (via the documentation JSON at `developer.apple.com/tutorials/data/documentation/healthkit/...`): `HKCategoryValueSleepAnalysis`, `HKCategoryValueSleepAnalysis.asleepCore`, `heartRateVariabilitySDNN`, `restingHeartRate`, `vo2Max`.
- Matt Dray, "Apple Health export with {xml2}", rostrum.blog, 2021-03-23 — export steps, `export.xml`/`export_cda.xml`, verbatim `Record` example and list of types.
- Apple Developer Forums thread 714063 ("xml file export duplicate entries, endDate is named startDate") — `WorkoutStatistics` in `Workout`.
- AI Health Export, "Apple Health Export XML: Format, File Size..." guide — zip contents, `electrocardiograms/` one CSV per reading, schema undocumented and changes between iOS versions.
- `m-jeu/ammit` exploration notebook (GitHub) — ECG CSV line layout and localization.
- Hugging Face dataset card `geronimobasso/apple-watch-ecg-export-data` — 512 Hz, Lead I, µV, 30 s.

## WHOOP data export

Requested in the WHOOP app (iOS: More → App Settings → Data Export; Android: More → Data Export); WHOOP emails a link to several CSV files. **Confirmed** file set: `physiological_cycles.csv`, `sleeps.csv`, `workouts.csv`, `journal_entries.csv` (a WHOOP Community post by a user who searched all four, and the gneta.app guide, which quotes WHOOP's support article). WHOOP organizes data by **physiological cycles** (sleep to sleep), not calendar days (WHOOP's own "access your WHOOP data" article). The export holds daily/per-sleep/per-workout summaries, not beat-to-beat data, and **no step counts**.

WHOOP's API documentation (`developer.whoop.com`, Recovery) shows recovery fields `recovery_score`, `resting_heart_rate`, `hrv_rmssd_milli`, `spo2_percentage`, `skin_temp_celsius`: WHOOP's HRV is **RMSSD**, Apple's is **SDNN**, so Pulse never mixes the two on one axis.

### Column names: **unconfirmed**

WHOOP does not publish the CSV headers. The headers below are Pulse's best reconstruction: the `sleeps.csv` column *order and meaning* match a third-party parser (GitHub gist `mimoo/3fc9c9d6...`, which maps 18 columns: cycle start/end/timezone, sleep onset, wake onset, sleep performance, respiratory rate, asleep, in bed, light, deep (SWS), REM, awake, sleep need, sleep debt, efficiency, consistency, nap); the exact strings and the cycles/workouts columns are not confirmed by any official source. That is why the importer matches columns by **keywords** (case-insensitive, punctuation-insensitive, any order) — see `CYCLE_FIELDS` and `WORKOUT_FIELDS` in `src/parsers/whoop.ts`:

| Pulse field | Matches a header containing |
|---|---|
| recovery | `recovery` |
| resting HR | `resting heart rate`, `resting hr`, starts with `rhr` |
| HRV (RMSSD) | `heart rate variability`, starts with `hrv` |
| day strain | `day strain`, starts with `strain` |
| energy | `energy burned`, `calories`, `kilojoule` (kJ converted to kcal) |
| sleep onset / wake | `sleep onset` / `wake onset` (or `sleep start` / `sleep end`) |
| stage minutes | `light sleep`, `deep`/`sws`, `rem`, `awake duration` |
| nap flag | `nap` (naps are excluded from nights) |
| workout start / end | `workout start` / `workout end` (not the cycle columns) |
| activity | `activity name`, `sport` |

Headers Pulse's synthetic generator writes (`WHOOP_HEADERS` in `src/synthetic/generator.ts`):

- `physiological_cycles.csv`: Cycle start time, Cycle end time, Cycle timezone, Recovery score %, Resting heart rate (bpm), Heart rate variability (ms), Skin temp (celsius), Blood oxygen %, Day Strain, Energy burned (cal), Max HR (bpm), Average HR (bpm), Sleep onset, Wake onset, Sleep performance %, Respiratory rate (rpm), Asleep duration (min), In bed duration (min), Light sleep duration (min), Deep (SWS) duration (min), REM duration (min), Awake duration (min), Sleep need (min), Sleep debt (min), Sleep efficiency %, Sleep consistency %
- `sleeps.csv`: Cycle start time, Cycle end time, Cycle timezone, Sleep onset, Wake onset, Sleep performance %, Respiratory rate (rpm), Asleep duration (min), In bed duration (min), Light sleep duration (min), Deep (SWS) duration (min), REM duration (min), Awake duration (min), Sleep need (min), Sleep debt (min), Sleep efficiency %, Sleep consistency %, Nap
- `workouts.csv`: Cycle start time, Cycle end time, Cycle timezone, Workout start time, Workout end time, Duration (min), Activity name, Activity Strain, Energy burned (cal), Max HR (bpm), Average HR (bpm), HR Zone 1–5 %, GPS enabled

Times are read as local wall-clock times; a `Cycle timezone` value like `UTC-05:00` is used to compute absolute times when present. A WHOOP **day** is the local date of the wake onset (recovery describes that morning).

### WHOOP sources opened (2026-12-09)

- WHOOP, "Access your WHOOP data with new integrations & data export options" (whoop.com/thelocker) — cycles rather than calendar days.
- WHOOP Developer docs, "Recovery" (developer.whoop.com/docs/developing/user-data/recovery) — `hrv_rmssd_milli`, recovery score 0–100.
- J. Eriksson, "How to Export Your Whoop Data — and What Whoop Leaves Out", gneta.app, 2026 — export steps, four CSVs, contents per file, no raw data.
- WHOOP Community, "Expose step count in the Developer API and the data export" — file names; steps not exported.
- GitHub gist `mimoo/3fc9c9d6b49d358590ab76cb3d3188fc` — `sleeps.csv` column order.

## Synthetic data

Everything in `samples/` and the in-app demo is produced by `src/synthetic/generator.ts` (driven by `scripts/make-synthetic.ts`) from a fixed seed. Each file is labeled: an XML comment and `Synthetic ...` source names in `export.xml`, a `# SYNTHETIC DATA ...` first line in each CSV (Pulse skips `#` lines), and "Synthetic Persona (not a real person)" in ECG files. `samples/ground-truth.json` holds the values the tests check against. The generator plants known effects (late workouts → later sleep and lower HRV; longer weekend sleep; irregular-bedtime weeks → higher resting HR; and a deliberate *null*: no weekend effect on resting HR), listed in `PLANTED`.

## Pulse result file (`pulse-result-….json`, written by Pulse)

An experiment's report can save one JSON file, only when the person asks (E9). It is made in the browser (`src/experiment/resultFile.ts`) and never uploaded.

| Field | Contents |
|---|---|
| `format`, `version` | `"pulse-result"`, `1` |
| `exportedAt` | when the file was saved (ISO time) |
| `analyzedOn` | the local date the analysis treated as "today", so the check re-runs it exactly |
| `experiment` | `id`, the locked `protocol`, `registeredAt`, `fingerprint` (SHA-256 of the canonical JSON of `{protocol, registeredAt}`), and `endedEarlyAt` / `demo` when set |
| `checkins` | one entry per check-in: `date`, and `stuck` / `unusual` when given |
| `values.primary` | `{ "YYYY-MM-DD": number }`: the outcome value the analysis read for each plan day that had one (washout days included; the analysis skips them) |
| `values.secondary` | the same for the second outcome, when the plan has one |
| `result` | the verdict, the main test (estimate, 95% interval, p, pairs), the per-protocol result, the second outcome's result and the exclusion summary |

The "Check a result file" page (`#/verify`) checks four things: that the file has this shape and a valid plan; that the plan hashes to its fingerprint; that `registeredAt` is before the first plan day; and that running the same analysis on `values` and `checkins` gives the same `result` (numbers to a relative tolerance of 10⁻⁹). It cannot show that the values came from a wearable.
