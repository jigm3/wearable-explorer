import type { ReactNode } from 'react'
import { Arrow, Book, Calendar, Flask, Info, Lock, Wave } from '../components/Icons'
import { href } from '../state/router'
import { DoctorNote } from './experiment/Home'
import validation from '../experiment/validation-summary.json'

/**
 * "Experiments on yourself": why a planned n-of-1 trial gives a more honest answer than looking
 * back at correlations. Every factual statement cites a source in SOURCES.md that was opened
 * while writing it (guarded by tests/explainer.test.ts). Numbers from Pulse's own simulations come
 * from src/experiment/validation-summary.json, written by scripts/validate-experiment.ts.
 */

export const TRIAL_REFS = [
  {
    id: 'kravitz2004',
    text: 'Kravitz RL, Duan N, Braslow J. Evidence-based medicine, heterogeneity of treatment effects, and the trouble with averages. Milbank Quarterly 82(4):661–687 (2004).',
    url: 'https://doi.org/10.1111/j.0887-378X.2004.00327.x',
  },
  {
    id: 'lillie2011',
    text: 'Lillie EO, Patay B, Diamant J, Issell B, Topol EJ, Schork NJ. The n-of-1 clinical trial: the ultimate strategy for individualizing medicine? Personalized Medicine 8(2):161–173 (2011).',
    url: 'https://doi.org/10.2217/pme.11.7',
  },
  {
    id: 'daza2018',
    text: 'Daza EJ. Causal analysis of self-tracked time series data using a counterfactual framework for n-of-1 trials. Methods of Information in Medicine 57(S01):e10–e21 (2018).',
    url: 'https://doi.org/10.3414/ME16-02-0044',
  },
  {
    id: 'wolfe2026',
    text: 'Wolfe K, Ferron J. Type I error in single-case experimental designs. Perspectives on Behavior Science 49(4):839–862 (2026).',
    url: 'https://doi.org/10.1007/s40614-026-00522-3',
  },
] as const

type RefId = (typeof TRIAL_REFS)[number]['id']
const refNumber = (id: RefId) => TRIAL_REFS.findIndex((r) => r.id === id) + 1

function Cite({ ids }: { ids: RefId[] }) {
  return (
    <sup className="cite">
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 && ','}
          <button type="button" aria-label={`Source ${refNumber(id)}: ${TRIAL_REFS[refNumber(id) - 1].text}`}
            onClick={() => {
              const el = document.getElementById(`tref-${id}`)
              if (!el) return
              el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
              el.focus({ preventScroll: true })
            }}>{refNumber(id)}</button>
        </span>
      ))}
    </sup>
  )
}

function Section({ id, icon: Icon, eyebrow, title, children }: { id: string; icon: typeof Info; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section className="explain-section" aria-labelledby={`${id}-h`} style={{ ['--accent' as string]: 'var(--plan-a)' }}>
      <div className="explain-rail" aria-hidden="true"><span className="explain-icon"><Icon /></span></div>
      <div className="explain-body">
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={`${id}-h`}>{title}</h2>
        {children}
      </div>
    </section>
  )
}

const pct = (x: number) => `${Math.round(x * 100)}%`
const autocorrelated = validation.nulls.find((n) => n.name.startsWith('Autocorrelated'))!
const hrvPower = validation.power.find((p) => p.label.startsWith('HRV-like') && p.label.includes('(1× target)'))!

