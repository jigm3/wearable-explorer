// Simulation study of the experiment analysis. Writes docs/EXPERIMENT-VALIDATION.md and
// src/experiment/validation-summary.json.
//   npx tsx scripts/validate-experiment.ts [--runs 1000]
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { calibrationStudy, runCombinedScenario, runFamilyScenario, runScenario, wilson, type Scenario, type Summary } from '../src/experiment/validation'
import { baselineVariability, chooseMeasure, estimateDuration, makeDesign, powerFor, schedule, type OutcomeMeasure } from '../src/experiment/design'
import { defaultAnalysisPlan, register, type Protocol } from '../src/experiment/protocol'
import { conditionLabels, habitById, outcomeById, outcomeName } from '../src/experiment/templates'
import { parseAppleHealthString } from '../src/parsers/appleHealth'
import { makeAppleExportString } from '../src/synthetic/generator'
import { importDemo } from '../src/workers/importCore'
import { buildDemoExperiment, DEMO } from '../src/experiment/demo'
import { analyze } from '../src/experiment/analysis'
import { addDays } from '../src/lib/time'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined }
const RUNS = Number(arg('runs') ?? 1000)
const pct = (x: number) => `${(x * 100).toFixed(1)}%`
const t0 = Date.now()

const base: Omit<Scenario, 'name'> = { sd: 8, rho: 0.5, effect: 0, blockDays: 7, washoutDays: 1, pairs: 8 }
const NULLS: Scenario[] = [
  { ...base, name: 'Independent days', rho: 0 },
  { ...base, name: 'Autocorrelated days (ρ = 0.5)' },
  { ...base, name: 'Strong autocorrelation (ρ = 0.8) + weekend bump + slow drift', rho: 0.8, weekend: 4, drift: 6 },
  { ...base, name: 'ρ = 0.5, 15% missing days, 80% adherence', missing: 0.15, adherence: 0.8 },
  { ...base, name: '3-day blocks, 12 pairs, ρ = 0.5', blockDays: 3, pairs: 12 },
  { ...base, name: 'Smallest design: 6 pairs, ρ = 0.3', pairs: 6, rho: 0.3 },
  { ...base, name: '16 pairs (Monte Carlo p-values), ρ = 0.5', pairs: 16 },
]

console.log(`Null scenarios, ${RUNS} runs each…`)
const nulls = NULLS.map((s, i) => { const r = runScenario(s, RUNS, 100 + i); console.log(`  ${s.name}: ${pct(r.rate)} (naive ${pct(r.naiveRate)})`); return r })

// Power: plans sized by the app's own duration estimate, then effects planted at 0.5×, 1× and 1.5× the target.
interface PowerRow { label: string; s: Scenario; predicted: number; r: Summary }
const powerRows: PowerRow[] = []
const plans = [
  { label: 'HRV-like (SD 8 ms, ρ 0.3), target 5 ms', sd: 8, rho: 0.3, delta: 5 },
  { label: 'Sleep-like (SD 45 min, ρ 0.2), target 30 min', sd: 45, rho: 0.2, delta: 30 },
  { label: 'Resting-HR-like (SD 2 bpm, ρ 0.6), target 1.5 bpm', sd: 2, rho: 0.6, delta: 1.5 },
]
console.log('Power scenarios…')
for (const [i, pl] of plans.entries()) {
  const est = estimateDuration({ sd: pl.sd, rho: pl.rho }, pl.delta, 7, 1)
  for (const k of [0.5, 1, 1.5]) {
    const s: Scenario = { name: pl.label, sd: pl.sd, rho: pl.rho, effect: pl.delta * k, blockDays: 7, washoutDays: 1, pairs: est.pairs }
    const r = runScenario(s, RUNS, 200 + i * 10 + k * 2)
    const predicted = powerFor(est.pairs, pl.delta * k, est.sdDiff)
    powerRows.push({ label: `${pl.label}; planted ${+(pl.delta * k).toFixed(2)} (${k}× target); ${est.pairs} pairs`, s, predicted, r })
    console.log(`  ${pl.label} ×${k}: simulated ${pct(r.rate)} vs predicted ${pct(predicted)}`)
  }
}
// Adherence dilutes the intention-to-treat effect.
const hrvEst = estimateDuration({ sd: 8, rho: 0.3 }, 5, 7, 1)
const adh = runScenario({ name: 'adherence', sd: 8, rho: 0.3, effect: 5, blockDays: 7, washoutDays: 1, pairs: hrvEst.pairs, adherence: 0.7 }, RUNS, 301)
// Carry-over into the next block's first day, with and without a washout day.
const carryNo = runScenario({ name: 'carry, no washout', sd: 8, rho: 0.3, effect: 5, blockDays: 7, washoutDays: 0, pairs: 8, carryover: 1 }, RUNS, 302)
const carryYes = runScenario({ name: 'carry, 1 washout', sd: 8, rho: 0.3, effect: 5, blockDays: 7, washoutDays: 1, pairs: 8, carryover: 1 }, RUNS, 303)

