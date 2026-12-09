import { STYLES, type StyleName } from '../state/style'
import { href } from '../state/router'

// The five design pitches (pivot part 11). Each one changes only tokens and a few component details;
// docs/STYLE-PITCHES.md has full-page screenshots and the ranked recommendation.
export const STYLE_PITCHES: Record<StyleName, { title: string; pitch: string; feel: string; tradeoff: string }> = {
  clinical: {
    title: 'Lab report',
    pitch: 'Navy and white, squared-off corners, thin rules and small-caps section labels, like a printed lab result.',
    feel: 'Serious and precise; reads as data, not as a wellness app.',
    tradeoff: 'Colder; uppercase card titles are slower to scan.',
  },
  editorial: {
    title: 'Weekend magazine',
    pitch: 'Serif headings and body text on warm paper. Cards become ruled sections, so results read like an article.',
    feel: 'Unhurried; made for reading the verdict and the explainer in sentences.',
    tradeoff: 'Looks less like an app; dense chart pages feel looser.',
  },
  notebook: {
    title: 'Lab notebook',
    pitch: 'Graph-paper background, dashed borders, monospace headings and a highlighter for plan A days.',
    feel: 'Playful and hands-on; fits “an experiment on yourself”.',
    tradeoff: 'Busier behind charts; the novelty may wear off.',
  },
  calm: {
    title: 'Soft and calm',
    pitch: 'Large rounded cards without borders, pill buttons, sage greens and a lavender plan A.',
    feel: 'The least stressful for a daily check-in.',
    tradeoff: 'Weaker structure; cards can blend together on dim screens.',
  },
  mono: {
    title: 'Terminal',
    pitch: 'Monospace everywhere, square corners, heavy borders, uppercase headings and amber for plan A.',
    feel: 'High contrast and no-nonsense.',
    tradeoff: 'Long text is harder to read in monospace; headings shout.',
  },
}

const ORDER = 'ABBAABBA'.split('') as ('A' | 'B')[]

function Preview({ name }: { name: StyleName | 'default' }) {
  return (
    <div data-style-preview={name} aria-hidden="true">
      <div className="sp-bar"><span>Pulse</span><span className="chip">Day 39 of 112</span></div>
      <div className="card verdict">
        <span className="eyebrow">Result · synthetic example</span>
        <p className="sp-q">Does an evening walk change my HRV?</p>
        <div className="sp-strip">
          {ORDER.map((c, i) => <span key={i} className={`plan-block cond-${c}${i % 2 ? ' pair-end' : ''}`} />)}
        </div>
        <p className="sp-verdict">A clear difference</p>
        <div className="meter"><span className="on" /><span className="on" /><span /><span className="meter-label">Moderate evidence</span></div>
        <p className="sp-text">HRV was <strong className="num">3.9 ms higher</strong> after plan A days.</p>
      </div>
      <div className="sp-actions"><span className="btn btn-primary btn-small">Yes, I did</span><span className="btn btn-small">Not today</span></div>
    </div>
  )
}

export function StylesView({ current }: { current: StyleName | null }) {
  return (
    <div className="fade-in">
      <header className="page-head">
        <div>
          <p className="eyebrow">Design pitches</p>
          <h1>Five ways Pulse could look</h1>
          <p>
            Each style below is a complete alternative look for every page, in both light and dark themes. Open one to try it across the app; the
            address keeps <code>?style=</code> until you return to the default. Nothing is saved and nothing leaves this browser.
          </p>
        </div>
      </header>
      {current && (
        <p className="note">
          You are viewing this page in the <strong>{STYLE_PITCHES[current].title}</strong> style, so some of its details also show inside the
          previews. <a href="./#/styles">Open the gallery in the default style</a> for a clean comparison.
        </p>
      )}
      <div className="style-grid">
        <article className={`card style-card${current === null ? ' is-current' : ''}`}>
          <h2>Current default {current === null && <span className="chip">In use</span>}</h2>
          <Preview name="default" />
          <p className="pitch">Inter on deep slate (or white), rounded cards and a blue plan A. Kept as the default.</p>
          <div className="actions"><a className="btn btn-small" href="./#/">Use the default</a></div>
        </article>
        {STYLES.map((s) => (
          <article key={s} className={`card style-card${current === s ? ' is-current' : ''}`} aria-labelledby={`style-${s}`}>
            <h2 id={`style-${s}`}>{STYLE_PITCHES[s].title} <code className="chip">?style={s}</code>{current === s && <span className="chip">In use</span>}</h2>
            <Preview name={s} />
            <p className="pitch">{STYLE_PITCHES[s].pitch}</p>
            <dl>
              <dt>Feels</dt><dd>{STYLE_PITCHES[s].feel}</dd>
              <dt>Trade-off</dt><dd>{STYLE_PITCHES[s].tradeoff}</dd>
            </dl>
            <div className="actions">
              <a className="btn btn-primary btn-small" href={`?style=${s}${href('home')}`}>Try {STYLE_PITCHES[s].title}</a>
              <a className="btn btn-small" href={`?style=${s}${href('results')}`}>See a result</a>
            </div>
          </article>
        ))}
      </div>
      <p className="muted" style={{ marginTop: 18 }}>The recommendation and full-page screenshots are in <code>docs/STYLE-PITCHES.md</code> in the repository.</p>
    </div>
  )
}
