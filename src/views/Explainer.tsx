import type { ReactNode } from 'react'
import { Bed, Book, Heart, Info, Wave, Gauge } from '../components/Icons'
import { href } from '../state/router'

/**
 * "Wearables vs the lab": a scrolling explainer. Every factual statement carries a
 * citation to a source listed in SOURCES.md that was opened while writing it.
 * No product rankings: device names from the cited studies are deliberately left out.
 */

export const REFS = [
  {
    id: 'bent2020',
    text: 'Bent B, Goldstein BA, Kibbe WA, Dunn JP. Investigating sources of inaccuracy in wearable optical heart rate sensors. npj Digital Medicine 3:18 (2020).',
    url: 'https://doi.org/10.1038/s41746-020-0226-6',
  },
  {
    id: 'chinoy2021',
    text: 'Chinoy ED, Cuellar JA, Huwa KE, et al. Performance of seven consumer sleep-tracking devices compared with polysomnography. Sleep 44(5):zsaa291 (2021).',
    url: 'https://doi.org/10.1093/sleep/zsaa291',
  },
  {
    id: 'miller2022',
    text: 'Miller DJ, Sargent C, Roach GD. A validation of six wearable devices for estimating sleep, heart rate and heart rate variability in healthy adults. Sensors 22(16):6317 (2022).',
    url: 'https://doi.org/10.3390/s22166317',
  },
  {
    id: 'ninds',
    text: 'National Institute of Neurological Disorders and Stroke (NIH). Brain Basics: Understanding Sleep.',
    url: 'https://www.ninds.nih.gov/health-information/public-education/brain-basics/brain-basics-understanding-sleep',
  },
  {
    id: 'shaffer2017',
    text: 'Shaffer F, Ginsberg JP. An overview of heart rate variability metrics and norms. Frontiers in Public Health 5:258 (2017).',
    url: 'https://doi.org/10.3389/fpubh.2017.00258',
  },
  {
    id: 'quer2020',
    text: 'Quer G, Gouda P, Galarnyk M, Topol EJ, Steinhubl SR. Inter- and intraindividual variability in daily resting heart rate and its associations with age, sex, sleep, BMI, and time of year. PLOS ONE 15(2):e0227709 (2020).',
    url: 'https://doi.org/10.1371/journal.pone.0227709',
  },
  {
    id: 'plews2013',
    text: 'Plews DJ, Laursen PB, Stanley J, Kilding AE, Buchheit M. Training adaptation and heart rate variability in elite endurance athletes: opening the door to effective monitoring. Sports Medicine 43(9):773–781 (2013).',
    url: 'https://doi.org/10.1007/s40279-013-0071-8',
  },
  {
    id: 'apple-hk',
    text: 'Apple Developer Documentation, HealthKit: heartRateVariabilitySDNN.',
    url: 'https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/heartratevariabilitysdnn',
  },
  {
    id: 'whoop-dev',
    text: 'WHOOP Developer Platform: Recovery (hrv_rmssd_milli).',
    url: 'https://developer.whoop.com/docs/developing/user-data/recovery',
  },
] as const

type RefId = (typeof REFS)[number]['id']
const refNumber = (id: RefId) => REFS.findIndex((r) => r.id === id) + 1

/** A citation marker. Uses a button (not a #fragment link) because the app uses hash routing. */
export function Cite({ ids }: { ids: RefId[] }) {
  return (
    <sup className="cite">
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 && ','}
          <button type="button" aria-label={`Source ${refNumber(id)}: ${REFS[refNumber(id) - 1].text}`}
            onClick={() => {
              const el = document.getElementById(`ref-${id}`)
              if (!el) return
              el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
              el.focus({ preventScroll: true })
            }}>{refNumber(id)}</button>
        </span>
      ))}
    </sup>
  )
}

function Section({ id, icon: Icon, color, eyebrow, title, children }: {
  id: string; icon: typeof Heart; color: string; eyebrow: string; title: string; children: ReactNode
}) {
  return (
    <section className="explain-section" aria-labelledby={`${id}-h`} style={{ ['--accent' as string]: color }}>
      <div className="explain-rail" aria-hidden="true"><span className="explain-icon"><Icon /></span></div>
      <div className="explain-body">
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={`${id}-h`}>{title}</h2>
        {children}
      </div>
    </section>
  )
}

function Fact({ value, label, cite }: { value: string; label: string; cite: RefId[] }) {
  return (
    <div className="fact">
      <div className="fact-value num">{value}</div>
      <div className="fact-label">{label}<Cite ids={cite} /></div>
    </div>
  )
}

