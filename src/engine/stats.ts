/**
 * Reusable, deterministic, independently testable statistical primitives
 * for the MEDPULSE AI Healthcare Intelligence & Evidence Engine.
 * All functions safely preserve missingness (null / undefined / NaN) without silent mutation.
 */

export type NullableNumber = number | null | undefined;

export function validNumbers(values: NullableNumber[]): number[] {
  const out: number[] = [];
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) out.push(v);
  }
  return out;
}

export function sum(values: NullableNumber[]): number {
  let acc = 0;
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) acc += v;
  }
  return acc;
}

export function mean(values: NullableNumber[]): number | null {
  const valid = validNumbers(values);
  if (valid.length === 0) return null;
  return sum(valid) / valid.length;
}

export function median(values: NullableNumber[]): number | null {
  const valid = validNumbers(values).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}

export function weightedMean(
  items: Array<{ value: NullableNumber; weight: NullableNumber }>,
): number | null {
  let num = 0;
  let den = 0;
  for (const it of items) {
    if (
      typeof it.value === 'number' &&
      Number.isFinite(it.value) &&
      typeof it.weight === 'number' &&
      Number.isFinite(it.weight) &&
      it.weight > 0
    ) {
      num += it.value * it.weight;
      den += it.weight;
    }
  }
  return den > 0 ? num / den : null;
}

export function percentagePointChange(
  before: NullableNumber,
  after: NullableNumber,
): number | null {
  if (
    typeof before !== 'number' ||
    !Number.isFinite(before) ||
    typeof after !== 'number' ||
    !Number.isFinite(after)
  ) {
    return null;
  }
  return after - before;
}

export interface SafeRelativeChange {
  valuePct: number | null;
  defined: boolean;
  reason?: string;
}

/**
 * Strictly guards zero and negative baselines so misleading relative percentages are never generated.
 */
export function relativePercentChange(
  before: NullableNumber,
  after: NullableNumber,
): SafeRelativeChange {
  if (
    typeof before !== 'number' ||
    !Number.isFinite(before) ||
    typeof after !== 'number' ||
    !Number.isFinite(after)
  ) {
    return { valuePct: null, defined: false, reason: 'Missing baseline or comparison value.' };
  }
  if (before <= 0) {
    return {
      valuePct: null,
      defined: false,
      reason:
        before === 0
          ? 'Relative percentage change is undefined for a zero baseline; use absolute change.'
          : 'Relative percentage change is misleading for a negative baseline; use absolute change.',
    };
  }
  return {
    valuePct: ((after - before) / before) * 100,
    defined: true,
  };
}

