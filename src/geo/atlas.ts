import { feature, mesh, neighbors } from "topojson-client";
import {
  geoArea,
  geoCentroid,
  geoConicEqualArea,
  geoContains,
  geoDistance,
  type GeoProjection,
} from "d3-geo";
import type { Feature, FeatureCollection, MultiLineString, MultiPolygon, Polygon } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { CountyProps } from "./extract";

/** Mean Earth radius (IUGG), used to turn steradians and radians into km. */
export const EARTH_RADIUS_KM = 6371.0088;

export type CountyFeature = Feature<Polygon | MultiPolygon, CountyProps>;

export interface County {
  /** 5-digit state+county FIPS code, e.g. "06059" for Orange. */
  id: string;
  name: string;
  feature: CountyFeature;
  /** FIPS codes of counties that share a border arc, sorted. */
  neighbors: string[];
  /** Spherical centroid as [longitude, latitude]. */
  centroid: [number, number];
  /** Area of the 1:10m generalised polygon on a sphere (includes water). */
  areaKm2: number;
}

export interface Atlas {
  /** Sorted alphabetically by name. */
  counties: County[];
  byId: Map<string, County>;
  /** Outer boundary of the state, for drawing only. */
  outline: MultiLineString;
}

export function buildAtlas(topo: Topology): Atlas {
  const object = topo.objects.counties as GeometryCollection<CountyProps>;
  const collection = feature(topo, object) as FeatureCollection<
    Polygon | MultiPolygon,
    CountyProps
  >;
  const ids = object.geometries.map((g) => String(g.id));
  const adjacency = neighbors(object.geometries);

  const counties: County[] = collection.features.map((f, i) => ({
    id: ids[i],
    name: f.properties.name,
    feature: f,
    neighbors: adjacency[i].map((j) => ids[j]).sort(),
    centroid: geoCentroid(f) as [number, number],
    areaKm2: geoArea(f) * EARTH_RADIUS_KM * EARTH_RADIUS_KM,
  }));
  counties.sort((a, b) => a.name.localeCompare(b.name, "en"));

  return {
    counties,
    byId: new Map(counties.map((c) => [c.id, c])),
    outline: mesh(topo, object, (a, b) => a === b),
  };
}

/**
 * California Albers (the projection behind EPSG:3310): equal-area conic,
 * standard parallels 34°N and 40.5°N, centred on 120°W.
 * Fitted to the given pixel box.
 */
export function makeProjection(
  atlas: Atlas,
  width: number,
  height: number,
): GeoProjection {
  const all: FeatureCollection = {
    type: "FeatureCollection",
    features: atlas.counties.map((c) => c.feature),
  };
  return geoConicEqualArea()
    .parallels([34, 40.5])
    .rotate([120, 0])
    .fitSize([width, height], all);
}

/** The county containing a point, or undefined (ocean, another state). */
export function countyAt(
  atlas: Atlas,
  lon: number,
  lat: number,
): County | undefined {
  return atlas.counties.find((c) => geoContains(c.feature, [lon, lat]));
}

/** Closest county by great-circle distance to its centroid. */
export function nearestCentroid(
  atlas: Atlas,
  lon: number,
  lat: number,
): { county: County; distanceKm: number } {
  let best = atlas.counties[0];
  let bestDistance = Infinity;
  for (const c of atlas.counties) {
    const d = geoDistance(c.centroid, [lon, lat]) * EARTH_RADIUS_KM;
    if (d < bestDistance) {
      best = c;
      bestDistance = d;
    }
  }
  return { county: best, distanceKm: bestDistance };
}

/** 1-based rank by area, largest first. */
export function areaRank(atlas: Atlas, id: string): number {
  const sorted = [...atlas.counties].sort((a, b) => b.areaKm2 - a.areaKm2);
  return sorted.findIndex((c) => c.id === id) + 1;
}