/** A schematic, not data: light from the watch goes into the skin and some comes back. */
function PpgDiagram() {
  return (
    <figure className="ppg-figure">
      <svg viewBox="0 0 420 170" role="img" aria-labelledby="ppg-title ppg-desc">
        <title id="ppg-title">Schematic of optical heart-rate sensing</title>
        <desc id="ppg-desc">An LED on the back of the watch shines light into the skin. Some of it is absorbed by blood and tissue; a photodiode measures the light that comes back. The amount changes as blood volume pulses with each heartbeat.</desc>
        <rect x="20" y="18" width="380" height="34" rx="10" fill="var(--surface-2)" stroke="var(--border)" />
        <text x="210" y="40" textAnchor="middle" fontSize="12" fill="var(--text-2)">watch back</text>
        <rect x="120" y="50" width="22" height="10" rx="3" fill="var(--heart)" />
        <text x="112" y="62" textAnchor="end" fontSize="12" fill="var(--text-2)">LED</text>
        <rect x="270" y="50" width="22" height="10" rx="3" fill="var(--text-2)" />
        <text x="300" y="62" fontSize="12" fill="var(--text-2)">photodiode</text>
        <rect x="20" y="86" width="380" height="72" rx="8" fill="var(--heart-soft)" />
        <text x="32" y="104" fontSize="12" fill="var(--text-2)">skin and tissue</text>
        <path className="ppg-vessel" d="M20 128 C 110 118, 300 138, 400 124" fill="none" stroke="var(--heart)" strokeWidth="9" strokeLinecap="round" opacity="0.55" />
        <path d="M134 62 L 200 120 L 270 62" fill="none" stroke="var(--heart)" strokeWidth="2" strokeDasharray="4 4" markerEnd="url(#ppg-arrow)" />
        <defs>
          <marker id="ppg-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L8 4 L0 8 z" fill="var(--heart)" />
          </marker>
        </defs>
        <text x="388" y="152" textAnchor="end" fontSize="12" fill="var(--text)">blood vessel: volume pulses with each beat</text>
      </svg>
      <figcaption>Schematic only. Optical sensors infer the pulse from how much light comes back as blood volume changes.<Cite ids={['bent2020', 'miller2022']} /></figcaption>
    </figure>
  )
}

