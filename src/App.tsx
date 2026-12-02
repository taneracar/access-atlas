import { useCallback, useMemo, useState } from "react";
import type { Atlas } from "./geo/atlas";
import { areaRank } from "./geo/atlas";
import type { ImportResult } from "./data/csv";
import { colorFor, formatNumber, legendRanges, quantileClasses } from "./data/scale";
import { metricsFor, type MetricKey } from "./metrics";
import { MapView } from "./components/MapView";
import { CountyTable } from "./components/CountyTable";
import { LookupForm } from "./components/LookupForm";
import { ImportForm } from "./components/ImportForm";

const NO_DATA_FILL = "url(#no-data)";

export function App({ atlas }: { atlas: Atlas }) {
  const [selectedId, setSelectedId] = useState<string>();
  const [focusRequest, setFocusRequest] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [imported, setImported] = useState<ImportResult | null>(null);
  const [metricKey, setMetricKey] = useState<MetricKey>("area");

  const metrics = useMemo(() => metricsFor(atlas, imported), [atlas, imported]);
  const metric = metrics.find((m) => m.key === metricKey) ?? metrics[0];

  const classes = useMemo(() => {
    const values = atlas.counties
      .map((c) => metric.valueOf(c.id))
      .filter((v): v is number => v !== undefined);
    return quantileClasses(values);
  }, [atlas, metric]);

  const valueText = useCallback(
    (id: string) => {
      const v = metric.valueOf(id);
      if (v === undefined) return `${metric.label}: no data`;
      return `${metric.label}: ${formatNumber(v)}${metric.unit ? ` ${metric.unit}` : ""}`;
    },
    [metric],
  );

  const describe = useCallback(
    (id: string) => `${atlas.byId.get(id)!.name} County, ${valueText(id)}`,
    [atlas, valueText],
  );

  const fillOf = useCallback(
    (id: string) => {
      const v = metric.valueOf(id);
      return v === undefined ? NO_DATA_FILL : colorFor(classes, v);
    },
    [metric, classes],
  );

  const select = (id: string, message?: string) => {
    setSelectedId(id);
    if (message) setAnnouncement(message);
  };

  const showOnMap = (id: string) => {
    setSelectedId(id);
    setAnnouncement(describe(id));
    setFocusRequest((n) => n + 1);
  };

  const selected = selectedId ? atlas.byId.get(selectedId) : undefined;
  const legend = legendRanges(classes, formatNumber);
  const hasMissing = atlas.counties.some((c) => metric.valueOf(c.id) === undefined);

  return (
    <>
      <a className="skip" href="#table">
        Skip to the data table
      </a>
      <header>
        <h1>Access Atlas</h1>
        <p>
          A map of California’s {atlas.counties.length} counties that works with a keyboard and a
          screen reader, with the same data as a table.
        </p>
      </header>

      <main>
        <section className="map-panel" aria-labelledby="map-h">
          <div className="map-head">
            <h2 id="map-h">Map</h2>
            <label className="metric">
              <span>Colour by</span>
              <select
                value={metric.key}
                onChange={(e) => {
                  setMetricKey(e.target.value as MetricKey);
                }}
              >
                {metrics.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p id="map-help" className="hint">
            Tab to the map, then use the arrow keys to move to the county in that direction. Home
            and End jump to the first and last county A–Z; typing a letter jumps by name.
          </p>
          <svg width="0" height="0" aria-hidden="true" focusable="false" className="defs">
            <defs>
              <pattern id="no-data" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="#ffffff" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="#6b7280" strokeWidth="2" />
              </pattern>
            </defs>
          </svg>
          <MapView
            atlas={atlas}
            selectedId={selectedId}
            focusRequest={focusRequest}
            fillOf={fillOf}
            describe={describe}
            onSelect={select}
            onAnnounce={setAnnouncement}
          />
          <div className="legend" role="group" aria-labelledby="legend-h">
            <h3 id="legend-h">
              {metric.label}
              {metric.unit ? ` (${metric.unit})` : ""}, quantile classes
            </h3>
            <ul>
              {legend.map((r, i) => (
                <li key={i}>
                  <span className="swatch" style={{ background: r.color }} aria-hidden="true" />
                  {i === 0 ? `${r.from} – ${r.to}` : `over ${r.from} – ${r.to}`}
                </li>
              ))}
              {hasMissing && (
                <li>
                  <span className="swatch hatched" aria-hidden="true" />
                  No data
                </li>
              )}
            </ul>
            <p className="hint">{metric.source}</p>
          </div>
        </section>

        <section className="details" aria-labelledby="details-h">
          <h2 id="details-h">{selected ? `${selected.name} County` : "No county selected"}</h2>
          {selected ? (
            <>
              <dl>
                <dt>FIPS code</dt>
                <dd>{selected.id}</dd>
                <dt>Area</dt>
                <dd>
                  {formatNumber(selected.areaKm2)} km² ({areaRank(atlas, selected.id)} of{" "}
                  {atlas.counties.length} by size)
                </dd>
                {metric.key === "imported" && (
                  <>
                    <dt>{metric.label}</dt>
                    <dd>{valueText(selected.id).split(": ")[1]}</dd>
                  </>
                )}
              </dl>
              <h3>Borders {selected.neighbors.length} counties</h3>
              <ul className="neighbors">
                {selected.neighbors.map((nid) => (
                  <li key={nid}>
                    <button type="button" className="link" onClick={() => showOnMap(nid)}>
                      {atlas.byId.get(nid)!.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="hint">Choose a county on the map, in the table, or by coordinates.</p>
          )}
        </section>

        <section className="tools">
          <LookupForm atlas={atlas} onFound={showOnMap} />
          <ImportForm
            atlas={atlas}
            hasImport={imported !== null}
            onImported={(r) => {
              setImported(r);
              setMetricKey("imported");
            }}
            onCleared={() => {
              setImported(null);
              setMetricKey("area");
            }}
          />
        </section>

        <section id="table" className="table-panel" aria-labelledby="table-h" tabIndex={-1}>
          <h2 id="table-h">Data table</h2>
          <CountyTable atlas={atlas} metrics={metrics} selectedId={selectedId} onShow={showOnMap} />
        </section>
      </main>

      <footer>
        <p>
          Boundaries: US Census Bureau cartographic boundary files (1:10m) via the us-atlas package.
          Areas are computed from these generalised shapes, so they are close to but not the same
          as official figures.
        </p>
      </footer>

      <div className="sr-only" role="status" aria-live="polite" data-testid="announcer">
        {announcement}
      </div>
    </>
  );
}
