// Generate SYNTHETIC wearable exports (nothing here is from a real person).
//
//   npx tsx scripts/make-synthetic.ts                 # small samples into samples/
//   npx tsx scripts/make-synthetic.ts --days 730      # ~2 years
//   npx tsx scripts/make-synthetic.ts --big 200 --out /tmp/big.xml   # stream a ~200 MB export.xml
//
// Output (default): samples/apple_health_export/export.xml, samples/apple_health_export/electrocardiograms/*.csv,
// samples/whoop/{physiological_cycles,sleeps,workouts}.csv and samples/ground-truth.json.
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { makeSyntheticEcg, makeWhoopExport, simulate, SYNTHETIC_BANNER, type SynthOptions } from '../src/synthetic/generator'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

/** Options that produce roughly `mb` megabytes of export.xml (dense heart-rate + split step records, like real exports). */
export function optionsForSize(mb: number, seed = 42): Partial<SynthOptions> {
  // Measured: ~0.38 MB/day with hrEveryMin=2, workoutHrEveryMin=1, stepRecordsPerHour=6.
  const days = Math.max(30, Math.round(mb / 0.38))
  return { seed, startDate: '2020-01-01', days, hrEveryMin: 2, workoutHrEveryMin: 1, stepRecordsPerHour: 6 }
}

async function writeStreamed(path: string, opts: Partial<SynthOptions>): Promise<{ bytes: number; truth: ReturnType<typeof simulate> }> {
  mkdirSync(dirname(path), { recursive: true })
  const ws = createWriteStream(path)
  let bytes = 0
  let pending: string[] = []
  let pendingLen = 0
  const flushes: Promise<void>[] = []
  const truth = simulate(opts, (c) => {
    pending.push(c); pendingLen += c.length; bytes += Buffer.byteLength(c)
    if (pendingLen > 1 << 20) {
      const data = pending.join('')
      pending = []; pendingLen = 0
      if (!ws.write(data)) flushes.push(new Promise((r) => ws.once('drain', () => r())))
    }
  })
  ws.write(pending.join(''))
  await Promise.all(flushes)
  await new Promise<void>((r) => ws.end(() => r()))
  return { bytes, truth }
}

async function main() {
  const big = arg('big')
  if (big) {
    const out = arg('out') ?? 'data/private/big-export.xml'
    const t0 = Date.now()
    const { bytes } = await writeStreamed(out, optionsForSize(Number(big)))
    console.log(`Wrote ${(bytes / 1e6).toFixed(1)} MB synthetic export to ${out} in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
    return
  }
  const days = Number(arg('days') ?? 30)
  const seed = Number(arg('seed') ?? 42)
  const root = arg('out') ?? 'samples'
  const start = arg('start') ?? '2026-11-01'
  const opts: Partial<SynthOptions> = { seed, days, startDate: start }
  const appleDir = join(root, 'apple_health_export')
  const { bytes, truth } = await writeStreamed(join(appleDir, 'export.xml'), opts)
  const ecgDir = join(appleDir, 'electrocardiograms')
  mkdirSync(ecgDir, { recursive: true })
  const ecgs = [
    { file: 'ecg_2026-11-20.csv', e: makeSyntheticEcg(seed + 1, 64, '2026-11-20 08:14:02 -0500') },
    { file: 'ecg_2026-11-24.csv', e: makeSyntheticEcg(seed + 2, 88, '2026-11-24 18:40:51 -0500', { noiseUv: 25 }) },
    { file: 'ecg_2026-11-27.csv', e: makeSyntheticEcg(seed + 3, 71, '2026-11-27 07:02:13 -0500', { ectopicEvery: 9 }) },
  ]
  for (const { file, e } of ecgs) writeFileSync(join(ecgDir, file), e.csv)
  const whoop = makeWhoopExport(opts)
  const whoopDir = join(root, 'whoop')
  mkdirSync(whoopDir, { recursive: true })
  for (const [name, text] of Object.entries(whoop.files)) writeFileSync(join(whoopDir, name), text)
  writeFileSync(join(root, 'ground-truth.json'), JSON.stringify({
    note: SYNTHETIC_BANNER,
    options: truth.options,
    apple: {
      days: truth.days.map((d) => ({ date: d.date, steps: d.steps, restingHr: d.restingHr, hrv: +d.hrv.toFixed(2), workouts: d.workouts.length, illness: d.illness, travel: d.travel })),
      nights: truth.nights.map((n) => ({ date: n.date, asleepMin: +n.asleepMin.toFixed(1), deepMin: +n.deepMin.toFixed(1), remMin: +n.remMin.toFixed(1) })),
    },
    whoop: whoop.truth,
    ecg: ecgs.map(({ file, e }) => ({ file, beats: e.beatTimesS.length, meanHr: +e.meanHr.toFixed(1) })),
  }, null, 1))
  console.log(`Wrote ${root}/: export.xml ${(bytes / 1e6).toFixed(2)} MB (${days} days), ${ecgs.length} ECGs, WHOOP CSVs, ground-truth.json`)
}

main().catch((e) => { console.error(e); process.exit(1) })
