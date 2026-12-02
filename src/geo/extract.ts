import type {
  Arc,
  GeometryCollection,
  GeometryObject,
  Topology,
} from "topojson-specification";

export interface CountyProps {
  name: string;
}

/**
 * Copies the counties of one state out of the national us-atlas topology.
 *
 * Only the arcs those counties reference are kept and they are re-indexed,
 * so shared borders stay shared (which is what makes neighbour detection
 * work) while the file shrinks from ~840 KB to a few dozen KB.
 * A negative arc index `~i` means "arc i, reversed"; that sign is preserved.
 */
export function extractState(topo: Topology, statePrefix: string): Topology {
  const source = topo.objects.counties as GeometryCollection<CountyProps>;
  const picked = source.geometries.filter((g) =>
    String(g.id).startsWith(statePrefix),
  );
  if (picked.length === 0) {
    throw new Error(`no counties found for state prefix "${statePrefix}"`);
  }

  const remap = new Map<number, number>();
  const arcs: Arc[] = [];
  const mapIndex = (index: number): number => {
    const absolute = index < 0 ? ~index : index;
    let next = remap.get(absolute);
    if (next === undefined) {
      next = arcs.length;
      remap.set(absolute, next);
      arcs.push(topo.arcs[absolute]);
    }
    return index < 0 ? ~next : next;
  };

  const geometries = picked.map((g): GeometryObject<CountyProps> => {
    if (g.type === "Polygon") {
      return { ...g, arcs: g.arcs.map((ring) => ring.map(mapIndex)) };
    }
    if (g.type === "MultiPolygon") {
      return {
        ...g,
        arcs: g.arcs.map((polygon) => polygon.map((ring) => ring.map(mapIndex))),
      };
    }
    throw new Error(`unexpected geometry type ${g.type} for ${String(g.id)}`);
  });

  return {
    type: "Topology",
    transform: topo.transform,
    objects: {
      counties: { type: "GeometryCollection", geometries },
    },
    arcs,
  };
}
