# Performance self-audit

What Pulse costs to load and how fast it turns an export into charts, measured with `scripts/perf-audit.mts` (`npm run audit:perf`). Full generated tables, including every JavaScript chunk and every browser run, are in [`perf/results.md`](perf/results.md).

Machine: 4 × Intel Xeon @ 2.10 GHz (a cloud VM), Node 22, Chrome 158. One run each, so treat differences of a few percent as noise. Inputs are synthetic Apple Health exports from `scripts/make-synthetic.ts`, sized by days of data: about 100 MB is 280 days and about 500 MB is 1,401 days.

## Summary

| | Result |
|---|---|
| Initial download (JS + CSS, gzip) | **112.8 kB**, was 137.2 kB (−18 %) |
| First contentful paint, empty state | 0.09 s (0.22 s with 4× CPU slowdown) |
| 100 MB `export.xml`: import → first chart, in Chrome | **1.4 s** |
| 500 MB `export.xml`: import → first chart, in Chrome | **6.6 s**, about 75 MB/s; page heap stays under 10 MB, as parsing runs in a worker |
| 100 MB export, zipped as Apple delivers it | 1.8 s |
| Reopening Pulse with a 500 MB export already imported | first chart **0.09 s** after navigation |
| Peak worker memory, 500 MB file | 71 MB of V8 heap (the streaming parser never holds the file) |

## What I changed

1. **Zip memory (real bug).** A zipped export used up to **156 MB** of worker heap for a 100 MB export, nearly the 160 MB cap of the big-file test, while the unzipped file used 51 MB. The cause: each 1 MB read from the zip was pushed into the decompressor at once. XML compresses 10–30×, so every push produced a ~30 MB buffer and a ~30 MB string together. Zip input is now fed in 64 kB slices, and peak heap fell to **46 MB** (RSS 605 → 338 MB) at the same speed. `tests/bigfile.test.ts` now parses a zipped ~100 MB export and fails if peak heap reaches 80 MB; I checked that it fails on the old code (156 MB).
2. **Smaller first load.** The ECG lab, Patterns, the explainer, month in review and the summary image are now separate chunks (3–9 kB gzip each), loaded on first visit to those pages. The main chunk went from 115.6 to 91.2 kB gzip. So that these pages still open offline before the service worker has cached them, they are prefetched in the background once the browser is idle.
3. **Measurement fixes**, so the numbers can be trusted:
   - "First chart" is timed inside the page with performance marks (`pulse:import-start`, `pulse:parsed`, `pulse:saved`, `pulse:loaded`, `pulse:first-chart`). Timing from Node through Playwright added up to 0.5 s of random jitter, which I first mistook for a slowdown from change 2; with in-page timing, the chart is drawn about 10 ms after the data is saved, before and after.
   - Zipped throughput is now reported per MB of XML, not per MB of zip.

## Things I checked that didn't need fixing

- **Parsing speed:** 62–67 MB/s in Node and about 75 MB/s in Chrome, for 100 MB and 500 MB alike. Time grows linearly with size and memory stays flat, so a 1 GB export should take about 15 s on this machine.
- **Saving and loading:** IndexedDB save takes 10–30 ms even for 1,401 days, because Pulse stores daily and nightly summaries, not raw samples. Loading on revisit takes 60–80 ms.
- **The page stays responsive during import.** Page heap is 6–9 MB throughout, because parsing happens in the worker.

## Caveats

- **Chrome's CPU throttling doesn't slow web workers**, so the "4×" import rows in `perf/results.md` mostly reflect the main thread. On a real phone, parsing itself will be several times slower than here. I have no phone to measure on.
- Synthetic exports compress far better than real ones (100 MB → 3.1 MB). A real zip is larger, so reading it takes a bit longer, but memory use is now independent of the compression ratio.
- Fonts: 29 WOFF2 files totalling 358 kB are bundled for all the Inter and JetBrains Mono subsets, but a browser only downloads the subsets a page uses (Latin for the UI). The service worker precaches them all for offline use.

## Reproduce

```bash
npm run build
CHROME_PATH=/path/to/chrome npm run audit:perf
```

The 100 MB and 500 MB files are generated once into `node_modules/.cache/pulse-perf/` (about 600 MB of disk). Results go to `docs/perf/results.md`.
