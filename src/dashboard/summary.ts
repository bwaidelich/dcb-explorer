/** What many values have in common. */
export interface Total {
  sum: number;
  average: number;
  lowest: number;
  highest: number;
}

export function totalOf(amounts: readonly number[]): Total | null {
  if (amounts.length === 0) return null;
  const sum = amounts.reduce((sum, amount) => sum + amount, 0);
  return {
    sum,
    average: sum / amounts.length,
    lowest: amounts.reduce((a, b) => Math.min(a, b)),
    highest: amounts.reduce((a, b) => Math.max(a, b)),
  };
}

export interface Part {
  /** `null` for all the others together. */
  name: string | null;
  amount: number;
  /** Of the whole, from 0 to 1. */
  share: number;
}

/** The largest parts of a whole. `null` if there is none, because everything is zero or something is negative. */
export function sharesOf(rows: readonly { name: string; amount: number }[], most = 4): Part[] | null {
  const whole = rows.reduce((sum, { amount }) => sum + amount, 0);
  if (whole <= 0 || rows.some(({ amount }) => amount < 0)) return null;
  const sorted = rows.filter(({ amount }) => amount > 0).toSorted((a, b) => b.amount - a.amount);
  const parts: Part[] = sorted.slice(0, most).map(({ name, amount }) => ({ name, amount, share: amount / whole }));
  const other = sorted.slice(most).reduce((sum, { amount }) => sum + amount, 0);
  return other > 0 ? [...parts, { name: null, amount: other, share: other / whole }] : parts;
}

export interface Bin {
  from: number;
  /** Belongs to the next bin. */
  to: number;
  count: number;
}

/** Between one and nine ranges of the same round width. */
export function binsOf(amounts: readonly number[]): Bin[] {
  const total = totalOf(amounts);
  if (!total) return [];
  const { lowest, highest } = total;
  const whole = amounts.every(Number.isInteger);
  const round = roundWidth((highest - lowest) / 6 || 1);
  const width = whole ? Math.max(1, round) : round;
  const first = Math.floor(lowest / width);
  const bins = Array.from({ length: Math.floor(highest / width) - first + 1 }, (_, index) => ({
    from: exact((first + index) * width),
    to: exact((first + index + 1) * width),
    count: 0,
  }));
  for (const amount of amounts) bins[Math.min(Math.floor(amount / width) - first, bins.length - 1)]!.count++;
  return bins;
}

/** Between two and six round values that enclose the others. Zero is among them, unless it is far away. */
export function ticksOf(lowest: number, highest: number): number[] {
  const far = lowest > 0 ? lowest > highest * 0.6 : highest < lowest * 0.6;
  const [low, high] = far && lowest !== highest ? [lowest, highest] : [Math.min(lowest, 0), Math.max(highest, 0)];
  const width = roundWidth((high - low) / 3 || 1);
  const first = Math.floor(exact(low / width));
  const last = Math.max(Math.ceil(exact(high / width)), first + 1);
  return Array.from({ length: last - first + 1 }, (_, index) => exact((first + index) * width));
}

/** The next larger 1, 2 or 5 with zeros. */
function roundWidth(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].find((factor) => factor * power >= rough * (1 - 1e-9))! * power;
}

/** 0.30000000000000004 as 0.3. */
const exact = (value: number): number => Number(value.toPrecision(12));

/** How often each value occurs, the most frequent one first. */
export function countsOf(values: readonly string[]): { name: string; amount: number }[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
}
