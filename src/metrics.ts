import type { Atlas } from "./geo/atlas";
import type { ImportResult } from "./data/csv";

export type MetricKey = "area" | "borders" | "imported";

export interface Metric {
  key: MetricKey;
  label: string;
  unit: string;
  /** Short note on where the number comes from, shown under the legend. */
  source: string;
  valueOf: (id: string) => number | undefined;
}

export function metricsFor(atlas: Atlas, imported: ImportResult | null): Metric[] {
  const list: Metric[] = [
    {
      key: "area",
      label: "Area",
      unit: "km²",
      source:
        "Computed from the 1:10m Census boundaries on a sphere; close to, not equal to, official land area.",
      valueOf: (id) => atlas.byId.get(id)?.areaKm2,
    },
    {
      key: "borders",
      label: "Bordering counties",
      unit: "",
      source: "Counties that share a land border arc in the same boundary file.",
      valueOf: (id) => atlas.byId.get(id)?.neighbors.length,
    },
  ];
  if (imported) {
    list.push({
      key: "imported",
      label: imported.label,
      unit: "",
      source: "From the CSV you imported. Not checked against any source.",
      valueOf: (id) => imported.values.get(id),
    });
  }
  return list;
}
