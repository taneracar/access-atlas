import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { describe, expect, it } from "vitest";
import { extractState } from "./extract";
import { areaRank, buildAtlas, countyAt, makeProjection, nearestCentroid } from "./atlas";
import { move, nextByLetter, type NavContext } from "./nav";
import { atlas } from "../atlasData";

const require = createRequire(import.meta.url);
const national = JSON.parse(
  readFileSync(require.resolve("us-atlas/counties-10m.json"), "utf8"),
) as Topology;

const byName = (name: string) => {
  const c = atlas.counties.find((c) => c.name === name);
  if (!c) throw new Error(`no county ${name}`);
  return c;
};

describe("extractState", () => {
  it("keeps exactly California's 58 counties", () => {
    expect(atlas.counties).toHaveLength(58);
    expect(atlas.counties.every((c) => c.id.startsWith("06"))).toBe(true);
  });

  it("produces the same coordinates as the national file for every county", () => {
    const fromNational = feature(
      national,
      national.objects.counties as GeometryCollection,
    ).features.filter((f) => String(f.id).startsWith("06"));
    for (const f of fromNational) {
      expect(atlas.byId.get(String(f.id))!.feature.geometry).toEqual(f.geometry);
    }
  });

  it("re-indexes arcs into range, keeps reversed ones, and shrinks the file", () => {
    const ca = extractState(national, "06");
    const geoms = (ca.objects.counties as GeometryCollection).geometries;
    const flat = geoms.flatMap((g) =>
      g.type === "Polygon"
        ? g.arcs.flat()
        : g.type === "MultiPolygon"
          ? g.arcs.flat(2)
          : [],
    );
    expect(flat.some((i) => i < 0)).toBe(true);
    for (const i of flat) {
      const abs = i < 0 ? ~i : i;
      expect(abs).toBeGreaterThanOrEqual(0);
      expect(abs).toBeLessThan(ca.arcs.length);
    }
    expect(ca.arcs.length).toBeLessThan(national.arcs.length / 10);
  });

  it("the committed data file matches a fresh extraction", () => {
    const committed = JSON.parse(
      readFileSync(require.resolve("../data/ca-counties.json"), "utf8"),
    );
    expect(committed).toEqual(JSON.parse(JSON.stringify(extractState(national, "06"))));
  });

  it("refuses an unknown state prefix", () => {
    expect(() => extractState(national, "99")).toThrow(/no counties/);
  });
});

