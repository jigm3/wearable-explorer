# Design pitches

Five complete alternative looks for Pulse, built as a pivot deliverable. The current look stays the default.
None of them is saved: add `?style=<name>` before the `#` in the address to try one, and remove it to return.

| Style | Try it | In one line |
|---|---|---|
| Lab report | `?style=clinical` | Navy and white, squared corners, thin rules, small-caps section labels |
| Weekend magazine | `?style=editorial` | Serif headings and text on warm paper; cards become ruled sections |
| Lab notebook | `?style=notebook` | Graph paper, dashed borders, monospace headings, a highlighter for plan A |
| Soft and calm | `?style=calm` | Large borderless rounded cards, pill buttons, sage and lavender |
| Terminal | `?style=mono` | Monospace everywhere, square corners, heavy borders, amber plan A |

The gallery at `#/styles` (linked as “Design styles” in every page footer) shows a live preview of each one
in the current theme. On GitHub Pages, for example: `…/wearable-explorer/?style=editorial#/results`.

![The /styles gallery in the light theme: a card per style with a live preview, a pitch, what it feels like, its trade-off and buttons to try it](../screenshots/styles-desktop-light.png)

## How they are built

- Each style is one block in [`src/styles/styles.css`](../src/styles/styles.css): a dark set and a light set of
  the design tokens from `tokens.css` (backgrounds, text, borders, plan A/B colours, radius, font), plus a short list
  of component details (button shape, card borders, heading case). No page, chart or component has style-specific code,
  so every view, state and chart works in every style.
- `?style=` is read on each page load (`src/state/style.ts`) and set on `<html data-style>`. Unknown names are
  ignored. Nothing is stored.
- Fonts are bundled. Only *Weekend magazine* adds one (Source Serif 4, SIL Open Font License, via `@fontsource`);
  browsers download it only while that style is on. Nothing is fetched from another site.
- Every style has its own text-on-plan-A colour so the A letter stays readable on bright accents.

## Checks

- `tests/styles.test.ts`: the five names parse and nothing else does; each style/theme block (10 in all) defines the
  core tokens; text has at least 7:1 contrast on every background, secondary and tertiary text at least 4.5:1, the
  A letter at least 4.5:1 on plan A, plan A and the focus ring at least 3:1.
