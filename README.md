# access-atlas

A map of California's 58 counties that you can use with only a keyboard, and that is built to work with a screen reader. Arrow keys move to the county in that direction on the map, every county has a text name and value, and the same data is in a sortable table. You can also ask which county a coordinate falls in, and colour the map with your own CSV.

React 19 + TypeScript + Vite, d3-geo for projection and spatial tests, topojson-client for shared borders. No map tiles, no API keys, no server.

## Why

Most web maps are a canvas of pixels: fine with a mouse, a dead end with a keyboard or a screen reader. This project is a small, honest attempt at the other way round: treat the map as a set of named, focusable things with a clear keyboard model, and give the same information a non-visual route.

## What it does

- **Geographic arrow keys.** Tab lands on the map once (roving tabindex). Arrow keys move focus and selection to the county in that direction; Home/End go to the first/last county A–Z; typing a letter jumps by name. Each move is announced in a polite live region, e.g. "Riverside County, Area: 18,923 km². east of Orange." When there is nothing that way it says "No county north of Del Norte."
- **Details panel** with FIPS code, area, rank by size and the bordering counties as buttons, so you can walk the map by its borders too.
- **Data table** with every county, sortable headers (`aria-sort`), the selected row marked with `aria-current`, and a "Show on the map" button per row. It scrolls sideways inside its own focusable region on small screens.
- **Point lookup.** Enter latitude/longitude (or tap Costa Mesa, Lake Tahoe or a point in the Pacific) and it tells you the county, or that the point is outside California and which county centre is nearest. Errors are linked to their fields with `aria-describedby` and focus moves to the first bad field.
- **Your own data.** Paste or choose a CSV with a `county` or `fips` column and one value column; the map becomes a choropleth of that value. Bad rows are listed by line number instead of failing the whole import. Nothing is uploaded.
- **Not colour-only.** Quantile legend in text, values in every county's accessible name, a hatched pattern for "no data", and Windows High Contrast / forced-colors support.

## Design decisions

- **Which county is "up"?** From the current county, prefer a county that shares a border and whose centroid is within ±60° of the arrow (smallest angle wins). If none (coastline, or across a bay like San Francisco → Marin), fall back to any county within ±45°, scored by distance stretched by angle. If still none, stay and say so. A test walks every county from every start and checks all 58 are reachable.
- **`listbox` + `option` for the map.** Selection follows focus, which is what a listbox does, and screen readers pass arrow keys to it in focus mode. The non-linear arrow behaviour is explained by `aria-describedby` text that is also visible on the page. I considered `role="application"` with buttons; it hides more from the screen reader than it gives.
- **Focus ring on top.** A county's own stroke would be hidden under its neighbours, so the selected shape is drawn again last as a thick ring (dashed when focus is from the keyboard). The browser's default rectangular outline is removed only for county paths because it frames the bounding box, not the shape; an e2e test checks that.
- **Equal-area projection.** California Albers (the projection behind EPSG:3310): standard parallels 34° and 40.5°, centred on 120°W, so sizes on screen are comparable.
- **Small data file, real borders.** `scripts/build-data.ts` copies California's counties out of the national us-atlas TopoJSON and keeps only the arcs they use, re-indexed with their direction preserved. Shared arcs stay shared, which is what neighbour detection relies on. 840 KB → 21 KB. A test checks the committed file still matches a fresh extraction and that every county's coordinates equal the national file's.
- **No made-up numbers.** The two built-in metrics (area and number of bordering counties) are computed from the boundaries. There is no sample population or income data; the CSV import is the way to bring real figures.

## How it was tested

- **84 Vitest tests** (`npm test`): extraction and arc re-indexing, the data-file drift check, neighbours (Orange borders exactly LA, Riverside, San Bernardino, San Diego; the relation is symmetric), area ranking, point-in-county for nine real places inside and outside the state, arrow-key moves for specific pairs and dead ends, full reachability, type-ahead, CSV parsing and import edge cases, quantile classes, and React Testing Library + user-event tests of the keyboard model, live-region text, table sorting, form errors and the import flow. axe-core runs in jsdom for structure and ARIA (contrast is off there because jsdom cannot compute it).
- **9 Playwright runs** (`npm run e2e`) in real Chromium at desktop size and on a Pixel 7 profile: axe with WCAG 2.0/2.1/2.2 A and AA tags (colour contrast included) on load and after selection, an error state and an import; a keyboard journey Orange → Riverside → Orange → San Diego → Imperial with the announcement checked; the focus ring drawn last and no box outline; on a phone, tap to select, no sideways page overflow and 44 px touch targets; and forced-colors mode.
- **Mutation check.** 12 deliberate breaks (dropping the reversed-arc sign, widening the neighbour cone, letting duplicates overwrite, wrong FIPS padding, a constant `aria-sort`, every county a tab stop, not moving focus, unlinking a field error, restoring the box outline, lowering hint-text contrast and unsorted neighbours, plus that guard). 11 were caught. The 12th removed the "skip the current county" guard in the fallback search, which turned out to be redundant: a zero-distance point already gets a 180° angle and falls outside the cone.
- Two real bugs the tests found while writing them: county names with a trailing space before "County" did not match (normalisation trimmed too late), and the browser's focus outline drew a rectangle around the focused county's bounding box.

## Honest limits

- **Not tested with a real screen reader.** The ARIA is checked by axe and by role-based queries, but I have not run it with VoiceOver, NVDA or JAWS. SVG `option` elements and live-region timing can behave differently between them; that is the first thing I would check next.
- axe does not check non-text contrast of map fills (WCAG 1.4.11). The palette was chosen to step in lightness and the borders are dark, but that is a design choice, not a measured result.
- **Boundaries are generalised (1:10m).** Points within a few hundred metres of a county line can land in the wrong county, and computed areas include some water and differ from official land area (statewide total is about 1.6% above the Census land figure).
- "Nearest county" for points outside the state measures to county centroids, not to borders, so a small county can win over a big one whose coast is closer. A test documents that case.
- Arrow-key moves are not always reversible (Right then Left can land somewhere else), because "the county to the east" is not a symmetric relation on irregular shapes.
- Light theme only. California only, though `extractState` works for any state prefix.

## Run it

```bash
npm install
npm run dev        # http://localhost:5198
npm test           # Vitest
npm run e2e        # Playwright (builds and serves on :5199)
npm run data       # regenerate src/data/ca-counties.json from us-atlas
```

Node 22.18+ (the data script runs TypeScript directly).

## Data

County boundaries: US Census Bureau cartographic boundary files, 1:10,000,000, via the [us-atlas](https://github.com/topojson/us-atlas) package (ISC). Census data is public domain.

## License

MIT
