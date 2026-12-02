/**
 * Sequential 5-class palette (light → dark). Every step differs in lightness,
 * not only hue, so the order survives greyscale and common colour-vision
 * deficiencies. Colour is never the only channel: values are in each county's
 * accessible name, the details panel and the table.
 */
export const PALETTE = ["#e8f1fa", "#b4d3ec", "#6fa8d6", "#2f74b5", "#0b3f7a"];

export interface Classes {
  /** Upper bound (inclusive) of every class except the last. */
  breaks: number[];
  min: number;
  max: number;
}

/** Quantile classes; duplicate breaks are merged, so there may be fewer than n. */
export function quantileClasses(values: number[], n = PALETTE.length): Classes {
  if (values.length === 0) throw new Error("no values");
  const sorted = [...values].sort((a, b) => a - b);
  const breaks: number[] = [];
  for (let k = 1; k < n; k++) {
    const b = sorted[Math.ceil((k * sorted.length) / n) - 1];
    if (b < sorted[sorted.length - 1] && breaks[breaks.length - 1] !== b) {
      breaks.push(b);
    }
  }
  return { breaks, min: sorted[0], max: sorted[sorted.length - 1] };
}

/** Class index for a value, 0-based. */
export function classify(classes: Classes, value: number): number {
  const i = classes.breaks.findIndex((b) => value <= b);
  return i === -1 ? classes.breaks.length : i;
}

/** Spread the classes over the palette so 3 classes still go light → dark. */
export function colorFor(classes: Classes, value: number): string {
  const count = classes.breaks.length + 1;
  if (count === 1) return PALETTE[PALETTE.length - 1];
  const i = classify(classes, value);
  return PALETTE[Math.round((i * (PALETTE.length - 1)) / (count - 1))];
}

/** One legend entry per class, with its inclusive upper bound. */
export function legendRanges(
  classes: Classes,
  format: (n: number) => string,
): { from: string; to: string; color: string }[] {
  const uppers = [...classes.breaks, classes.max];
  return uppers.map((to, i) => ({
    from: format(i === 0 ? classes.min : uppers[i - 1]),
    to: format(to),
    color: colorFor(classes, to),
  }));
}

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function formatNumber(n: number): string {
  return Math.abs(n) >= 100 ? integer.format(n) : decimal.format(n);
}
