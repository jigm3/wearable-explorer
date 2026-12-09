# Sources

Every factual claim about physiology, wearable accuracy, data formats or datasets cites a source listed here that was actually opened. Each entry notes when it was opened and what it supports.

## Datasets

- **MIT-BIH Arrhythmia Database.** Moody, G., & Mark, R. (2005). *MIT-BIH Arrhythmia Database* (version 1.0.0). PhysioNet. RRID:SCR_007345. https://doi.org/10.13026/C2F305. Licensed under the Open Data Commons Attribution License v1.0. Page opened 2026-12-09: https://physionet.org/content/mitdb/1.0.0/ (source of the citation text, license and version). Used for ECG beat-detection validation (task 6).
- **Original publication requested by PhysioNet for the database:** Moody GB, Mark RG. The impact of the MIT-BIH Arrhythmia Database. *IEEE Eng in Med and Biol* 20(3):45–50 (May–June 2001). PMID: 11446209. (Citation text taken from the PhysioNet page above; the paper itself not yet opened.)
- **Standard PhysioNet citation requested on the same page:** Pollard, T., Moody, B. E., Lehman, L., Gow, B., Fernandes, C., Xie, C., Johnson, A., Mark, R. G., & Heldt, T. (2026). PhysioNet as a global platform for biomedical research. *Nature Health*. https://doi.org/10.1038/s44360-026-00096-z. (Citation text taken from the PhysioNet page above.)

## Export formats (task 1, opened 2026-12-09; details in docs/FORMATS.md)

- Apple Developer Documentation, HealthKit: `HKCategoryValueSleepAnalysis` and `.asleepCore`, `heartRateVariabilitySDNN`, `restingHeartRate`, `vo2Max`. Read via https://developer.apple.com/tutorials/data/documentation/healthkit/hkcategoryvaluesleepanalysis.json (and sibling paths). Supports: sleep value meanings (core = AASM N2 incl. N1; watch writes awake only between sleep samples), HRV is SDNN, resting HR is an estimate from sedentary samples and can be replaced, VO2 max is a sub-maximal estimate from outdoor walks/runs/hikes, range 14–60.
- Apple, *ECG App Instructions for Use* (v2.0, en_US). https://www.apple.com/legal/ifu/ecg/2-0/ecg-ifu-2-0-en_US.pdf. Supports: single-channel ECG "similar to a Lead I ECG"; informational use only, not intended to replace diagnosis; not for people under 22.
- M. Dray, "Apple Health export with {xml2}", rostrum.blog, 2021-03-23. https://main--rostrum-blog.netlify.app/posts/2021-03-23-xml-health/. Supports: export steps, zip contents, `Record` example.
- Apple Developer Forums thread 714063. https://developer.apple.com/forums/thread/714063. Supports: `WorkoutStatistics` inside `Workout`, duplicate `startDate` quirk.
- AI Health Export, "Apple Health Export XML" guide. https://www.aihealthexport.com/guides/apple-health-xml-format. Supports: zip layout, `electrocardiograms/` one CSV per 30 s recording, schema undocumented.
- M. de Jeu, *Ammit* exploration notebook. https://github.com/m-jeu/ammit (exploration.ipynb). Supports: ECG CSV line layout; localized labels and decimal-comma split.
- G. Basso Sosa, dataset card "apple-watch-ecg-export-data". https://huggingface.co/datasets/geronimobasso/apple-watch-ecg-export-data. Supports: 512 Hz, Lead I, µV, 30 s.
- WHOOP, "Access your WHOOP data with new integrations & data export options". https://www.whoop.com/us/en/thelocker/access-your-whoop-data-with-new-integrations-data-export-options/. Supports: data organized by physiological cycles.
- WHOOP Developer Platform, "Recovery". https://developer.whoop.com/docs/developing/user-data/recovery. Supports: HRV reported as RMSSD (`hrv_rmssd_milli`).
- J. Eriksson, "How to Export Your Whoop Data — and What Whoop Leaves Out", gneta.app, 2026. https://www.gneta.app/blog/export-whoop-data-guide. Supports: export steps, CSV file set and contents, no raw signals.
- WHOOP Community, "Expose step count in the Developer API and the data export". https://www.community.whoop.com/t/expose-step-count-in-the-developer-api-and-the-data-export/16226. Supports: the four CSV file names; no steps in the export.
- GitHub gist mimoo/3fc9c9d6b49d358590ab76cb3d3188fc. Supports: `sleeps.csv` column order (third-party, unofficial).

## Physiology and wearable accuracy

_To be added from task 1 onward. Only sources that were actually opened go here._