/** A schematic, not data: the same person, two ways of asking the question. */
function LookBackDiagram() {
  const lookBack = [1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1]
  return (
    <figure className="trials-figure">
      <svg viewBox="0 0 420 152" role="img" aria-labelledby="lb-title lb-desc">
        <title id="lb-title">Looking back versus a planned experiment</title>
        <desc id="lb-desc">Top row: when you look back, the days you happened to skip late coffee are scattered and may share other causes, such as a calmer day. Bottom row: in a planned experiment, a coin flip decides which week is which, so other causes are spread evenly between the two plans.</desc>
        <text x="0" y="16" fontSize="14" fill="var(--text-2)">Looking back: you chose the days</text>
        {lookBack.map((v, i) => (
          <rect key={i} x={i * 30} y={24} width={24} height={30} rx={4}
            fill={v ? 'var(--plan-a-soft)' : 'var(--surface-2)'} stroke={v ? 'var(--plan-a)' : 'var(--border)'} />
        ))}
        <text x="0" y="86" fontSize="14" fill="var(--text-2)">Planned: a coin flip chose the weeks</text>
        {Array.from({ length: 14 }, (_, i) => {
          const a = i < 7
          return <rect key={i} x={i * 30} y={94} width={24} height={30} rx={4}
            fill={a ? 'var(--plan-a-soft)' : 'var(--surface-2)'} stroke={a ? 'var(--plan-a)' : 'var(--border)'} />
        })}
        <text x="98" y="142" textAnchor="middle" fontSize="13" fill="var(--text-2)">plan A block</text>
        <text x="308" y="142" textAnchor="middle" fontSize="13" fill="var(--text-2)">plan B block</text>
      </svg>
      <figcaption className="muted">Schematic, not data. Shaded squares are days without late coffee.</figcaption>
    </figure>
  )
}