// "Not a normal day" marks (E2): disruptions lower two mornings by 20; the person marks 80% of them.
const DISRUPT = { rate: 0.03, size: -20, markProb: 0.8 }
const e2base = { sd: 8, rho: 0.3, blockDays: 7, washoutDays: 1, pairs: 8 }
const e2 = {
  randomNull: runScenario({ ...e2base, name: 'No effect; 5% of days marked at random', effect: 0, randomMarks: 0.05 }, RUNS, 401),
  disruptNull: runScenario({ ...e2base, name: 'No effect; disruptions, marked days left out', effect: 0, disruptions: DISRUPT }, RUNS, 402),
  disruptNullKeep: runScenario({ ...e2base, name: 'No effect; disruptions, rule switched off', effect: 0, disruptions: DISRUPT, noExclusion: true }, RUNS, 402),
  disruptEffect: runScenario({ ...e2base, name: '+5 effect; disruptions, marked days left out', effect: 5, disruptions: DISRUPT }, RUNS, 403),
  disruptEffectKeep: runScenario({ ...e2base, name: '+5 effect; disruptions, rule switched off', effect: 5, disruptions: DISRUPT, noExclusion: true }, RUNS, 403),
}
console.log(`  marks: null ${pct(e2.randomNull.rate)}, ${pct(e2.disruptNull.rate)}; power ${pct(e2.disruptEffect.rate)} vs ${pct(e2.disruptEffectKeep.rate)}`)

// Repeated runs combined (E3): 2 or 3 runs of 8 pairs each, Monte Carlo 2,000 draws per test.
const e3base = { sd: 8, rho: 0.3, blockDays: 7, washoutDays: 1, pairs: 8 }
const e3 = {
  null2: runCombinedScenario({ ...e3base, name: 'No effect, 2 runs', effect: 0 }, 2, RUNS, 501),
  null3: runCombinedScenario({ ...e3base, name: 'No effect, 3 runs', effect: 0 }, 3, RUNS, 502),
  eff2: runCombinedScenario({ ...e3base, name: '+5 effect, 2 runs', effect: 5 }, 2, RUNS, 503),
  eff3: runCombinedScenario({ ...e3base, name: '+5 effect, 3 runs', effect: 5 }, 3, RUNS, 504),
  single: runCombinedScenario({ ...e3base, name: '+5 effect, 1 run (for comparison)', effect: 5 }, 1, RUNS, 505),
  differ: runCombinedScenario({ ...e3base, name: 'Runs really differ: +8 then −2', effect: 0 }, 2, RUNS, 506, 2000, [8, -2]),
}
console.log(`  combined: null ${pct(e3.null2.rate)} / ${pct(e3.null3.rate)}, coverage ${pct(e3.null2.coverage)} / ${pct(e3.null3.coverage)}; power ${pct(e3.single.rate)} → ${pct(e3.eff2.rate)} → ${pct(e3.eff3.rate)}`)

