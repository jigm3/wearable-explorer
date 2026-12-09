import { useMemo, useState } from 'react'
import { Arrow, Back, Check, Info, Lock } from '../../components/Icons'
import { fmtDate } from '../../lib/series'
import { addDays, weekday } from '../../lib/time'
import type { Dataset } from '../../model/types'
import { href } from '../../state/router'
import {
  BLOCK_DAYS, MAX_PAIRS, MIN_PAIRS, MIN_PAIRS_WITH_SECONDARY, WASHOUT_DAYS, baselineVariability, chooseMeasure, durationWords, estimateDuration, makeDesign, newSeed, powerFor,
} from '../../experiment/design'
import { defaultAnalysisPlan, localToday, type Protocol } from '../../experiment/protocol'
import {
  HABITS, OUTCOMES, availableOutcomes, conditionLabels, defaultSettings, habitById, inSentence, outcomeById, outcomeName, type HabitId, type OutcomeId,
} from '../../experiment/templates'
import { describeAnalysis } from '../../experiment/words'
import type { BuilderPrefill } from '../../experiment/prefill'
import { ConditionTag, HABIT_ICON, PlanStrip, TimeCommitment } from './parts'
import { DoctorNote } from './Home'

const STEPS = ['Habit', 'Outcome', 'Design', 'Lock'] as const

type StartChoice = 'today' | 'tomorrow' | 'monday'

function startDateFor(choice: StartChoice, today: string): string {
  if (choice === 'today') return today
  if (choice === 'tomorrow') return addDays(today, 1)
  const wd = weekday(today)
  return addDays(today, ((8 - wd) % 7) || 7)
}

/** Why the plan uses readings taken while asleep (Apple Watch HRV or heart rate). */
export function MeasureNote({ outcomeId }: { outcomeId: OutcomeId }) {
  return (
    <p className="note" style={{ marginTop: 14 }}>
      <Info />
      <span>
        <strong>Measured overnight.</strong>{' '}
        {outcomeId === 'rhr'
          ? <>Apple’s daily resting heart rate is estimated from inactive readings throughout the day, so it is not really a next-morning measure. Pulse uses your average heart rate between falling asleep and waking instead.</>
          : <>Apple Watch records HRV automatically, and how often depends on how still you are. Pulse uses only the readings taken between falling asleep and waking, so daytime activity doesn’t mix in.</>}
        {' '}Nights with too few readings use the daily value instead, and the results say how many did.
      </span>
    </p>
  )
}

