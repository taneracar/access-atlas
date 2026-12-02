import { useMemo, useState } from "react";
import type { Atlas } from "../geo/atlas";
import type { Metric } from "../metrics";
import { formatNumber } from "../data/scale";

type SortDir = "ascending" | "descending";

interface Props {
  atlas: Atlas;
  metrics: Metric[];
  selectedId: string | undefined;
  onShow: (id: string) => void;
}

export function CountyTable({ atlas, metrics, selectedId, onShow }: Props) {
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({
    key: "name",
    dir: "ascending",
  });

  const rows = useMemo(() => {
    const metric = metrics.find((m) => m.key === sort.key);
    const value = (id: string, name: string): string | number =>
      sort.key === "name" ? name : sort.key === "id" ? id : (metric?.valueOf(id) ?? NaN);
    return [...atlas.counties].sort((a, b) => {
      const va = value(a.id, a.name);
      const vb = value(b.id, b.name);
      // Missing values always sink to the bottom, whatever the direction.
      const missingA = typeof va === "number" && Number.isNaN(va);
      const missingB = typeof vb === "number" && Number.isNaN(vb);
      if (missingA || missingB) return missingA === missingB ? 0 : missingA ? 1 : -1;
      const cmp =
        typeof va === "string"
          ? va.localeCompare(vb as string, "en")
          : (va as number) - (vb as number);
      return sort.dir === "ascending" ? cmp : -cmp;
    });
  }, [atlas, metrics, sort]);

  const columns = [
    { key: "name", label: "County", numeric: false },
    { key: "id", label: "FIPS", numeric: false },
    ...metrics.map((m) => ({
      key: m.key as string,
      label: m.unit ? `${m.label} (${m.unit})` : m.label,
      numeric: true,
    })),
  ];

  const toggle = (key: string) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "ascending" ? "descending" : "ascending" }
        : { key, dir: key === "name" || key === "id" ? "ascending" : "descending" },
    );

  return (
    <div className="table-scroll" role="region" aria-labelledby="table-caption" tabIndex={0}>
      <table>
        <caption id="table-caption">
          All {atlas.counties.length} counties. Column headers sort the table.
        </caption>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                aria-sort={sort.key === col.key ? sort.dir : undefined}
                className={col.numeric ? "num" : undefined}
              >
                <button type="button" className="sort" onClick={() => toggle(col.key)}>
                  {col.label}
                  <span aria-hidden="true">
                    {sort.key === col.key ? (sort.dir === "ascending" ? " ▲" : " ▼") : ""}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} aria-current={c.id === selectedId ? "true" : undefined}>
              <th scope="row">
                <button
                  type="button"
                  className="link"
                  onClick={() => onShow(c.id)}
                  aria-label={`Show ${c.name} on the map`}
                >
                  {c.name}
                </button>
              </th>
              <td>{c.id}</td>
              {metrics.map((m) => {
                const v = m.valueOf(c.id);
                return (
                  <td key={m.key} className="num">
                    {v === undefined ? <span className="muted">No data</span> : formatNumber(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