describe("atlas", () => {
  it("finds Orange County's four land neighbours", () => {
    expect(byName("Orange").neighbors.map((id) => atlas.byId.get(id)!.name)).toEqual([
      "Los Angeles",
      "Riverside",
      "San Bernardino",
      "San Diego",
    ]);
  });

  it("neighbour relation is symmetric", () => {
    for (const c of atlas.counties) {
      for (const n of c.neighbors) {
        expect(atlas.byId.get(n)!.neighbors).toContain(c.id);
      }
    }
  });

  it("San Bernardino is the largest county and San Francisco the smallest", () => {
    expect(areaRank(atlas, byName("San Bernardino").id)).toBe(1);
    expect(areaRank(atlas, byName("San Francisco").id)).toBe(58);
  });

  it("total area is within 3% of California's Census land area (403,466 km²)", () => {
    const total = atlas.counties.reduce((s, c) => s + c.areaKm2, 0);
    expect(Math.abs(total - 403_466) / 403_466).toBeLessThan(0.03);
  });

  it("is sorted by name", () => {
    const names = atlas.counties.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("outline is a non-empty multi-line string", () => {
    expect(atlas.outline.type).toBe("MultiLineString");
    expect(atlas.outline.coordinates.length).toBeGreaterThan(0);
  });

  it("rebuilding from the same topology gives the same atlas", () => {
    const again = buildAtlas(extractState(national, "06"));
    expect(again.counties.map((c) => c.id)).toEqual(atlas.counties.map((c) => c.id));
  });
});

describe("countyAt", () => {
  it.each([
    ["Costa Mesa", 33.6411, -117.9187, "Orange"],
    ["Sacramento capitol", 38.5766, -121.4934, "Sacramento"],
    ["San Francisco City Hall", 37.7793, -122.4193, "San Francisco"],
    ["Downtown Los Angeles", 34.0522, -118.2437, "Los Angeles"],
    ["Yosemite Valley", 37.7456, -119.5936, "Mariposa"],
    ["Furnace Creek, Death Valley", 36.4578, -116.8656, "Inyo"],
  ])("%s is in %s's county", (_label, lat, lon, county) => {
    expect(countyAt(atlas, lon, lat)?.name).toBe(county);
  });

  it.each([
    ["Pacific Ocean", 35, -125],
    ["Las Vegas, Nevada", 36.1699, -115.1398],
    ["Tijuana, Mexico", 32.5149, -117.0382],
  ])("%s is outside every county", (_label, lat, lon) => {
    expect(countyAt(atlas, lon, lat)).toBeUndefined();
  });

  it("nearestCentroid measures to county centres, not to coastlines", () => {
    // 35N 125W is closest to San Luis Obispo's coast, but Santa Cruz is
    // small, so its centre is nearer than SLO's inland centre. Documented limit.
    const near = nearestCentroid(atlas, -125, 35);
    expect(near.county.name).toBe("Santa Cruz");
    expect(near.distanceKm).toBeGreaterThan(300);
    expect(near.distanceKm).toBeLessThan(400);
  });
});

describe("arrow-key navigation", () => {
  const projection = makeProjection(atlas, 500, 560);
  const ctx: NavContext = {
    points: new Map(
      atlas.counties.map((c) => [c.id, projection(c.centroid) as [number, number]]),
    ),
    neighbors: new Map(atlas.counties.map((c) => [c.id, c.neighbors])),
  };
  const go = (from: string, dir: "up" | "down" | "left" | "right") => {
    const id = move(ctx, byName(from).id, dir);
    return id ? atlas.byId.get(id)!.name : undefined;
  };

  it.each([
    ["Orange", "right", "Riverside"],
    ["Orange", "down", "San Diego"],
    ["Orange", "up", "Los Angeles"],
    ["Los Angeles", "up", "Kern"],
    ["Los Angeles", "left", "Ventura"],
    ["Sacramento", "left", "Solano"],
    ["Imperial", "left", "San Diego"],
  ] as const)("%s + %s → %s", (from, dir, to) => {
    expect(go(from, dir)).toBe(to);
  });

  it("crosses water when no bordering county lies that way (San Francisco → Marin)", () => {
    expect(byName("San Francisco").neighbors).not.toContain(byName("Marin").id);
    expect(go("San Francisco", "up")).toBe("Marin");
  });

  it.each([
    ["Del Norte", "up"],
    ["Del Norte", "left"],
    ["Imperial", "down"],
    ["Imperial", "right"],
    ["San Francisco", "left"],
  ] as const)("%s has nothing to the %s", (from, dir) => {
    expect(go(from, dir)).toBeUndefined();
  });

  it("every county can be reached with arrow keys from any start", () => {
    for (const start of atlas.counties.map((c) => c.id)) {
      const seen = new Set([start]);
      const queue = [start];
      while (queue.length) {
        const id = queue.shift()!;
        for (const dir of ["up", "down", "left", "right"] as const) {
          const next = move(ctx, id, dir);
          if (next && !seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      expect(seen.size, `from ${atlas.byId.get(start)!.name}`).toBe(58);
    }
  });

  it("never moves to the county you are on", () => {
    for (const c of atlas.counties) {
      for (const dir of ["up", "down", "left", "right"] as const) {
        expect(move(ctx, c.id, dir)).not.toBe(c.id);
      }
    }
  });

  it("throws for an unknown id", () => {
    expect(() => move(ctx, "99999", "up")).toThrow(/unknown county/);
  });
});

describe("nextByLetter", () => {
  const items = atlas.counties;
  const name = (id?: string) => (id ? atlas.byId.get(id)!.name : undefined);

  it("cycles through names with the same first letter, then wraps", () => {
    const first = nextByLetter(items, undefined, "s");
    expect(name(first)).toBe("Sacramento");
    expect(name(nextByLetter(items, first, "s"))).toBe("San Benito");
    expect(name(nextByLetter(items, byName("Sutter").id, "s"))).toBe("Sacramento");
  });

  it("is case-insensitive and returns undefined for unused letters", () => {
    expect(name(nextByLetter(items, undefined, "O"))).toBe("Orange");
    expect(nextByLetter(items, undefined, "q")).toBeUndefined();
  });
});