export function TrialsView() {
  return (
    <div className="fade-in explainer trials">
      <header className="page-head explain-hero">
        <div>
          <p className="eyebrow"><Book /> Explainer</p>
          <h1>Experiments on yourself</h1>
          <p>Your data can show what goes together. A small, planned experiment can show what a habit actually does, for you. Here is why it works, and where its limits are. About a five-minute read.</p>
        </div>
      </header>

      <Section id="averages" icon={Flask} eyebrow="Why one person" title="Averages do not apply to everyone">
        <p>Large trials are built to estimate average effects. As three researchers put it: “Clinical trials provide good estimates of average effects. But averages do not apply to everyone.”<Cite ids={['kravitz2004']} /> The same treatment can produce different results in different people,<Cite ids={['kravitz2004']} /> and individual treatment effects cannot be estimated in ordinary parallel-group trials.<Cite ids={['kravitz2004']} /></p>
        <p>An <strong>n-of-1 trial</strong> treats one person as the whole study: the aim is to find out what works best for that individual.<Cite ids={['lillie2011']} /> It suits chronic conditions with easily measurable end points.<Cite ids={['lillie2011']} /> A daily habit and a number your wearable records every night fit that description well.</p>
      </Section>

      <Section id="lookback" icon={Wave} eyebrow="Why not just look back" title="Correlations in your own history can mislead">
        <p>When you look back, you chose which days had the habit, and those days often differ in other ways too. In a published case study of one person’s self-tracked data, the author notes that other factors “likely confounded the exposure-outcome relationships” in the analyses.<Cite ids={['daza2018']} /></p>
        <LookBackDiagram />
        <p>Randomizing the habit removes that problem by design: if the habit is assigned at random, the comparison is fair on average, which is what lets an n-of-1 study estimate an effect.<Cite ids={['daza2018']} /> Looking back still has a job: it can suggest possible cause-and-effect relationships worth testing in a randomized n-of-1 trial.<Cite ids={['daza2018']} /> That is how Pulse’s <a href={href('patterns')}>Patterns</a> page and the experiment builder fit together.</p>
      </Section>

      <Section id="design" icon={Calendar} eyebrow="How the plan works" title="Blocks, a coin flip and washout days">
        <p>Classic n-of-1 trials use randomization, washout and crossover periods:<Cite ids={['lillie2011']} /> the person crosses over from one option to the other, and the order is randomized.<Cite ids={['lillie2011']} /> Washout periods are used to combat carry-over, when one option’s effect lingers into the next.<Cite ids={['lillie2011']} /></p>
        <ul className="trials-list">
          <li><strong>Blocks of 3 to 7 days</strong>, in pairs: one block of plan A (the change), one of plan B (your usual).</li>
          <li><strong>A coin flip</strong>, made when you lock the plan, decides whether each pair starts with A or B.</li>
          <li><strong>Washout days</strong> at the start of each block are followed but not analyzed.</li>
          <li><strong>The next morning counts</strong>: a habit on Monday is judged by Monday night’s sleep and Tuesday morning’s readings.</li>
        </ul>
      </Section>

      <Section id="days" icon={Wave} eyebrow="Why the analysis is careful" title="Days are not independent">
        <p>Repeated measurements from one person are correlated over time, and ignoring that dependence can lead to wrong conclusions.<Cite ids={['lillie2011']} /> Standard methods such as t-tests and ordinary regression are expected to give too many false alarms on positively autocorrelated data.<Cite ids={['wolfe2026']} /></p>
        <p>A <strong>randomization test</strong> avoids this. It asks: if the habit did nothing, how often would the coin flips alone produce a gap as large as yours? In randomized designs it controls the false-alarm rate whether or not there is autocorrelation.<Cite ids={['wolfe2026']} /></p>
        <div className="facts">
          <div className="fact">
            <div className="fact-value num">{pct(autocorrelated.rate)}</div>
            <div className="fact-label">false alarms from Pulse’s randomization test in {validation.runs.toLocaleString('en-US')} simulated experiments where the habit did nothing</div>
          </div>
          <div className="fact">
            <div className="fact-value num">{pct(autocorrelated.naiveRate)}</div>
            <div className="fact-label">false alarms on the same data if every day is treated as independent</div>
          </div>
          <div className="fact">
            <div className="fact-value num">{pct(hrvPower.simulated)}</div>
            <div className="fact-label">of simulated experiments found a planted change of the planned size (the planner predicted {pct(hrvPower.predicted)})</div>
          </div>
        </div>
        <p className="trials-note">These three numbers come from Pulse’s own simulations of synthetic data (day-to-day correlation 0.5 for the first two), described in docs/EXPERIMENT-VALIDATION.md in the source code.</p>
      </Section>

      <Section id="limits" icon={Lock} eyebrow="Being honest" title="Locking the plan, and what an experiment cannot tell you">
        <p>Randomization tests also assume that the person does not change course in response to the data as it comes in.<Cite ids={['wolfe2026']} /> That is why Pulse locks the habit, outcome, plan and analysis with a timestamp before any results exist, and keeps results sealed until the plan ends. Ending early is allowed, but the result is then labeled exploratory.</p>
        <p>Blinding is considered arguably essential for n-of-1 trials,<Cite ids={['lillie2011']} /> and a habit like an evening walk cannot be blinded: you know which plan you are on, so expectations can play a part. Results apply to you, during the weeks you tested, and only to the outcome you chose.</p>
        <p><strong>“Inconclusive” is a real answer.</strong> It means the data cannot tell a small effect from none at all. You may simply not have enough weeks yet, or the effect may be smaller than day-to-day noise.</p>
      </Section>

      <div className="trials-cta card">
        <p><strong>Ready to try one?</strong> Pick a habit and an outcome; Pulse estimates how long it will take from your own data.</p>
        <a className="btn btn-primary" href={href('new')}><Flask size={17} /> Plan an experiment <Arrow size={16} /></a>
      </div>

      <DoctorNote />

      <section className="explain-refs card" aria-labelledby="trefs-h">
        <h2 id="trefs-h">Sources</h2>
        <p className="muted">Each source was opened and read while writing this page. Full list with notes in SOURCES.md.</p>
        <ol>
          {TRIAL_REFS.map((r) => (
            <li key={r.id} id={`tref-${r.id}`} tabIndex={-1}>{r.text} <a href={r.url} target="_blank" rel="noreferrer noopener">{r.url.replace(/^https:\/\//, '')}</a></li>
          ))}
        </ol>
      </section>
    </div>
  )
}
