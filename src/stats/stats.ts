// Small, dependency-free statistics used by the Patterns view.
// References: Welch (1947) for unequal-variance t; Fisher z for correlation CIs;
// Benjamini & Hochberg (1995) for false discovery rate. Incomplete beta via the continued
// fraction in Numerical Recipes (Press et al.), as is standard.

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]
  let y = x
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5)
  let ser = 1.000000000190015
  for (const k of c) ser += k / ++y
  return -tmp + Math.log((2.5066282746310005 * ser) / x)
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 300, EPS = 3e-14, FPMIN = 1e-300
  const qab = a + b, qap = a + 1, qam = a - 1
  let c = 1, d = 1 - (qab * x) / qap
  if (Math.abs(d) < FPMIN) d = FPMIN
  d = 1 / d
  let h = d
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2))
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN
    d = 1 / d; h *= d * c
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2))
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < EPS) break
  }
  return h
}

/** Regularized incomplete beta I_x(a, b). */
export function incBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x))
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b
}

/** Student t CDF. */
export function tCdf(t: number, df: number): number {
  const x = df / (df + t * t)
  const tail = 0.5 * incBeta(x, df / 2, 0.5)
  return t >= 0 ? 1 - tail : tail
}

/** Two-sided p-value for a t statistic. */
export function tPValue(t: number, df: number): number {
  return Math.min(1, incBeta(df / (df + t * t), df / 2, 0.5))
}

/** Inverse Student t CDF by bisection (accurate to ~1e-10; fast enough for a handful of calls). */
export function tQuantile(p: number, df: number): number {
  let lo = -1000, hi = 1000
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2
    if (tCdf(mid, df) < p) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 erf approximation, |error| < 1.5e-7). */
export function normCdf(z: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2)
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const meanOf = (xs: number[]) => sum(xs) / xs.length
const varOf = (xs: number[]) => { const m = meanOf(xs); return sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1) }

export interface DiffResult {
  /** mean(a) − mean(b) */
  diff: number
  ci: [number, number]
  p: number
  df: number
  /** Hedges' g (bias-corrected standardized difference). */
  g: number
  nA: number
  nB: number
  meanA: number
  meanB: number
}

/** Welch's unequal-variance t-test with a 95 % CI for mean(a) − mean(b). */
export function welch(a: number[], b: number[], level = 0.95): DiffResult {
  const nA = a.length, nB = b.length
  const mA = meanOf(a), mB = meanOf(b)
  const vA = varOf(a), vB = varOf(b)
  const se = Math.sqrt(vA / nA + vB / nB)
  const df = (vA / nA + vB / nB) ** 2 / ((vA / nA) ** 2 / (nA - 1) + (vB / nB) ** 2 / (nB - 1))
  const diff = mA - mB
  const t = diff / se
  const q = tQuantile(1 - (1 - level) / 2, df)
  const sp = Math.sqrt(((nA - 1) * vA + (nB - 1) * vB) / (nA + nB - 2))
  const J = 1 - 3 / (4 * (nA + nB) - 9)
  return { diff, ci: [diff - q * se, diff + q * se], p: tPValue(t, df), df, g: (diff / sp) * J, nA, nB, meanA: mA, meanB: mB }
}

export interface CorrResult { r: number; ci: [number, number]; p: number; n: number }

/** Pearson correlation with a Fisher-z 95 % CI and a t-test p-value. */
export function pearson(x: number[], y: number[], level = 0.95): CorrResult {
  const n = x.length
  const mx = meanOf(x), my = meanOf(y)
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy }
  const r = sxy / Math.sqrt(sxx * syy)
  const z = Math.atanh(Math.max(-0.999999, Math.min(0.999999, r)))
  const zq = Math.abs(quantileNormal(1 - (1 - level) / 2))
  const se = 1 / Math.sqrt(n - 3)
  const t = (r * Math.sqrt(n - 2)) / Math.sqrt(Math.max(1e-12, 1 - r * r))
  return { r, ci: [Math.tanh(z - zq * se), Math.tanh(z + zq * se)], p: tPValue(t, n - 2), n }
}

export function quantileNormal(p: number): number {
  let lo = -10, hi = 10
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (normCdf(mid) < p) lo = mid; else hi = mid }
  return (lo + hi) / 2
}

/** Benjamini–Hochberg adjusted p-values (q-values), in the input order. */
export function benjaminiHochberg(ps: number[]): number[] {
  const m = ps.length
  const order = ps.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p)
  const q = new Array<number>(m)
  let min = 1
  for (let k = m - 1; k >= 0; k--) {
    min = Math.min(min, (order[k].p * m) / (k + 1))
    q[order[k].i] = min
  }
  return q
}