// A declared second outcome (E4), both Holm-corrected; noise correlation between the outcomes varies.
const e4base = { sd: 8, rho: 0.3, blockDays: 7, washoutDays: 1, pairs: 8 }
const e4 = {
  null0: runFamilyScenario({ ...e4base, name: 'No effect on either; uncorrelated noise', effect: 0, secondary: { corr: 0, effect: 0 } }, RUNS, 601),
  null5: runFamilyScenario({ ...e4base, name: 'No effect on either; noise correlation 0.5', effect: 0, secondary: { corr: 0.5, effect: 0 } }, RUNS, 602),
  null9: runFamilyScenario({ ...e4base, name: 'No effect on either; noise correlation 0.9', effect: 0, secondary: { corr: 0.9, effect: 0 } }, RUNS, 603),
  main: runFamilyScenario({ ...e4base, name: '+5 on the main outcome only; correlation 0.3', effect: 5, secondary: { corr: 0.3, effect: 0 } }, RUNS, 604),
}
const e4single = runScenario({ ...e4base, name: '+5, no second outcome', effect: 5 }, RUNS, 604)
console.log(`  second outcome: family-wise ${pct(e4.null0.familyRate)} / ${pct(e4.null5.familyRate)} / ${pct(e4.null9.familyRate)} (uncorrected ${pct(e4.null0.uncorrectedRate)}); main power ${pct(e4.main.primaryRate)} vs ${pct(e4single.rate)} alone`)

// "Chance it helps" (E5): flat-prior posterior vs truth, three ways the true effects could be spread.
const CAL_RUNS = Math.max(RUNS * 4, 400)
const calBase = { name: 'cal', sd: 8, rho: 0.3, blockDays: 7, washoutDays: 1, pairs: 8 }
const gauss = (r: () => number) => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()) }
const e5 = [
  calibrationStudy('A: effects spread evenly over ±10', calBase, 5, (r) => (r() * 4 - 2) * 5, CAL_RUNS, 701),
  calibrationStudy('B: half the habits do nothing, half spread over ±10', calBase, 5, (r) => (r() < 0.5 ? 0 : (r() * 4 - 2) * 5), CAL_RUNS, 702),
  calibrationStudy('C: effects normal, SD 5', calBase, 5, (r) => gauss(r) * 5, CAL_RUNS, 703),
]
const e5Ships = e5.every((c) => c.passes)
console.log(`  chance it helps: ${e5.map((c) => `${c.name.slice(0, 1)} ECE ${pct(c.ece)} worst ${pct(c.worstGap)}`).join('; ')} → ${e5Ships ? 'calibrated' : 'NOT calibrated, left out'}`)

// End-to-end cross-check through the XML generator and the real Apple Health parser.
console.log('XML cross-check…')
const xmlRuns: { seed: number; itt: number; ittCi: [number, number] | null; pp: number; ppCi: [number, number] | null; p: number }[] = []
for (const seed of [11, 12, 13, 14, 15, 16, 17, 18]) {
  const end = '2026-06-30'
  const ds = importDemo(260, () => {}, seed, { endDate: end, experiment: 'finished' })
  const { experiment, checkins } = await buildDemoExperiment(ds, 'finished')
  const res = analyze(experiment, ds, new Map(checkins.map((c) => [c.date, c])), addDays(end, 1))
  xmlRuns.push({ seed, itt: res.primary!.estimate, ittCi: res.primary!.ci, pp: res.perProtocol!.estimate, ppCi: res.perProtocol!.ci, p: res.primary!.p })
}
const xmlCovered = xmlRuns.filter((x) => x.ppCi && x.ppCi[0] <= DEMO.effectMs && DEMO.effectMs <= x.ppCi[1]).length

