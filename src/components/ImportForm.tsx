import { useId, useState, type ChangeEvent, type FormEvent } from "react";
import type { Atlas } from "../geo/atlas";
import { importCsv, ImportError, type ImportResult } from "../data/csv";

interface Props {
  atlas: Atlas;
  onImported: (result: ImportResult) => void;
  onCleared: () => void;
  hasImport: boolean;
}

const EXAMPLE = "county,value\nOrange,1\nLos Angeles,2";

export function ImportForm({ atlas, onImported, onCleared, hasImport }: Props) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<ImportResult | null>(null);

  const apply = (csv: string) => {
    try {
      const result = importCsv(csv, atlas.counties);
      setError("");
      setSummary(result);
      onImported(result);
    } catch (e) {
      if (!(e instanceof ImportError)) throw e;
      setSummary(null);
      setError(e.message);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    apply(text);
  };

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setText(content);
    apply(content);
  };

  return (
    <form onSubmit={submit} noValidate aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>Colour the map with your own data</h2>
      <p className="hint" id={`${id}-hint`}>
        A CSV with a <code>county</code> or <code>fips</code> column and one value column. Nothing
        leaves this page.
      </p>
      <label htmlFor={`${id}-csv`}>CSV text</label>
      <textarea
        id={`${id}-csv`}
        rows={5}
        value={text}
        placeholder={EXAMPLE}
        onChange={(e) => setText(e.target.value)}
        aria-describedby={`${id}-hint${error ? ` ${id}-err` : ""}`}
        aria-invalid={error ? true : undefined}
      />
      {error && (
        <p id={`${id}-err`} className="error">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit">Apply CSV</button>
        <label className="file">
          <span>Or choose a .csv file</span>
          <input type="file" accept=".csv,text/csv" onChange={onFile} />
        </label>
        {hasImport && (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setSummary(null);
              onCleared();
            }}
          >
            Remove imported data
          </button>
        )}
      </div>
      <div role="status">
        {summary && (
          <>
            <p className="result">
              Imported “{summary.label}” for {summary.values.size} of {atlas.counties.length}{" "}
              counties
              {summary.issues.length > 0
                ? `; ${summary.issues.length} row${summary.issues.length === 1 ? "" : "s"} skipped.`
                : "."}
            </p>
            {summary.issues.length > 0 && (
              <ul className="issues">
                {summary.issues.map((issue) => (
                  <li key={issue.line}>
                    Line {issue.line}: {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </form>
  );
}
