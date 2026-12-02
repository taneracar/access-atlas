import type { Topology } from "topojson-specification";
import data from "./data/ca-counties.json";
import { buildAtlas } from "./geo/atlas";

/** California counties, built once from the generated TopoJSON. */
export const atlas = buildAtlas(data as unknown as Topology);
