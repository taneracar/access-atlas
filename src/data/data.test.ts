import { describe, expect, it } from "vitest";
import { atlas } from "../atlasData";
import { ImportError, importCsv, normalizeName, parseCsv } from "./csv";
import {
  classify,
  colorFor,
  formatNumber,
  legendRanges,
  PALETTE,
  quantileClasses,
} from "./scale";

const ORANGE = "06059";
const LA = "06037";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, commas inside quotes and CRLF", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
    ]);
  });

  it("keeps a last line without a newline and empty fields", () => {
    expect(parseCsv("a,,c\n1,2,")).toEqual([
      ["a", "", "c"],
      ["1", "2", ""],
    ]);
  });

  it("rejects an unclosed quote", () => {
    expect(() => parseCsv('a\n"oops')).toThrow(ImportError);
  });
});

describe("normalizeName", () => {
  it("ignores case, a trailing 'County' and extra spaces", () => {
    expect(normalizeName("  Los   Angeles County ")).toBe("los angeles");
    expect(normalizeName("ORANGE")).toBe("orange");
  });
});

describe("importCsv", () => {
  it("matches by county name and uses the value header as label", () => {
    const r = importCsv("County,Libraries\nOrange County,34\nlos angeles,\"1,024\"", atlas.counties);
    expect(r.label).toBe("Libraries");
    expect(r.values.get(ORANGE)).toBe(34);
    expect(r.values.get(LA)).toBe(1024);
    expect(r.issues).toEqual([]);
  });

  it("matches by FIPS in 5-digit, 4-digit and county-only forms", () => {
    const r = importCsv("fips,v\n06059,1\n6037,2\n75,3", atlas.counties);
    expect(r.values.get(ORANGE)).toBe(1);
    expect(r.values.get(LA)).toBe(2);
    expect(r.values.get("06075")).toBe(3);
  });

  it("finds the key column even when it is not first", () => {
    const r = importCsv("score,county\n7,Orange", atlas.counties);
    expect(r.label).toBe("score");
    expect(r.values.get(ORANGE)).toBe(7);
  });

  it("reports bad rows with their line numbers and keeps the good ones", () => {
    const text = [
      "county,value",
      "Orange,1",
      "Atlantis,2",
      "Los Angeles,lots",
      "Orange,9",
      "",
      "Kern,",
    ].join("\n");
    const r = importCsv(text, atlas.counties);
    expect([...r.values]).toEqual([[ORANGE, 1]]);
    expect(r.issues).toEqual([
      { line: 3, message: '"Atlantis" is not a county in this map.' },
      { line: 4, message: '"lots" is not a number.' },
      { line: 5, message: "Orange appears twice; kept the first." },
      { line: 7, message: '"" is not a number.' },
    ]);
  });

  it("rejects a non-numeric FIPS and an out-of-state FIPS", () => {
    const r = importCsv("fips,v\nabc,1\n48001,2\n06059,3", atlas.counties);
    expect(r.issues.map((i) => i.line)).toEqual([2, 3]);
    expect(r.values.size).toBe(1);
  });

  it("strips a UTF-8 BOM from the header", () => {
    expect(importCsv("﻿county,v\nOrange,1", atlas.counties).values.get(ORANGE)).toBe(1);
  });

  it.each([
    ["", /empty/],
    ["foo,bar\n1,2", /No key column/],
    ["county\nOrange", /No value column/],
    ["county,v\nAtlantis,1", /No row matched/],
  ])("fails clearly for %j", (text, message) => {
    expect(() => importCsv(text, atlas.counties)).toThrow(message);
  });
});

describe("quantile classes", () => {
  const values = Array.from({ length: 10 }, (_, i) => i + 1); // 1..10

  it("splits evenly into five classes", () => {
    const c = quantileClasses(values);
    expect(c.breaks).toEqual([2, 4, 6, 8]);
    expect(values.map((v) => classify(c, v))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it("merges duplicate breaks for skewed data", () => {
    const c = quantileClasses([1, 1, 1, 1, 1, 1, 1, 1, 2, 3]);
    expect(c.breaks).toEqual([1]);
    expect(classify(c, 1)).toBe(0);
    expect(classify(c, 3)).toBe(1);
  });

  it("uses the palette ends when there are only two classes", () => {
    const c = quantileClasses([1, 1, 1, 1, 1, 1, 1, 1, 2, 3]);
    expect(colorFor(c, 1)).toBe(PALETTE[0]);
    expect(colorFor(c, 3)).toBe(PALETTE[4]);
  });

  it("a single distinct value gets the darkest colour", () => {
    const c = quantileClasses([5, 5, 5]);
    expect(c.breaks).toEqual([]);
    expect(colorFor(c, 5)).toBe(PALETTE[4]);
  });

  it("legend has one range per class, light to dark, ending at the max", () => {
    const c = quantileClasses(values);
    const ranges = legendRanges(c, String);
    expect(ranges.map((r) => `${r.from}-${r.to}`)).toEqual(["1-2", "2-4", "4-6", "6-8", "8-10"]);
    expect(ranges.map((r) => r.color)).toEqual(PALETTE);
  });

  it("throws on no values", () => {
    expect(() => quantileClasses([])).toThrow();
  });

  it("palette gets strictly darker", () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const l = PALETTE.map(luminance);
    for (let i = 1; i < l.length; i++) expect(l[i]).toBeLessThan(l[i - 1]);
  });
});

describe("formatNumber", () => {
  it("rounds big numbers and keeps two decimals for small ones", () => {
    expect(formatNumber(52072.4)).toBe("52,072");
    expect(formatNumber(3.14159)).toBe("3.14");
    expect(formatNumber(4)).toBe("4");
  });
});