// Overnight measure (E1) end to end: plan A raises HRV by 6 ms in every sample, but the day after
// a plan A day the persona is more active, which pulls only the DAYTIME HRV samples 12 ms down.
// Also run with no real effect (daytime shift only), where the right answer is "no difference".
console.log('Overnight measure cross-check…')
const OVN_EFFECT = 6
const ovn: { seed: number; planted: number; overnight: number; overnightCi: [number, number] | null; daily: number; chosen: OutcomeMeasure; fallback: number }[] = []
for (const planted of [OVN_EFFECT, 0]) for (const seed of [21, 22, 23, 24, 25, 26, 27, 28]) {
  const start = '2026-01-05'
  const design = makeDesign({ blockDays: 7, washoutDays: 1, pairs: 8, startDate: addDays(start, 130), seed })
  const plan = new Map(schedule(design).map((d) => [d.date, d.condition]))
  const isA = (m: string) => plan.get(addDays(m, -1)) === 'A'
  const { xml } = makeAppleExportString({
    seed, startDate: start, days: 130 + 112 + 3, hrEveryMin: 10, workoutHrEveryMin: 5, overnightHrvSamples: 2,
    planted: { hrvMs: (m) => (isA(m) ? planted : 0) }, daytimeHrvShiftMs: (m) => (isA(m) ? -12 : 0),
  })
  const ds = parseAppleHealthString(xml)
  const run = async (measure: OutcomeMeasure) => {
    const v = baselineVariability(ds, 'hrv', addDays(design.startDate, -1), 120, measure)!
    const h = habitById('caffeine-cutoff')!
    const protocol: Protocol = {
      version: 1, habit: { id: h.id, settings: { time: '12:00' }, ...conditionLabels(h, { time: '12:00' }) },
      outcome: { id: 'hrv', name: outcomeName(outcomeById('hrv')!, 'sdnn', measure), unit: 'ms', smallestChange: 5, measure },
      design, analysis: defaultAnalysisPlan(design), baseline: { ...v, source: 'synthetic' }, estimate: { recommendedPairs: 8, power: 0.8 },
    }
    return analyze(await register(protocol, new Date('2026-05-01T20:00:00')), ds, new Map(), '2026-12-31')
  }
  const o = await run('overnight'), d = await run('daily')
  ovn.push({ seed, planted, overnight: o.primary!.estimate, overnightCi: o.primary!.ci, daily: d.primary!.estimate, chosen: chooseMeasure(ds, 'hrv', addDays(design.startDate, -1)), fallback: o.coverage.fallbackDays })
}
const ovnMean = (planted: number, k: 'overnight' | 'daily') => { const xs = ovn.filter((x) => x.planted === planted); return xs.reduce((a, x) => a + x[k], 0) / xs.length }
const ovnCovered = (planted: number) => ovn.filter((x) => x.planted === planted && x.overnightCi && x.overnightCi[0] <= planted && planted <= x.overnightCi[1]).length

const fmtCi = (c: [number, number] | null) => (c ? `${c[0].toFixed(1)} to ${c[1].toFixed(1)}` : '–')
const nullRows = nulls.map((r) => `| ${r.scenario.name} | ${r.scenario.pairs} × ${r.scenario.blockDays} d | **${pct(r.rate)}** (${pct(r.rateCi[0])}–${pct(r.rateCi[1])}) | ${pct(r.naiveRate)} | ${pct(r.coverage)} |`).join('\n')
const powerTable = powerRows.map((x) => `| ${x.label} | ${pct(x.predicted)} | **${pct(x.r.rate)}** (${pct(x.r.rateCi[0])}–${pct(x.r.rateCi[1])}) | ${x.r.meanEstimate.toFixed(2)} | ${pct(x.r.coverage)} |`).join('\n')
const pooled = nulls.slice(0, 5).reduce((a, r) => a + Math.round(r.rate * r.runs), 0)
const pooledN = nulls.slice(0, 5).reduce((a, r) => a + r.runs, 0)

