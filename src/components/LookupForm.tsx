import { useId, useRef, useState, type FormEvent } from "react";
import type { Atlas } from "../geo/atlas";
import { countyAt, nearestCentroid } from "../geo/atlas";
import { formatNumber } from "../data/scale";

interface Props {
  atlas: Atlas;
  onFound: (id: string) => void;
}

interface FieldErrors {
  lat?: string;
  lon?: string;
}

const PRESETS = [
  { label: "Costa Mesa", lat: "33.6411", lon: "-117.9187" },
  { label: "Lake Tahoe (south shore)", lat: "38.9399", lon: "-119.9772" },
  { label: "Pacific Ocean", lat: "35", lon: "-125" },
];

export function parseCoordinate(
  raw: string,
  kind: "lat" | "lon",
): { value?: number; error?: string } {
  const text = raw.trim();
  const label = kind === "lat" ? "Latitude" : "Longitude";
  const limit = kind === "lat" ? 90 : 180;
  if (text === "") return { error: `${label} is required.` };
  if (!/^[-+]?\d+(\.\d+)?$/.test(text)) {
    return { error: `${label} must be a decimal number, like ${kind === "lat" ? "33.64" : "-117.92"}.` };
  }
  const value = Number(text);
  if (Math.abs(value) > limit) {
    return { error: `${label} must be between -${limit} and ${limit}.` };
  }
  return { value };
}

export function LookupForm({ atlas, onFound }: Props) {
  const id = useId();
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [result, setResult] = useState("");
  const latRef = useRef<HTMLInputElement>(null);
  const lonRef = useRef<HTMLInputElement>(null);

  const run = (latText: string, lonText: string) => {
    const la = parseCoordinate(latText, "lat");
    const lo = parseCoordinate(lonText, "lon");
    const next: FieldErrors = { lat: la.error, lon: lo.error };
    setErrors(next);
    if (la.error || lo.error) {
      setResult("");
      (la.error ? latRef : lonRef).current?.focus();
      return;
    }
    const where = `${la.value}, ${lo.value}`;
    const county = countyAt(atlas, lo.value!, la.value!);
    if (county) {
      setResult(`${where} is in ${county.name} County.`);
      onFound(county.id);
    } else {
      const near = nearestCentroid(atlas, lo.value!, la.value!);
      setResult(
        `${where} is not inside any California county. The nearest county centre is ${near.county.name}, ${formatNumber(near.distanceKm)} km away.`,
      );
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    run(lat, lon);
  };

  return (
    <form onSubmit={submit} noValidate aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>Which county is this point in?</h2>
      <p className="hint">Decimal degrees. West longitudes are negative.</p>
      <div className="fields">
        <div className="field">
          <label htmlFor={`${id}-lat`}>Latitude</label>
          <input
            id={`${id}-lat`}
            ref={latRef}
            inputMode="decimal"
            autoComplete="off"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            aria-invalid={errors.lat ? true : undefined}
            aria-describedby={errors.lat ? `${id}-lat-err` : undefined}
          />
          {errors.lat && (
            <p id={`${id}-lat-err`} className="error">
              {errors.lat}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor={`${id}-lon`}>Longitude</label>
          <input
            id={`${id}-lon`}
            ref={lonRef}
            inputMode="decimal"
            autoComplete="off"
            value={lon}
            onChange={(e) => setLon(e.target.value)}
            aria-invalid={errors.lon ? true : undefined}
            aria-describedby={errors.lon ? `${id}-lon-err` : undefined}
          />
          {errors.lon && (
            <p id={`${id}-lon-err`} className="error">
              {errors.lon}
            </p>
          )}
        </div>
        <button type="submit">Find county</button>
      </div>
      <div className="presets" role="group" aria-label="Example points">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className="secondary"
            onClick={() => {
              setLat(p.lat);
              setLon(p.lon);
              run(p.lat, p.lon);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p role="status" className="result">
        {result}
      </p>
    </form>
  );
}
