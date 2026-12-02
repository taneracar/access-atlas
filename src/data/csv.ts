import type { County } from "../geo/atlas";

export interface ImportIssue {
  /** 1-based line number in the pasted text. */
  line: number;
  message: string;
}

export interface ImportResult {
  /** Header of the value column, used as the metric's name. */
  label: string;
  values: Map<string, number>;
  issues: ImportIssue[];
}

export class ImportError extends Error {}

/** Splits CSV text into rows. Handles quoted fields, "" escapes and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (quoted) throw new ImportError("A quoted field is never closed.");
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function normalizeName(name: string): string {
  return name
    .toLocaleLowerCase("en")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ county$/, "");
}

const KEY_HEADER = /^(fips|geoid|county|name)$/i;

/**
 * Reads a two-column CSV (county key + a numeric value) into values per
 * county id. The key column is the first header named fips, geoid, county
 * or name; the value column is the first other column.
 * Row problems become issues instead of failing the whole import.
 */
export function importCsv(text: string, counties: County[]): ImportResult {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  const lines = rows
    .map((cells, i) => ({ cells, line: i + 1 }))
    .filter(({ cells }) => cells.some((c) => c.trim() !== ""));
  if (lines.length === 0) throw new ImportError("The CSV is empty.");

  const header = lines[0].cells.map((h) => h.trim());
  const keyIndex = header.findIndex((h) => KEY_HEADER.test(h));
  if (keyIndex === -1) {
    throw new ImportError('No key column. Name one column "fips" or "county".');
  }
  const valueIndex = header.findIndex((_, i) => i !== keyIndex);
  if (valueIndex === -1) {
    throw new ImportError("No value column next to the key column.");
  }
  const byFips = /^(fips|geoid)$/i.test(header[keyIndex]);

  const byName = new Map(counties.map((c) => [normalizeName(c.name), c]));
  const ids = new Set(counties.map((c) => c.id));
  const statePrefix = counties[0]?.id.slice(0, 2) ?? "";

  const values = new Map<string, number>();
  const issues: ImportIssue[] = [];

  for (const { cells, line } of lines.slice(1)) {
    const rawKey = (cells[keyIndex] ?? "").trim();
    const rawValue = (cells[valueIndex] ?? "").trim();

    let id: string | undefined;
    if (byFips) {
      if (!/^\d{1,5}$/.test(rawKey)) {
        issues.push({ line, message: `"${rawKey}" is not a FIPS code.` });
        continue;
      }
      const padded =
        rawKey.length <= 3
          ? statePrefix + rawKey.padStart(3, "0")
          : rawKey.padStart(5, "0");
      id = ids.has(padded) ? padded : undefined;
    } else {
      id = byName.get(normalizeName(rawKey))?.id;
    }
    if (!id) {
      issues.push({ line, message: `"${rawKey}" is not a county in this map.` });
      continue;
    }

    const number = Number(rawValue.replace(/,/g, ""));
    if (rawValue === "" || !Number.isFinite(number)) {
      issues.push({ line, message: `"${rawValue}" is not a number.` });
      continue;
    }
    if (values.has(id)) {
      issues.push({ line, message: `${rawKey} appears twice; kept the first.` });
      continue;
    }
    values.set(id, number);
  }

  if (values.size === 0) {
    throw new ImportError("No row matched a county with a numeric value.");
  }
  return { label: header[valueIndex] || "Imported value", values, issues };
}