- `npx tsx scripts/a11y-audit.ts --style <name>`: the full axe-core audit (every page and experiment state,
  desktop and phone, both themes, with a keyboard focus sweep) run once per style. Results are in
  [the audit section](#accessibility-audit-per-style) below.
- `npx tsx scripts/screenshot.ts --style <name>` captures the views below into `screenshots/styles/`.

## The five styles

### Lab report (`?style=clinical`)

Navy and white, 6 px corners, no shadows, thin rules, a 3 px accent bar on the answer card and small-caps card titles. Plan A is a clear cyan-blue (dark) or deep sea blue (light).

- **Feels:** Serious and precise. The results page reads like a lab printout; dense Baseline charts look tidy.
- **Trade-off:** Colder than the default, and uppercase card titles are slower to scan. Its clinical look also borrows authority that a “not a medical device” app should not claim.

| Results report, dark | Results report, light | Today, phone (light) |
|---|---|---|
| ![Lab report: results report, desktop, dark theme](../screenshots/styles/clinical-results-report-desktop-dark.png) | ![Lab report: results report, desktop, light theme](../screenshots/styles/clinical-results-report-desktop-light.png) | ![Lab report: today's plan and check-in on a phone, light theme](../screenshots/styles/clinical-experiment-today-phone-light.png) |

More: [home](../screenshots/styles/clinical-experiment-intro-desktop-light.png), [plan calendar](../screenshots/styles/clinical-plan-calendar-desktop-dark.png), [sleep (Baseline)](../screenshots/styles/clinical-sleep-desktop-dark.png), [n-of-1 explainer](../screenshots/styles/clinical-trials-desktop-light.png); every view at both sizes and themes is in [`screenshots/styles/`](../screenshots/styles/).

### Weekend magazine (`?style=editorial`)

Source Serif 4 for headings and text, Inter for buttons, navigation and labels. Warm paper (light) or espresso (dark), cards become ruled sections with a heavy top rule, and plan A is terracotta.

- **Feels:** Unhurried. The verdict, the caveats and the n-of-1 explainer read as a considered write-up rather than a dashboard.
- **Trade-off:** Looks less like an app. Without card backgrounds, dense chart pages (Baseline) feel looser, and serif headings take more room on a phone.

| Results report, dark | Results report, light | Today, phone (light) |
|---|---|---|
| ![Weekend magazine: results report, desktop, dark theme](../screenshots/styles/editorial-results-report-desktop-dark.png) | ![Weekend magazine: results report, desktop, light theme](../screenshots/styles/editorial-results-report-desktop-light.png) | ![Weekend magazine: today's plan and check-in on a phone, light theme](../screenshots/styles/editorial-experiment-today-phone-light.png) |

More: [home](../screenshots/styles/editorial-experiment-intro-desktop-light.png), [plan calendar](../screenshots/styles/editorial-plan-calendar-desktop-dark.png), [sleep (Baseline)](../screenshots/styles/editorial-sleep-desktop-dark.png), [n-of-1 explainer](../screenshots/styles/editorial-trials-desktop-light.png); every view at both sizes and themes is in [`screenshots/styles/`](../screenshots/styles/).

### Lab notebook (`?style=notebook`)

Graph-paper background, dashed card borders with an offset “paper” shadow, monospace headings, and plan A as a highlighter (soft yellow fill, mustard marks).

- **Feels:** Playful and hands-on; matches the idea of running an experiment on yourself and keeping a log.
- **Trade-off:** The grid shows faintly behind charts, and the dashed borders compete with the charts’ own dashed lines and hollow washout dots. The novelty may wear off over a 16-week experiment.

| Results report, dark | Results report, light | Today, phone (light) |
|---|---|---|
| ![Lab notebook: results report, desktop, dark theme](../screenshots/styles/notebook-results-report-desktop-dark.png) | ![Lab notebook: results report, desktop, light theme](../screenshots/styles/notebook-results-report-desktop-light.png) | ![Lab notebook: today's plan and check-in on a phone, light theme](../screenshots/styles/notebook-experiment-today-phone-light.png) |

More: [home](../screenshots/styles/notebook-experiment-intro-desktop-light.png), [plan calendar](../screenshots/styles/notebook-plan-calendar-desktop-dark.png), [sleep (Baseline)](../screenshots/styles/notebook-sleep-desktop-dark.png), [n-of-1 explainer](../screenshots/styles/notebook-trials-desktop-light.png); every view at both sizes and themes is in [`screenshots/styles/`](../screenshots/styles/).

### Soft and calm (`?style=calm`)

26 px corners, no visible borders, pill buttons, sage-tinted backgrounds, a lavender plan A, and 16 px body text.

- **Feels:** The least stressful; the daily check-in on a phone feels gentle.
- **Trade-off:** Weaker structure: without borders, cards and sections blend together on dim or low-contrast screens, and the results page loses some hierarchy.

| Results report, dark | Results report, light | Today, phone (light) |
|---|---|---|
| ![Soft and calm: results report, desktop, dark theme](../screenshots/styles/calm-results-report-desktop-dark.png) | ![Soft and calm: results report, desktop, light theme](../screenshots/styles/calm-results-report-desktop-light.png) | ![Soft and calm: today's plan and check-in on a phone, light theme](../screenshots/styles/calm-experiment-today-phone-light.png) |

More: [home](../screenshots/styles/calm-experiment-intro-desktop-light.png), [plan calendar](../screenshots/styles/calm-plan-calendar-desktop-dark.png), [sleep (Baseline)](../screenshots/styles/calm-sleep-desktop-dark.png), [n-of-1 explainer](../screenshots/styles/calm-trials-desktop-light.png); every view at both sizes and themes is in [`screenshots/styles/`](../screenshots/styles/).

### Terminal (`?style=mono`)

JetBrains Mono everywhere, square corners, 2 px borders, uppercase headings and buttons, pure black or white, and an amber plan A.

- **Feels:** High contrast and no-nonsense; numbers line up everywhere.
- **Trade-off:** Long sentences (the verdict, the explainer) are tiring in monospace, and uppercase headings shout. The most niche of the five.

| Results report, dark | Results report, light | Today, phone (light) |
|---|---|---|
| ![Terminal: results report, desktop, dark theme](../screenshots/styles/mono-results-report-desktop-dark.png) | ![Terminal: results report, desktop, light theme](../screenshots/styles/mono-results-report-desktop-light.png) | ![Terminal: today's plan and check-in on a phone, light theme](../screenshots/styles/mono-experiment-today-phone-light.png) |

More: [home](../screenshots/styles/mono-experiment-intro-desktop-light.png), [plan calendar](../screenshots/styles/mono-plan-calendar-desktop-dark.png), [sleep (Baseline)](../screenshots/styles/mono-sleep-desktop-dark.png), [n-of-1 explainer](../screenshots/styles/mono-trials-desktop-light.png); every view at both sizes and themes is in [`screenshots/styles/`](../screenshots/styles/).

## Ranked recommendation

Judged on what Pulse is for: reading an honest answer in plain words (the results page), a quick daily check-in on a phone, keeping charts readable, and not looking more authoritative than a “not a medical device” tool should.

1. **Weekend magazine (`editorial`).** The best fit for the product’s main moment. A result is a paragraph, a few numbers and two caveats, and the serif and ruled sections make that read like a careful write-up, which suits “an honest answer, including ‘we can’t tell yet’”. It is also the most distinct from a fitness dashboard. Charts stay clean because cards lose their fill rather than gaining decoration. Fix before adopting: put card backgrounds back on the Baseline chart pages, and tighten heading sizes on phones.
2. **Lab report (`clinical`).** The safest change: closest to the default, the best data density, and every chart page looks orderly. It ranks second because its lab-printout look borrows medical authority, the opposite of Pulse’s calm “not a medical device” stance, and uppercase card titles slow scanning.
3. **Soft and calm (`calm`).** The nicest daily check-in, with big pill buttons and no visual noise, but the borderless cards weaken the structure of the results page, where hierarchy matters most.
4. **Lab notebook (`notebook`).** On theme and memorable, but the graph-paper grid and dashed borders compete with the charts (dashed reference lines, hollow washout dots), and that costs readability where it counts.
5. **Terminal (`mono`).** Very legible numbers and the highest contrast, but monospace, uppercase prose is tiring for the verdict and the explainer. Better as an optional theme for people who want it than as a direction.

**Recommendation: keep the current default** (as the brief requires) and, if Pulse gets a second look, test *Weekend magazine* with real users on the results and Learn pages first. Two small details are worth borrowing into the default regardless: Lab report’s accent bar on the answer card, which makes the verdict easy to find, and Soft and calm’s wider pill check-in buttons on phones. Neither has been applied; the default is unchanged.

## Accessibility audit per style

`npx tsx scripts/a11y-audit.ts --style <name>` runs the same audit as the default look: every page and experiment
state (no data, an experiment in progress, a finished one, each builder step, every Baseline, Lab and Learn page and this
gallery) at 1440×900 and 390×844 in both themes, with a keyboard focus sweep on desktop.

| Style | Page states | Serious or critical axe issues | Focus stops without a visible indicator |
|---|---:|---:|---:|
| Lab report (`clinical`) | 116 | 0 | 0 |
| Weekend magazine (`editorial`) | 116 | 0 | 0 |
| Lab notebook (`notebook`) | 116 | 0 | 0 |
| Soft and calm (`calm`) | 116 | 0 | 0 |
| Terminal (`mono`) | 116 | 0 | 0 |

The first pass found 16 contrast issues, all fixed before the run above: the red “Delete all my data” button and the
green “protocol unchanged” chip on the tinted paper of four light styles (and on the dark notebook’s hover tint), and
faded future dates on the plan calendar. Each style now sets darker status colours where needed, and future days fade
less in every style; `tests/styles.test.ts` guards those colours too.