export function Builder({ ds, onRegister, hasCurrent, prefill }: { ds: Dataset | null; onRegister: (p: Protocol) => Promise<unknown>; hasCurrent: boolean; prefill?: BuilderPrefill | null }) {
  const pre = prefill ?? null
  const [step, setStep] = useState(pre?.step ?? 0)
  const [habitId, setHabitId] = useState<HabitId | null>(pre?.habitId ?? null)
  const [settings, setSettings] = useState<Record<string, string>>(pre?.settings ?? {})
  const [outcomeId, setOutcomeId] = useState<OutcomeId | null>(pre?.outcomeId ?? null)
  const [delta, setDelta] = useState<number | null>(pre?.delta ?? null)
  const [secondaryId, setSecondaryId] = useState<OutcomeId | null>(null)
  const [blockDays, setBlockDays] = useState(pre?.blockDays ?? 7)
  const [washoutDays, setWashoutDays] = useState(pre?.washoutDays ?? 1)
  const [pairsChoice, setPairsChoice] = useState<number | null>(pre?.pairs ?? null)
  const [startChoice, setStartChoice] = useState<StartChoice>('monday')
  const [understood, setUnderstood] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const today = localToday()
  const habit = habitId ? habitById(habitId)! : null
  const outcome = outcomeId ? outcomeById(outcomeId)! : null
  const outcomes = availableOutcomes(ds)
  const smallest = delta ?? outcome?.defaultDelta ?? 0
  // A repeat keeps the earlier run's measure, so the runs answer the same question.
  const measure = useMemo(() => (pre?.measure && outcomeId === pre.outcomeId ? pre.measure : ds && outcomeId ? chooseMeasure(ds, outcomeId) : 'daily'), [ds, outcomeId, pre])
  const variability = useMemo(() => (ds && outcomeId ? baselineVariability(ds, outcomeId, undefined, 120, measure) : null), [ds, outcomeId, measure])
  // E4: a second outcome makes the main one meet Holm's first step (α/2), so the plan is sized for that.
  const secondary = secondaryId && secondaryId !== outcomeId ? outcomeById(secondaryId)! : null
  const alphaMain = secondary ? 0.025 : 0.05
  const minPairs = secondary ? MIN_PAIRS_WITH_SECONDARY : MIN_PAIRS
  const measure2 = useMemo(() => (ds && secondary ? chooseMeasure(ds, secondary.id) : 'daily'), [ds, secondary])
  const estimate = useMemo(() => (variability && outcome ? estimateDuration(variability, smallest, blockDays, washoutDays, alphaMain) : null), [variability, outcome, smallest, blockDays, washoutDays, alphaMain])
  const pairs = Math.max(minPairs, pairsChoice ?? estimate?.pairs ?? 8)
  const power = estimate ? powerFor(pairs, smallest, estimate.sdDiff, alphaMain) : 0
  const startDate = startDateFor(startChoice, today)
  const preview = makeDesign({ blockDays, washoutDays, pairs, startDate, seed: 0 })
  const labels = habit ? conditionLabels(habit, settings) : null
  const oName = outcome ? outcomeName(outcome, ds?.hrvMethod, measure) : ''
  const oLower = inSentence(oName)

  if (!ds) {
    return (
      <div className="fade-in narrow">
        <a className="back-link" href={href('home')}><Back size={16} /> Experiment</a>
        <h1 style={{ marginTop: 12 }}>First, import your data</h1>
        <p className="muted" style={{ marginTop: 8 }}>Pulse plans the experiment from your own day-to-day variability, so it needs a few weeks of wearable data first.</p>
        <a className="btn btn-primary" style={{ marginTop: 20 }} href={href('import')}>Import data</a>
      </div>
    )
  }

  const canNext = [!!habit, !!outcome && !!variability, !!estimate, understood][step]

  const lock = async () => {
    if (!habit || !outcome || !variability || !estimate || !labels) return
    setSaving(true)
    setError(null)
    try {
      const design = makeDesign({ blockDays, washoutDays, pairs, startDate, seed: newSeed() })
      const protocol: Protocol = {
        version: 1,
        habit: { id: habit.id, settings, change: labels.change, usual: labels.usual },
        outcome: { id: outcome.id, name: oName, unit: outcome.unit, smallestChange: smallest, measure },
        design,
        analysis: { ...defaultAnalysisPlan(design), ...(secondary ? { multiplicity: 'holm' as const } : {}) },
        ...(secondary ? { secondary: { id: secondary.id, name: outcomeName(secondary, ds.hrvMethod, measure2), unit: secondary.unit, smallestChange: secondary.defaultDelta, measure: measure2 } } : {}),
        baseline: { ...variability, source: ds.label },
        estimate: { recommendedPairs: estimate.pairs, power: Math.round(power * 1000) / 1000 },
        ...(pre?.repeatOf && habit.id === pre.habitId && outcome.id === pre.outcomeId ? { repeatOf: pre.repeatOf } : {}),
      }
      await onRegister(protocol)
      location.hash = '#/'
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setSaving(false)
    }
  }

  return (
    <div className="fade-in builder">
      <a className="back-link" href={href('home')}><Back size={16} /> Experiment</a>
      <div className="page-head" style={{ marginTop: 10 }}>
        <div>
          <span className="eyebrow">Plan an experiment</span>
          <h1 style={{ marginTop: 8 }}>{['Which habit do you want to test?', 'What should it be judged on?', 'How long, and in what pattern?', 'Lock the plan before any results'][step]}</h1>
        </div>
      </div>
      {pre && <p className="note prefill-note" style={{ marginBottom: 14 }}><Info /><span>{pre.title}</span></p>}
      <ol className="stepper" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
            <span className="stepper-dot" aria-hidden="true">{i < step ? <Check size={13} /> : i + 1}</span>{s}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section aria-label="Habit">
          {!pre && <div style={{ marginBottom: 16 }}><TimeCommitment ds={ds} compact /></div>}
          <div className="choice-grid" role="radiogroup" aria-label="Habit templates">
            {HABITS.map((h) => {
              const Icon = HABIT_ICON[h.id]
              const on = h.id === habitId
              return (
                <button key={h.id} role="radio" aria-checked={on} className={`card choice${on ? ' on' : ''}`}
                  onClick={() => { setHabitId(h.id); setSettings(defaultSettings(h)) }}>
                  <span className="choice-icon"><Icon size={18} /></span>
                  <span className="choice-title">{h.name}</span>
                  <span className="choice-sub">{h.blurb}</span>
                  {on && <span className="choice-check" aria-hidden="true"><Check size={14} /></span>}
                </button>
              )
            })}
          </div>
          {habit && labels && (
            <div className="card" style={{ marginTop: 16 }}>
              {habit.params.length > 0 && (
                <div className="row" style={{ gap: 16, marginBottom: 14 }}>
                  {habit.params.map((p) => (
                    <label key={p.id} className="field">
                      <span>{p.label}</span>
                      <select value={settings[p.id]} onChange={(e) => setSettings({ ...settings, [p.id]: e.target.value })}>
                        {p.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              <div className="ab-pair">
                <div><ConditionTag c="A" /><p>{labels.change}</p></div>
                <div><ConditionTag c="B" /><p>{labels.usual}</p></div>
              </div>
              <ul className="tips">
                {habit.tips.map((t) => <li key={t}>{t}</li>)}
                {habit.caveat && <li><strong>{habit.caveat}</strong></li>}
              </ul>
            </div>
          )}
          <p className="faint" style={{ fontSize: 13, marginTop: 14 }}>
            Pulse only offers these everyday habits. Experiments with medication, supplements, diets, fasting or weight are not supported: talk to a clinician about those.
          </p>
        </section>
      )}

      {step === 1 && (
        <section aria-label="Outcome">
          <div className="choice-grid choice-grid-4" role="radiogroup" aria-label="Outcomes">
            {OUTCOMES.map((o) => {
              const available = outcomes.some((x) => x.id === o.id)
              const on = o.id === outcomeId
              return (
                <button key={o.id} role="radio" aria-checked={on} disabled={!available} className={`card choice${on ? ' on' : ''}`}
                  onClick={() => { setOutcomeId(o.id); setDelta(null); setPairsChoice(null); if (secondaryId === o.id) setSecondaryId(null) }}>
                  <span className="choice-title">{outcomeName(o, ds.hrvMethod)}</span>
                  <span className="choice-sub">{available ? o.describe : 'Not in this export (needs WHOOP data).'}</span>
                  {on && <span className="choice-check" aria-hidden="true"><Check size={14} /></span>}
                </button>
              )
            })}
          </div>
          {outcome && (
            <div className="card" style={{ marginTop: 16 }}>
              <h2>What is the smallest change that would matter to you?</h2>
              <p className="muted" style={{ marginTop: 6, fontSize: 14 }}>
                The plan is sized to detect a difference this big. Smaller differences may exist, but would need a longer experiment to see.
              </p>
              <div className="seg" role="group" aria-label="Smallest change that matters" style={{ marginTop: 12 }}>
                {outcome.deltaOptions.map((d) => (
                  <button key={d} className={d === smallest ? 'on' : ''} aria-pressed={d === smallest} onClick={() => { setDelta(d); setPairsChoice(null) }}>{d} {outcome.unitWord}</button>
                ))}
              </div>
              {!variability && <p className="note" style={{ marginTop: 14 }}><Info /> <span>There are fewer than 21 days of {oLower} in the last 120 days of this export, which is too few to plan from. Pick another outcome or import a longer export.</span></p>}
              {measure === 'overnight' && <MeasureNote outcomeId={outcome.id} />}
              {variability && (
                <p className="muted" style={{ marginTop: 14, fontSize: 14 }}>
                  Your baseline ({fmtDate(addDays(variability.from, 1))} – {fmtDate(addDays(variability.to, 1), { month: 'short', day: 'numeric', year: 'numeric' })}): {oLower} averaged <span className="num">{variability.mean.toFixed(outcome.digits)} {outcome.unit}</span> and typically varied by <span className="num">±{variability.sd.toFixed(outcome.digits)} {outcome.unit}</span> from one day to the next.
                </p>
              )}
            </div>
          )}
          {outcome && variability && (
            <div className="card" style={{ marginTop: 16 }}>
              <h2>Also watch a second outcome? <span className="faint" style={{ fontWeight: 400 }}>(optional)</span></h2>
              <p className="muted" style={{ marginTop: 6, fontSize: 14 }}>
                Declared now, before any results. {oName} still decides the answer; the second outcome is reported next to it. Checking two outcomes raises the bar for each (a Holm correction, so a lucky result on one of two doesn’t count as an answer), which makes the plan a little longer.
              </p>
              <div className="seg" role="group" aria-label="Second outcome" style={{ marginTop: 12 }}>
                <button className={!secondary ? 'on' : ''} aria-pressed={!secondary} onClick={() => { setSecondaryId(null); setPairsChoice(null) }}>None</button>
                {outcomes.filter((x) => x.id !== outcome.id).map((x) => (
                  <button key={x.id} className={secondary?.id === x.id ? 'on' : ''} aria-pressed={secondary?.id === x.id} onClick={() => { setSecondaryId(x.id); setPairsChoice(null) }}>{outcomeName(x, ds.hrvMethod)}</button>
                ))}
              </div>
              {secondary && <p className="faint" style={{ fontSize: 13, marginTop: 10 }}>{outcomeName(secondary, ds.hrvMethod, measure2)} is reported with {secondary.defaultDelta} {secondary.unitWord} as the smallest change that matters.</p>}
            </div>
          )}
          <p className="faint" style={{ fontSize: 13, marginTop: 14 }}>Each day’s habit is matched with the next morning’s measurement: the night that follows it, and the heart data recorded overnight.</p>
        </section>
      )}

      {step === 2 && outcome && variability && estimate && (
        <section aria-label="Design" className="stack">
          <div className="card">
            <div className="design-controls">
              <div>
                <span className="field-label" id="lbl-block">Block length</span>
                <div className="seg" role="group" aria-labelledby="lbl-block">
                  {BLOCK_DAYS.map((d) => (
                    <button key={d} className={d === blockDays ? 'on' : ''} aria-pressed={d === blockDays} onClick={() => { setBlockDays(d); if (d - washoutDays < 2) setWashoutDays(Math.max(0, d - 2)); setPairsChoice(null) }}>{d} days</button>
                  ))}
                </div>
              </div>
              <div>
                <span className="field-label" id="lbl-wash">Washout days per block</span>
                <div className="seg" role="group" aria-labelledby="lbl-wash">
                  {WASHOUT_DAYS.map((d) => (
                    <button key={d} disabled={blockDays - d < 2} className={d === washoutDays ? 'on' : ''} aria-pressed={d === washoutDays} onClick={() => { setWashoutDays(d); setPairsChoice(null) }}>{d}</button>
                  ))}
                </div>
              </div>
              <div>
                <span className="field-label" id="lbl-start">Start</span>
                <div className="seg" role="group" aria-labelledby="lbl-start">
                  {(['today', 'tomorrow', 'monday'] as const).map((c) => (
                    <button key={c} className={c === startChoice ? 'on' : ''} aria-pressed={c === startChoice} onClick={() => setStartChoice(c)}>{c === 'today' ? 'Today' : c === 'tomorrow' ? 'Tomorrow' : 'Next Monday'}</button>
                  ))}
                </div>
              </div>
            </div>
            <p className="muted" style={{ fontSize: 13.5, marginTop: 12 }}>
              Plan A and plan B alternate in blocks; a coin flip decides which comes first in each pair. Washout days are lived on the new plan but not analyzed, so the previous block’s habit has time to wear off.
              {blockDays === 7 ? ' One-week blocks give every block the same mix of weekdays and weekends.' : ' Blocks shorter than a week mix weekdays and weekends unevenly; the randomization keeps that fair, but it adds noise.'}
            </p>
          </div>

          <div className="card estimate">
            <span className="eyebrow">Duration estimate</span>
            <p className="estimate-headline">
              {estimate.underpowered
                ? <>Even {MAX_PAIRS} pairs ({durationWords(MAX_PAIRS * 2 * blockDays)}) would give only a <span className="num">{Math.round(estimate.power * 100)}%</span> chance of detecting a {smallest} {outcome.unitWord} change.</>
                : <>{durationWords(estimate.days).replace(/^a/, 'A')} to detect a {smallest} {outcome.unitWord} change in {oLower}.</>}
            </p>
            <p className="muted" style={{ fontSize: 14 }}>
              Your {oLower} varies by about <span className="num">±{variability.sd.toFixed(outcome.digits)} {outcome.unit}</span> from day to day, {variability.rho >= 0.1
                ? <> and one day tends to resemble the next (lag-1 autocorrelation <span className="num">{variability.rho.toFixed(2)}</span>), so a single block’s average is still noisy.</>
                : <> with little carry-over from one day to the next (lag-1 autocorrelation <span className="num">{variability.rho.toFixed(2)}</span>), but a single block’s average is still noisy.</>}
              {!estimate.underpowered && <> With {estimate.pairs} pairs of {blockDays}-day blocks, the chance of a clear result is about <span className="num">{Math.round(estimate.power * 100)}%</span> if the true change is {smallest} {outcome.unitWord}.</>}
              {estimate.underpowered && <> Consider a larger change worth detecting, or a less noisy outcome.</>}
            </p>
            <div className="pairs-picker">
              <span className="field-label" id="lbl-pairs">Pairs of blocks</span>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-small" aria-label="Fewer pairs" disabled={pairs <= minPairs} onClick={() => setPairsChoice(pairs - 1)}>−</button>
                <output aria-labelledby="lbl-pairs" className="num pairs-value">{pairs}</output>
                <button className="btn btn-small" aria-label="More pairs" disabled={pairs >= MAX_PAIRS} onClick={() => setPairsChoice(pairs + 1)}>+</button>
                <span className="muted" style={{ fontSize: 14 }}>
                  <span className="num">{pairs * 2 * blockDays}</span> days ({durationWords(pairs * 2 * blockDays)}), <span className="num">{Math.round(power * 100)}%</span> chance to detect {smallest} {outcome.unitWord}
                  {pairs === minPairs && <> · {minPairs} pairs is the minimum{secondary ? ' with a second outcome' : ''}: with fewer, no result could ever be clear</>}
                </span>
              </div>
            </div>
            <PlanStrip design={preview} hideOrder />
          </div>
        </section>
      )}

      {step === 3 && habit && labels && outcome && estimate && variability && (
        <section aria-label="Lock" className="stack">
          <div className="card lock-summary">
            <dl>
              <div><dt>Habit</dt><dd>{habit.name}</dd></div>
              <div><dt>Plan A (the change)</dt><dd>{labels.change}</dd></div>
              <div><dt>Plan B (your usual)</dt><dd>{labels.usual}</dd></div>
              <div><dt>Outcome</dt><dd>{oName}, {measure === 'overnight' ? 'the night after each day' : 'the morning after each day'}</dd></div>
              {measure === 'overnight' && <div><dt>Measured</dt><dd>Average of the {outcome.id === 'hrv' ? 'HRV' : 'heart-rate'} readings taken between falling asleep and waking; a night with too few readings uses that day’s daily value</dd></div>}
              <div><dt>Smallest change that matters</dt><dd>{smallest} {outcome.unitWord}</dd></div>
              {secondary && <div><dt>Second outcome</dt><dd>{outcomeName(secondary, ds.hrvMethod, measure2)} (smallest change {secondary.defaultDelta} {secondary.unitWord}), reported alongside; it never changes the answer</dd></div>}
              <div><dt>Design</dt><dd>{pairs} pairs of {blockDays}-day blocks, {washoutDays} washout day{washoutDays === 1 ? '' : 's'} each, order randomized per pair</dd></div>
              <div><dt>Dates</dt><dd>{fmtDate(startDate, { weekday: 'short', month: 'long', day: 'numeric' })} to {fmtDate(addDays(startDate, pairs * 2 * blockDays - 1), { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })}</dd></div>
              <div><dt>Analysis</dt><dd>{describeAnalysis({ ...defaultAnalysisPlan({ blockDays, washoutDays }), ...(secondary ? { multiplicity: 'holm' as const } : {}) }, oLower, pairs, secondary ? inSentence(outcomeName(secondary, ds.hrvMethod, measure2)) : undefined)}</dd></div>
            </dl>
          </div>
          <div className="note"><Lock /><span>Locking stamps the plan with today’s date and time and a fingerprint of its exact contents. After that, the habit, outcome, design and analysis cannot be edited, and the comparison stays sealed until the last day. You can still end early, but the results are then labeled exploratory.</span></div>
          <label className="check-row">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
            <span>I understand the plan is locked once I start{hasCurrent ? ', and that my current experiment will be put away (its report stays available)' : ''}.</span>
          </label>
          <DoctorNote />
          {error && <p className="note error-box" role="alert"><Info /> <span>{error}</span></p>}
        </section>
      )}

      <div className="builder-nav">
        {step > 0 ? <button className="btn" onClick={() => setStep(step - 1)}><Back size={16} /> Back</button> : <span />}
        {step < 3
          ? <button className="btn btn-primary" disabled={!canNext} onClick={() => setStep(step + 1)}>Next <Arrow size={16} /></button>
          : <button className="btn btn-primary" disabled={!understood || saving} onClick={lock}><Lock size={16} /> {saving ? 'Locking…' : 'Lock plan and start'}</button>}
      </div>
    </div>
  )
}