export function ranking<T>(
  items: T[],
  selector: (item: T) => NullableNumber,
  direction: 'desc' | 'asc' = 'desc',
): Array<{ item: T; value: number; rank: number }> {
  const valid = items
    .map((item) => ({ item, value: selector(item) }))
    .filter((x): x is { item: T; value: number } => typeof x.value === 'number' && Number.isFinite(x.value));

  valid.sort((a, b) => (direction === 'desc' ? b.value - a.value : a.value - b.value));
  return valid.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

function rankArray(vals: number[]): number[] {
  const indexed = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(vals.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avg;
    i = j + 1;
  }
  return ranks;
}

function logGamma(z: number): number {
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  const zm = z - 1;
  let x = p[0];
  for (let i = 1; i < p.length; i++) x += p[i] / (zm + i);
  const t = zm + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
}

function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export interface CorrelationResult {
  pearsonR: number | null;
  spearmanRho: number | null;
  pValue: number | null;
  pValueDisplay: string;
  sampleSize: number;
  droppedPairs: number;
  caveat: string;
}

export function correlation(xs: NullableNumber[], ys: NullableNumber[]): CorrelationResult {
  const len = Math.min(xs.length, ys.length);
  const px: number[] = [];
  const py: number[] = [];
  let droppedPairs = 0;
  for (let i = 0; i < len; i++) {
    const a = xs[i];
    const b = ys[i];
    if (typeof a === 'number' && Number.isFinite(a) && typeof b === 'number' && Number.isFinite(b)) {
      px.push(a);
      py.push(b);
    } else {
      droppedPairs++;
    }
  }
  const n = px.length;
  const caveat =
    'Correlation measures statistical association only and does not prove causation; shared structural or pandemic shocks may drive both variables.';
  if (n < 3) {
    return {
      pearsonR: null,
      spearmanRho: null,
      pValue: null,
      pValueDisplay: 'N/A (n < 3)',
      sampleSize: n,
      droppedPairs,
      caveat,
    };
  }

  const calcPearson = (a: number[], b: number[]): number => {
    const ma = sum(a) / a.length;
    const mb = sum(b) / b.length;
    let num = 0;
    let da = 0;
    let db = 0;
    for (let i = 0; i < a.length; i++) {
      const xa = a[i] - ma;
      const yb = b[i] - mb;
      num += xa * yb;
      da += xa * xa;
      db += yb * yb;
    }
    const den = Math.sqrt(da * db);
    return den > 0 ? num / den : 0;
  };

  const r = calcPearson(px, py);
  const rho = calcPearson(rankArray(px), rankArray(py));
  const clamped = Math.max(-0.999999999, Math.min(0.999999999, r));
  const df = n - 2;
  const t = Math.abs(clamped) * Math.sqrt(df / (1 - clamped * clamped));
  const pVal = regularizedIncompleteBeta(df / 2, 0.5, df / (df + t * t));
  return {
    pearsonR: Number(r.toFixed(4)),
    spearmanRho: Number(rho.toFixed(4)),
    pValue: pVal,
    pValueDisplay: pVal < 0.0001 ? 'p < 0.0001' : `p = ${pVal.toFixed(4)}`,
    sampleSize: n,
    droppedPairs,
    caveat,
  };
}

export interface PeriodComparisonResult {
  beforeMean: number | null;
  afterMean: number | null;
  absoluteChange: number | null;
  relativeChange: SafeRelativeChange;
  beforeSampleSize: number;
  afterSampleSize: number;
  unit: string;
}

export function periodComparison(
  beforeValues: NullableNumber[],
  afterValues: NullableNumber[],
  unit: string,
): PeriodComparisonResult {
  const bValid = validNumbers(beforeValues);
  const aValid = validNumbers(afterValues);
  const beforeMean = mean(bValid);
  const afterMean = mean(aValid);
  const absoluteChange = percentagePointChange(beforeMean, afterMean);
  const relativeChange = relativePercentChange(beforeMean, afterMean);
  return {
    beforeMean: beforeMean !== null ? Number(beforeMean.toFixed(3)) : null,
    afterMean: afterMean !== null ? Number(afterMean.toFixed(3)) : null,
    absoluteChange: absoluteChange !== null ? Number(absoluteChange.toFixed(3)) : null,
    relativeChange: {
      ...relativeChange,
      valuePct:
        relativeChange.valuePct !== null ? Number(relativeChange.valuePct.toFixed(2)) : null,
    },
    beforeSampleSize: bValid.length,
    afterSampleSize: aValid.length,
    unit,
  };
}

export interface TrendSlopeResult {
  slopePerStep: number | null;
  intercept: number | null;
  r2: number | null;
  sampleSize: number;
}

export function trendSlope(points: Array<{ x: number; y: NullableNumber }>): TrendSlopeResult {
  const valid = points.filter(
    (p): p is { x: number; y: number } =>
      Number.isFinite(p.x) && typeof p.y === 'number' && Number.isFinite(p.y),
  );
  const n = valid.length;
  if (n < 2) return { slopePerStep: null, intercept: null, r2: null, sampleSize: n };

  const mx = sum(valid.map((p) => p.x)) / n;
  const my = sum(valid.map((p) => p.y)) / n;
  let num = 0;
  let den = 0;
  for (const p of valid) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) * (p.x - mx);
  }
  if (den === 0) return { slopePerStep: 0, intercept: my, r2: 0, sampleSize: n };
  const slope = num / den;
  const intercept = my - slope * mx;
  let ssRes = 0;
  let ssTot = 0;
  for (const p of valid) {
    const pred = intercept + slope * p.x;
    ssRes += (p.y - pred) ** 2;
    ssTot += (p.y - my) ** 2;
  }
  return {
    slopePerStep: Number(slope.toFixed(4)),
    intercept: Number(intercept.toFixed(4)),
    r2: ssTot > 1e-12 ? Number((1 - ssRes / ssTot).toFixed(4)) : 0,
    sampleSize: n,
  };
}
