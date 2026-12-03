import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { geoPath } from "d3-geo";
import type { Atlas } from "../geo/atlas";
import { makeProjection } from "../geo/atlas";
import { DIRECTION_WORD, move, nextByLetter, type Direction, type NavContext } from "../geo/nav";

export const MAP_WIDTH = 500;
export const MAP_HEIGHT = 560;

const ARROWS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

interface Props {
  atlas: Atlas;
  selectedId: string | undefined;
  /** Bumped whenever focus should move to the selected county. */
  focusRequest: number;
  fillOf: (id: string) => string;
  describe: (id: string) => string;
  onSelect: (id: string, announcement?: string) => void;
  onAnnounce: (message: string) => void;
}

export function MapView({
  atlas,
  selectedId,
  focusRequest,
  fillOf,
  describe,
  onSelect,
  onAnnounce,
}: Props) {
  const projection = useMemo(
    () => makeProjection(atlas, MAP_WIDTH, MAP_HEIGHT),
    [atlas],
  );
  const path = useMemo(() => geoPath(projection), [projection]);
  const nav: NavContext = useMemo(
    () => ({
      points: new Map(
        atlas.counties.map((c) => [c.id, projection(c.centroid) as [number, number]]),
      ),
      neighbors: new Map(atlas.counties.map((c) => [c.id, c.neighbors])),
    }),
    [atlas, projection],
  );
  const shapes = useMemo(
    () => atlas.counties.map((c) => ({ id: c.id, d: path(c.feature) ?? "" })),
    [atlas, path],
  );

  const refs = useRef(new Map<string, SVGPathElement>());
  const tabStop = selectedId ?? atlas.counties[0].id;

  useEffect(() => {
    if (focusRequest > 0 && selectedId) refs.current.get(selectedId)?.focus();
  }, [focusRequest, selectedId]);

  const go = (id: string, announcement: string) => {
    onSelect(id, announcement);
    refs.current.get(id)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const current = tabStop;
    const name = atlas.byId.get(current)!.name;
    const dir = ARROWS[event.key];
    if (dir) {
      event.preventDefault();
      const next = move(nav, current, dir);
      if (next) {
        go(next, `${describe(next)}. ${DIRECTION_WORD[dir]} of ${name}.`);
      } else {
        onAnnounce(`No county ${DIRECTION_WORD[dir]} of ${name}.`);
      }
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const list = atlas.counties;
      const target = event.key === "Home" ? list[0] : list[list.length - 1];
      go(target.id, describe(target.id));
      return;
    }
    if (
      event.key.length === 1 &&
      /\p{L}/u.test(event.key) &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const next = nextByLetter(atlas.counties, current, event.key);
      if (next) go(next, describe(next));
      else onAnnounce(`No county starts with ${event.key.toUpperCase()}.`);
    }
  };

  return (
    <svg
      className="map"
      viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
      role="listbox"
      aria-label="California counties map"
      aria-describedby="map-help"
      onKeyDown={onKeyDown}
    >
      <g role="none">
        {shapes.map(({ id, d }) => {
          const selected = id === selectedId;
          return (
            <path
              key={id}
              ref={(el) => {
                if (el) refs.current.set(id, el);
                else refs.current.delete(id);
              }}
              d={d}
              role="option"
              aria-selected={selected}
              aria-label={describe(id)}
              tabIndex={id === tabStop ? 0 : -1}
              fill={fillOf(id)}
              className="county"
              data-id={id}
              onClick={() => onSelect(id, describe(id))}
              onFocus={() => {
                if (id !== selectedId) onSelect(id);
              }}
            />
          );
        })}
      </g>
      <path
        className="outline"
        d={path(atlas.outline) ?? ""}
        aria-hidden="true"
      />
      {selectedId && (
        <path
          className="selection"
          d={shapes.find((s) => s.id === selectedId)?.d}
          aria-hidden="true"
        />
      )}
    </svg>
  );
}
