/**
 * Chart colors. The 8 categorical slots are the validated default palette (light mode), in its
 * fixed order: adjacent slots stay distinguishable with color-vision deficiencies. Never cycle or
 * generate a 9th hue — fold the tail into "Other categories" instead.
 */
export const SERIES = [
  "#2a78d6", // blue
  "#eb6834", // orange
  "#1baf7a", // aqua
  "#eda100", // yellow
  "#e87ba4", // magenta
  "#008300", // green
  "#6250d6", // violet
  "#e34948", // red
] as const;

/** De-emphasized ink for folded/"other" series and prior years. */
export const MUTED = "#b4b2a9";
export const MUTED_STRONG = "#898781";
export const GRID = "#e1e0d9";
export const AXIS = "#c3c2b7";
export const INK = "#0b0b0b";
export const INK_SECONDARY = "#52514e";

/** Sequential blue, light → dark, for heatmaps. */
export const SEQUENTIAL = ["#cde2fb", "#b7d3f6", "#9ec5f4", "#86b6ef", "#6da7ec", "#5598e7", "#3987e5", "#2a78d6", "#256abf", "#1c5cab", "#184f95", "#104281", "#0d366b"];

export const OTHER_CATEGORIES = "Other categories";

/** At most this many categories get their own hue; the rest share MUTED. */
export const MAX_COLORED = SERIES.length - 1;

/**
 * Give the biggest categories (by `weight`, e.g. all-time spending) a fixed slot each. Computed
 * from all-time data, not the filtered period, so a category keeps its color while you filter.
 */
export function assignCategoryColors(weight: Map<string, number>): Map<string, string> {
  const ranked = [...weight.entries()]
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_COLORED)
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b)); // slot order by name, so the set, not the ranking, decides it
  return new Map(ranked.map((name, i) => [name, SERIES[i]]));
}

export function colorOf(colors: Map<string, string>, category: string): string {
  return colors.get(category) ?? MUTED;
}

/** Sequential step for value/max (0 → lightest). */
export function sequentialColor(value: number, max: number): string {
  if (!(max > 0) || !(value > 0)) return "#f4f3ef";
  const t = Math.min(value / max, 1);
  return SEQUENTIAL[Math.min(SEQUENTIAL.length - 1, Math.round(t * (SEQUENTIAL.length - 1)))];
}

/** Text that stays legible on a sequential cell. */
export function inkOn(fill: string): string {
  const i = SEQUENTIAL.indexOf(fill);
  return i >= 7 ? "#ffffff" : INK;
}