const md = `# Experiment validation

Generated by \`scripts/validate-experiment.ts\` (${RUNS.toLocaleString('en-US')} simulated experiments per row, ${((Date.now() - t0) / 1000).toFixed(0)} s). All data is synthetic. Guarded by \`tests/experiment.validation.test.ts\`.

## What is being checked

Pulse's analysis (\`src/experiment/analysis.ts\`) compares randomized blocks with an exact sign-flip randomization test on pair differences (see the comments there). Two questions matter to the person running an experiment:

1. **If the habit does nothing, how often does Pulse say "a clear difference"?** It should be about 5% (the pre-registered alpha), and no more, even though wearable data is autocorrelated, drifts, has weekly rhythms, missing days and imperfect adherence.
2. **If the habit does something, how often does Pulse see it, and does the planner's duration estimate tell the truth about that?**

Each simulated experiment draws a fresh randomized plan, then a day-level outcome with AR(1) autocorrelation (\`src/experiment/validation.ts\`), and is analyzed by the same code the app runs. For contrast, every run is also analyzed with a naive day-level Welch t-test that treats each day as an independent observation, which is what "looking back at your data" tools usually do.

## 1. False-positive rate under no effect

| Scenario | Design (pairs × block) | Randomization test: p < 0.05 (95% CI) | Naive day-level t-test | 95% CI covers 0 |
|---|---|---|---|---|
${nullRows}

Pooled over the first five scenarios: **${pct(pooled / pooledN)}** of ${pooledN.toLocaleString('en-US')} null experiments (95% CI ${pct(wilson(pooled, pooledN)[0])}–${pct(wilson(pooled, pooledN)[1])}).

- The randomization test stays near 5% whatever the autocorrelation, drift or missing data, because its validity comes from the coin flips that ordered the blocks, not from assumptions about the days.
- The naive day-level test is fine only when days are independent; with realistic autocorrelation it claims a "significant" difference in roughly ${pct(nulls[1].naiveRate)}–${pct(nulls[2].naiveRate)} of experiments where nothing happened. This is why Pulse never treats days as independent evidence.
- With the smallest design (6 pairs) an exact test can only reach p = 2/64 = 3.1%, so its false-positive rate sits below 5% (conservative by construction).

## 2. Power for planted effects, and the duration estimate

Plans sized by the app's own estimate (7-day blocks, 1 washout day, the fewest pairs predicted to reach 80% power, at most 16), then effects planted at half, one and one-and-a-half times the target:

| Scenario | Predicted power | Simulated power (95% CI) | Mean estimate | 95% CI coverage |
|---|---|---|---|---|
${powerTable}

- At the target effect, simulated power is close to the planner's prediction, so "about N weeks to detect X" is an honest statement. (Where even 16 pairs cannot reach 80%, the builder says so.)
- Estimates are unbiased (mean estimate ≈ planted effect) and 95% intervals contain the true effect about 95% of the time.

## 3. Adherence and carry-over

- **Adherence:** with the person sticking to the plan on 70% of days, a planted 5 ms effect is estimated at ${adh.meanEstimate.toFixed(2)} ms on average (truth for the intention-to-treat comparison: 3.5 ms), and power falls to ${pct(adh.rate)}. That is why the report shows adherence, flags it below 70%, and adds a per-protocol analysis.
- **Carry-over:** when a block's effect lingers into the first day of the next block, analyzing every day gives a mean estimate of ${carryNo.meanEstimate.toFixed(2)} for a true 5 (diluted); with one washout day excluded it is ${carryYes.meanEstimate.toFixed(2)}. Hence the default of one washout day.

## 4. End-to-end cross-check through the XML generator

The synthetic Apple Health generator (\`src/synthetic/generator.ts\`, option \`planted\`) planted the demo's +${DEMO.effectMs} ms HRV effect on plan A days the persona stuck to (${pct(DEMO.adherence)} adherence) in ${xmlRuns.length} independently seeded 260-day exports; each was streamed as Apple Health export XML through the app's real parser and analyzed:

| Generator seed | Main estimate (95% CI) | Stuck-to-plan days only (95% CI) | p |
|---|---|---|---|
${xmlRuns.map((x) => `| ${x.seed} | ${x.itt.toFixed(1)} (${fmtCi(x.ittCi)}) | ${x.pp.toFixed(1)} (${fmtCi(x.ppCi)}) | ${x.p.toFixed(3)} |`).join('\n')}

The stuck-to-plan interval contains the planted ${DEMO.effectMs} ms in ${xmlCovered} of ${xmlRuns.length} runs. Every run uses the demo's fixed 8-pair plan, so the smallest possible exact p-value is 2/256 ≈ 0.008, which is why that value repeats. (The generator's HRV has little day-to-day autocorrelation, so this checks the plumbing, from planting to parsing to the verdict, rather than the statistics, which sections 1–3 cover.)

## 5. Overnight HRV (Apple Watch) through the XML generator

Since E1, a plan on Apple Watch HRV or heart rate uses the readings taken between falling asleep and waking when most recent nights have them (\`chooseMeasure\` in \`src/experiment/design.ts\`); the daily value is the fallback. The analysis itself is unchanged: only the number fed in for each morning differs, so sections 1–3 apply as they are. This section checks what the choice buys. In ${ovn.length / 2} seeded 245-day exports per row, plan A raised every HRV sample by the planted amount, and on the day after a plan A day the persona was more active, which pulled only the *daytime* HRV samples 12 ms down (generator options \`overnightHrvSamples: 2\` and \`daytimeHrvShiftMs\`):

| Planted effect | Mean estimate, overnight measure | Overnight 95% CI contains the truth | Mean estimate, daily measure |
|---|---|---|---|
| +${OVN_EFFECT} ms | **${ovnMean(OVN_EFFECT, 'overnight').toFixed(1)} ms** | ${ovnCovered(OVN_EFFECT)} of ${ovn.length / 2} | ${ovnMean(OVN_EFFECT, 'daily').toFixed(1)} ms |
| none | **${ovnMean(0, 'overnight').toFixed(1)} ms** | ${ovnCovered(0)} of ${ovn.length / 2} | ${ovnMean(0, 'daily').toFixed(1)} ms |

The builder chose the overnight measure for ${ovn.filter((x) => x.chosen === 'overnight').length} of ${ovn.length} exports, and ${ovn.reduce((a, x) => a + x.fallback, 0)} analyzed nights fell back to the daily value. The daily value mixes daytime readings into a “next morning” measure, so anything the habit changes about the following day leaks into it; the overnight value does not. The size of that leak here is an assumption of the simulation, not a measured fact about Apple Watch.

## 6. Days marked "not a normal day"

Since E2, a person can mark a day as ill, travelling or otherwise disrupted. The plan fixes the rule in advance: a marked day and the day after it are left out, unless that would leave out more than 15% of the analyzed days, in which case nothing is left out. Simulated as in sections 1–2 (8 pairs of 7-day blocks, SD 8, ρ 0.3). In the disruption rows, each day starts a disruption with 3% probability, which lowers the next two mornings by 20, and the person marks 80% of them:

| Scenario | p < 0.05 (95% CI) | 95% CI coverage | Mean estimate |
|---|---|---|---|
${Object.values(e2).map((r) => `| ${r.scenario.name} | **${pct(r.rate)}** (${pct(r.rateCi[0])}–${pct(r.rateCi[1])}) | ${pct(r.coverage)} | ${r.meanEstimate.toFixed(2)} |`).join('\n')}

- With no real effect, leaving marked days out keeps the false-positive rate near 5%, whether the marks are random or follow real disruptions: the coin flips still decide which blocks are A, and the marks do not depend on them.
- With a real effect, leaving disrupted days out removes noise, so the same plan finds the effect more often (${pct(e2.disruptEffect.rate)} vs ${pct(e2.disruptEffectKeep.rate)}) without biasing the estimate.
- What simulation cannot cover: if the habit itself causes the bad days (a hangover on a drinking day), marking them would hide its effect. The app asks people not to mark days for that reason, and the report warns when one plan has many more left-out days than the other.

## 7. Repeating an experiment and combining the runs

Since E3, "Run it again" starts a new locked plan for the same question with fresh coin flips, and the report combines every finished run. Each run's mean pair difference is weighted by the inverse of its variance; the p-value and 95% interval come from re-flipping every pair's coin in every run at once, with the weights computed from deviations around the value being tested (which a flip leaves unchanged), so the test's false-positive rate does not depend on how the weights turn out. Each simulated person runs the same design (8 pairs of 7-day blocks, SD 8, ρ 0.3) 1, 2 or 3 times; Monte Carlo with 2,000 draws per test; coverage is the share where the test at the true value does not reject, which is what the interval inverts.

| Scenario | p < 0.05 (95% CI) | 95% CI coverage | "Runs disagree" flagged | Mean estimate |
|---|---|---|---|---|
${Object.values(e3).map((r) => `| ${r.scenario.name} | **${pct(r.rate)}** (${pct(r.rateCi[0])}–${pct(r.rateCi[1])}) | ${r.scenario.name.startsWith('Runs really') ? '–' : pct(r.coverage)} | ${r.k > 1 ? pct(r.disagreeRate) : '–'} | ${r.meanEstimate.toFixed(2)} |`).join('\n')}

- With no real effect, combining 2 or 3 runs keeps the false-positive rate near 5%, and the 95% interval contains the truth about 95% of the time.
- A second run raises the chance of a clear answer for a real +5 effect from ${pct(e3.single.rate)} to ${pct(e3.eff2.rate)}, and a third to ${pct(e3.eff3.rate)}.
- The "runs disagree" check (Cochran's Q, p < 0.10) is a warning, not a test with an exact error rate: when the runs agree in truth it still fires in about ${pct(e3.null2.disagreeRate)} of 2-run and ${pct(e3.null3.disagreeRate)} of 3-run comparisons, because each run's variance is estimated from few pairs. When the true effect really changed from +8 to −2, it fired ${pct(e3.differ.disagreeRate)} of the time. The wording says "more than chance would usually explain" for that reason.

## 8. A second outcome, declared in advance

Since E4, a plan can declare one second outcome before the start. Both outcomes are analyzed the same way and both p-values are corrected with Holm's step-down method; only the main outcome decides the verdict. The family-wise false-positive rate is the chance that either outcome comes out "clear" when the habit changes neither. Simulated with the same design (8 pairs of 7-day blocks, SD 8, ρ 0.3 for both outcomes), with the day-to-day noise of the two outcomes correlated as shown:

| Scenario | Either clear, corrected (95% CI) | Either clear, uncorrected | Main clear | Second clear |
|---|---|---|---|---|
${Object.values(e4).map((r) => `| ${r.scenario.name} | **${pct(r.familyRate)}** (${pct(r.familyRateCi[0])}–${pct(r.familyRateCi[1])}) | ${pct(r.uncorrectedRate)} | ${pct(r.primaryRate)} | ${pct(r.secondaryRate)} |`).join('\n')}

- With no effect on either outcome, the corrected family-wise rate stays at or below 5% whatever the correlation; without the correction, checking two outcomes would give up to ${pct(Math.max(e4.null0.uncorrectedRate, e4.null5.uncorrectedRate))} false alarms.
- The price: with a +5 effect on the main outcome only, the same 8-pair plan finds it ${pct(e4.main.primaryRate)} of the time, against ${pct(e4single.rate)} with no second outcome. The builder therefore sizes plans with a second outcome at α = 0.025 for the main one (Holm's first step) and needs at least 7 pairs, the fewest for which an exact test can reach 0.025.

## 9. A "chance it helps" figure (tested, not shipped)

E5 asked for a figure next to the p-value: the chance that the habit moves the outcome by at least the smallest change that matters, from the pair differences with a flat prior (a Student t posterior for the mean difference). It was to ship only if calibrated. The criterion was fixed before running (DECISIONS.md): for each of three ways true effects could be spread, every claim bin (tenths) with at least 50 runs within 10 points of what actually happens, and an expected calibration error of at most 5 points. ${CAL_RUNS.toLocaleString('en-US')} simulated experiments per row (8 pairs of 7-day blocks, SD 8, ρ 0.3, smallest change 5):

| How true effects are spread | Expected calibration error | Worst bin gap | Calibrated? |
|---|---|---|---|
${e5.map((c) => `| ${c.name} | ${pct(c.ece)} | ${pct(c.worstGap)} | ${c.passes ? 'yes' : '**no**'} |`).join('\n')}

Claim → what happened, by bin (runs in brackets):

${e5.map((c) => `- ${c.name}: ${c.bins.filter((b) => b.n > 0).map((b) => `${pct(b.meanClaim)} → ${pct(b.observed)} (${b.n})`).join(' · ')}`).join('\n')}

${e5Ships ? 'The figure is calibrated under all three spreads and is shown in the report.' : 'Result: **not calibrated, so the figure is left out of the app** (BLOCKERS.md). It is well calibrated only when true effects are spread evenly (row A). When many habits do little or nothing (rows B and C), the flat prior is overconfident: mid-range claims come true clearly less often than they say (see the bins above). Showing it would overstate the evidence exactly where people are most tempted to act.'}

## Limits

- The simulated outcome is Gaussian AR(1) noise around a level; real data can have heavier tails and sudden shifts (illness, travel). The randomization test does not depend on the noise model, but power predictions do.
- The person knows which plan they are on (no blinding), so expectation effects are not simulated and cannot be ruled out; the report says so.
- Power predictions use a t-test approximation; for the smallest designs the exact test is a little more conservative.
`
writeFileSync(join(ROOT, 'docs', 'EXPERIMENT-VALIDATION.md'), md)
const summary = {
  runs: RUNS,
  nulls: nulls.map((r) => ({ name: r.scenario.name, rate: r.rate, naiveRate: r.naiveRate, coverage: r.coverage })),
  power: powerRows.map((x) => ({ label: x.label, predicted: x.predicted, simulated: x.r.rate, meanEstimate: x.r.meanEstimate, coverage: x.r.coverage })),
  adherence70: { meanEstimate: adh.meanEstimate, power: adh.rate },
  carryover: { noWashout: carryNo.meanEstimate, oneWashout: carryYes.meanEstimate },
  xml: { runs: xmlRuns.length, covered: xmlCovered },
  chanceItHelps: { ships: e5Ships, studies: e5.map((c) => ({ name: c.name, ece: c.ece, worstGap: c.worstGap, passes: c.passes })) },
  family: { ...Object.fromEntries(Object.entries(e4).map(([k, r]) => [k, { familyRate: r.familyRate, uncorrectedRate: r.uncorrectedRate, primaryRate: r.primaryRate, secondaryRate: r.secondaryRate }])), singlePower: e4single.rate },
  combined: Object.fromEntries(Object.entries(e3).map(([k, r]) => [k, { k: r.k, rate: r.rate, coverage: r.coverage, disagreeRate: r.disagreeRate, meanEstimate: r.meanEstimate }])),
  marks: Object.fromEntries(Object.entries(e2).map(([k, r]) => [k, { rate: r.rate, coverage: r.coverage, meanEstimate: r.meanEstimate }])),
  overnight: { runs: ovn.length / 2, planted: OVN_EFFECT, overnightMean: ovnMean(OVN_EFFECT, 'overnight'), dailyMean: ovnMean(OVN_EFFECT, 'daily'), covered: ovnCovered(OVN_EFFECT), nullOvernightMean: ovnMean(0, 'overnight'), nullDailyMean: ovnMean(0, 'daily'), nullCovered: ovnCovered(0) },
}
writeFileSync(join(ROOT, 'src', 'experiment', 'validation-summary.json'), JSON.stringify(summary, null, 2) + '\n')
console.log(`Wrote docs/EXPERIMENT-VALIDATION.md in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