export function ExplainerView() {
  return (
    <div className="explainer fade-in">
      <header className="page-head explain-hero">
        <div>
          <p className="eyebrow"><Book /> Explainer</p>
          <h1>Wearables vs the lab</h1>
          <p>What your watch or band actually measures, how that compares with the equipment in a sleep lab or clinic, and why Pulse compares you with your own baseline instead of with other people. About a five-minute read.</p>
        </div>
      </header>

      <nav className="explain-toc card" aria-label="On this page">
        <ol>
          <li><a href={href('learn')} onClick={(e) => { e.preventDefault(); document.getElementById('ppg-h')?.scrollIntoView({ block: 'start' }) }}>How optical heart rate works</a></li>
          <li><a href={href('learn')} onClick={(e) => { e.preventDefault(); document.getElementById('sleep-h')?.scrollIntoView({ block: 'start' }) }}>Wrist sleep staging vs polysomnography</a></li>
          <li><a href={href('learn')} onClick={(e) => { e.preventDefault(); document.getElementById('hrv-h')?.scrollIntoView({ block: 'start' }) }}>What HRV is and why it is noisy</a></li>
          <li><a href={href('learn')} onClick={(e) => { e.preventDefault(); document.getElementById('base-h')?.scrollIntoView({ block: 'start' }) }}>Why baselines matter</a></li>
        </ol>
      </nav>

      <Section id="ppg" icon={Heart} color="var(--heart)" eyebrow="1 · Heart rate" title="Your watch sees your pulse with light">
        <p>Wrist heart rate comes from photoplethysmography (PPG), an optical method that measures changes in blood volume under the skin.<Cite ids={['bent2020']} /> Wrist and ring wearables pair green and/or infrared LEDs with photodiodes for this, and add an accelerometer to sense movement.<Cite ids={['miller2022']} /> A clinical ECG instead records the heart’s electrical activity through electrodes.</p>
        <PpgDiagram />
        <p>Researchers group the sources of error into three areas: skin type, motion artifacts, and “signal crossover”, where the sensor locks on to a repetitive movement such as your running cadence and mistakes it for the heartbeat.<Cite ids={['bent2020']} /> Earlier research had suggested more errors in darker skin, because melanin absorbs more green light; in Bent and colleagues’ study the difference across skin tones was not statistically significant, but the difference between activity and rest was.<Cite ids={['bent2020']} /></p>
        <div className="facts">
          <Fact value="~30%" label="higher average absolute heart-rate error during activity than at rest" cite={['bent2020']} />
          <Fact value="At rest" label="is where devices were reasonably accurate (also during prolonged elevated heart rate); they differed in responding to changes in activity" cite={['bent2020']} />
        </div>
        <p className="explain-takeaway"><Info /> <span><strong>In Pulse:</strong> resting heart rate and overnight numbers are the most trustworthy. Heart rate during intervals or sudden effort is shown, but read it loosely.</span></p>
      </Section>

      <Section id="sleep" icon={Bed} color="var(--sleep)" eyebrow="2 · Sleep" title="A sleep lab reads your brain; a wearable reads your body">
        <p>The gold standard, polysomnography (PSG), records brain waves (EEG) at several scalp sites plus eye movements, chin-muscle activity and an ECG, and trained scorers stage the night from those signals.<Cite ids={['chinoy2021']} /> Most consumer devices instead combine an accelerometer with other sensors such as heart rate, fed into proprietary algorithms.<Cite ids={['chinoy2021']} /> So wearable sleep stages are estimates of brain states made without measuring the brain.</p>
        <p>A typical night cycles through non-REM and REM sleep several times. Deep (stage 3) sleep comes in longer periods during the first half of the night, REM first appears about 90 minutes after falling asleep, and REM periods get longer later in the night.<Cite ids={['ninds']} /></p>
        <div className="facts">
          <Fact value="≥ 0.93" label="sensitivity for detecting sleep, epoch by epoch, across seven consumer devices" cite={['chinoy2021']} />
          <Fact value="0.18–0.54" label="specificity for detecting wake: brief awakenings are often missed" cite={['chinoy2021']} />
          <Fact value="86–89%" label="agreement with PSG for sleep vs wake, across six wearables" cite={['miller2022']} />
          <Fact value="50–65%" label="agreement with PSG for specific stages (light, deep, REM, wake)" cite={['miller2022']} />
        </div>
        <p>The same studies found the devices valid for the timing and duration of sleep, but stage-by-stage assessments were inconsistent and needed improvement,<Cite ids={['chinoy2021', 'miller2022']} /> and devices tended to do worse on nights with disrupted sleep.<Cite ids={['chinoy2021']} /></p>
        <p className="explain-takeaway"><Info /> <span><strong>In Pulse:</strong> bedtime, wake time and total sleep are the reliable parts. Stage minutes are labelled as estimates and are best used as trends across many nights, not as a verdict on one.</span></p>
      </Section>

      <Section id="hrv" icon={Wave} color="var(--hrv)" eyebrow="3 · Heart rate variability" title="HRV is a tiny signal, and there is more than one way to count it">
        <p>Heart rate variability is the variation in the time between consecutive heartbeats; a healthy heart is not a metronome.<Cite ids={['shaffer2017']} /> Two common summaries are SDNN, the standard deviation of the beat-to-beat intervals, and RMSSD, which reflects beat-to-beat change and is the main time-domain measure of vagally mediated (rest-and-digest) activity.<Cite ids={['shaffer2017']} /></p>
        <p>The numbers depend heavily on context: recording length, age and sex all shift baseline HRV, and norms from 24-hour, ~5-minute and shorter recordings are not interchangeable.<Cite ids={['shaffer2017']} /> Apple Health stores HRV as SDNN<Cite ids={['apple-hk']} /> while WHOOP reports RMSSD,<Cite ids={['whoop-dev']} /> so the two cannot be compared directly.</p>
        <div className="facts">
          <Fact value="±8 to ±92 ms" label="95% limits of agreement for overnight RMSSD vs ECG across six wearables" cite={['miller2022']} />
          <Fact value="Context" label="recording length, age and sex all change ‘normal’ HRV" cite={['shaffer2017']} />
        </div>
        <p className="explain-takeaway"><Info /> <span><strong>In Pulse:</strong> HRV is always labelled SDNN or RMSSD, the two are never mixed, and day-to-day swings are shown against your own normal range rather than a population norm.</span></p>
      </Section>

      <Section id="base" icon={Gauge} color="var(--hrv)" eyebrow="4 · Baselines" title="Your normal is not someone else’s normal">
        <p>In two years of wrist-tracker data from 92,457 adults, average daily resting heart rate ranged from 40 to 109 bpm between people, yet within each person it was much more consistent over time.<Cite ids={['quer2020']} /> Even so, 20% of people had at least one week in which their resting heart rate fluctuated by 10 bpm or more.<Cite ids={['quer2020']} /></p>
        <p>Sports scientists who track HRV recommend appropriate averaging and argue that longitudinal monitoring is needed to understand each person’s own “HRV fingerprint”.<Cite ids={['plews2013']} /></p>
        <div className="facts">
          <Fact value="40–109 bpm" label="range of people’s average resting heart rate in one large cohort" cite={['quer2020']} />
          <Fact value="20%" label="had at least one week with a resting heart rate swing of 10 bpm or more" cite={['quer2020']} />
        </div>
        <p className="explain-takeaway"><Info /> <span><strong>In Pulse:</strong> every card compares your last 7 days with your own prior 30 days, and charts shade your usual range (±1 standard deviation of the prior 30 days). A single odd day inside that band is ordinary noise.</span></p>
      </Section>

      <section className="explain-refs card" aria-labelledby="refs-h">
        <h2 id="refs-h">Sources</h2>
        <p className="muted">Each source was opened and read while writing this page. Full list with notes in SOURCES.md.</p>
        <ol>
          {REFS.map((r) => (
            <li key={r.id} id={`ref-${r.id}`} tabIndex={-1}>{r.text} <a href={r.url} target="_blank" rel="noreferrer noopener">{r.url.replace(/^https:\/\//, '')}</a></li>
          ))}
        </ol>
      </section>

      <p className="not-medical">Pulse is not a medical device. This page explains how consumer wearables work and what published studies found; it is not medical advice. If you are worried about your heart or sleep, talk to a clinician.</p>
    </div>
  )
}
