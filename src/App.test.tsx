import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { App } from "./App";
import { atlas } from "./atlasData";
import { parseCoordinate } from "./components/LookupForm";

function setup() {
  const user = userEvent.setup();
  const view = render(<App atlas={atlas} />);
  const map = screen.getByRole("listbox", { name: "California counties map" });
  const announcer = screen.getByTestId("announcer");
  return { user, view, map, announcer };
}

const option = (name: RegExp) => screen.getByRole("option", { name });

async function tabToMap(user: ReturnType<typeof userEvent.setup>) {
  // skip link, metric select, then the map's single tab stop
  await user.tab();
  await user.tab();
  await user.tab();
}

describe("map keyboard model", () => {
  it("is one tab stop with 58 options, the first selected on focus", async () => {
    const { user, map } = setup();
    const options = within(map).getAllByRole("option");
    expect(options).toHaveLength(58);
    expect(options.filter((o) => o.getAttribute("tabindex") === "0")).toHaveLength(1);

    await tabToMap(user);
    expect(document.activeElement).toBe(option(/^Alameda County/));
    expect(option(/^Alameda County/)).toHaveAttribute("aria-selected", "true");
  });

  it("arrow keys move focus and selection geographically and announce the move", async () => {
    const { user, announcer } = setup();
    await tabToMap(user);
    await user.keyboard("o"); // type-ahead → Orange
    expect(document.activeElement).toBe(option(/^Orange County/));

    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(option(/^Riverside County/));
    expect(option(/^Riverside County/)).toHaveAttribute("aria-selected", "true");
    expect(option(/^Orange County/)).toHaveAttribute("aria-selected", "false");
    expect(option(/^Riverside County/)).toHaveAttribute("tabindex", "0");
    expect(announcer).toHaveTextContent(/^Riverside County, Area: [\d,]+ km²\. east of Orange\.$/);
    expect(screen.getByRole("heading", { level: 2, name: "Riverside County" })).toBeInTheDocument();
  });

  it("says so when there is no county in that direction and stays put", async () => {
    const { user, announcer } = setup();
    await tabToMap(user);
    await user.keyboard("dd"); // Del Norte
    expect(document.activeElement).toBe(option(/^Del Norte County/));
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(option(/^Del Norte County/));
    expect(announcer).toHaveTextContent("No county north of Del Norte.");
  });

  it("Home and End jump to the first and last county A–Z", async () => {
    const { user } = setup();
    await tabToMap(user);
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(option(/^Yuba County/));
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(option(/^Alameda County/));
  });

  it("announces when no county starts with a letter", async () => {
    const { user, announcer } = setup();
    await tabToMap(user);
    await user.keyboard("q");
    expect(announcer).toHaveTextContent("No county starts with Q.");
  });

  it("clicking a county selects it", async () => {
    const { user } = setup();
    await user.click(option(/^Kern County/));
    expect(option(/^Kern County/)).toHaveAttribute("aria-selected", "true");
  });
});

describe("details, table and sync", () => {
  it("neighbour buttons move the selection and the focus to the map", async () => {
    const { user } = setup();
    await user.click(option(/^Orange County/));
    const details = screen.getByRole("heading", { name: "Orange County" }).closest("section")!;
    expect(within(details).getByText("Borders 4 counties")).toBeInTheDocument();
    await user.click(within(details).getByRole("button", { name: "San Diego" }));
    expect(document.activeElement).toBe(option(/^San Diego County/));
  });

  it("table 'show on map' selects the county, marks the row and focuses the map", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Show Mono on the map" }));
    expect(document.activeElement).toBe(option(/^Mono County/));
    const row = screen.getByRole("button", { name: "Show Mono on the map" }).closest("tr")!;
    expect(row).toHaveAttribute("aria-current", "true");
  });

  it("sortable headers set aria-sort and reorder rows", async () => {
    const { user } = setup();
    const table = screen.getByRole("table");
    const areaHeader = within(table).getByRole("columnheader", { name: /Area/ });
    const countyHeader = within(table).getByRole("columnheader", { name: /County/ });
    expect(countyHeader).toHaveAttribute("aria-sort", "ascending");
    expect(areaHeader).not.toHaveAttribute("aria-sort");

    await user.click(within(areaHeader).getByRole("button"));
    expect(areaHeader).toHaveAttribute("aria-sort", "descending");
    expect(countyHeader).not.toHaveAttribute("aria-sort");
    const firstRow = () => within(table).getAllByRole("rowheader")[0];
    expect(firstRow()).toHaveTextContent("San Bernardino");

    await user.click(within(areaHeader).getByRole("button"));
    expect(areaHeader).toHaveAttribute("aria-sort", "ascending");
    expect(firstRow()).toHaveTextContent("San Francisco");
  });

  it("changing the metric changes accessible names and legend", async () => {
    const { user } = setup();
    await user.selectOptions(screen.getByRole("combobox", { name: "Colour by" }), "borders");
    expect(option(/^Orange County, Bordering counties: 4$/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Bordering counties, quantile/ })).toBeInTheDocument();
  });
});

describe("coordinate lookup", () => {
  it("finds the county for Costa Mesa and selects it", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Costa Mesa" }));
    expect(screen.getByText("33.6411, -117.9187 is in Orange County.")).toBeInTheDocument();
    expect(document.activeElement).toBe(option(/^Orange County/));
  });

  it("explains a point outside California", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Pacific Ocean" }));
    expect(screen.getByText(/is not inside any California county/)).toBeInTheDocument();
  });

  it("marks invalid fields, links the error and moves focus to the first one", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText("Longitude"), "200");
    await user.click(screen.getByRole("button", { name: "Find county" }));
    const lat = screen.getByLabelText("Latitude");
    const lon = screen.getByLabelText("Longitude");
    expect(lat).toHaveAttribute("aria-invalid", "true");
    expect(lat).toHaveAccessibleDescription("Latitude is required.");
    expect(lon).toHaveAccessibleDescription("Longitude must be between -180 and 180.");
    expect(document.activeElement).toBe(lat);
  });

  it.each([
    ["33.64", "lat", 33.64, undefined],
    ["+33", "lat", 33, undefined],
    ["91", "lat", undefined, "Latitude must be between -90 and 90."],
    ["33,64", "lat", undefined, "Latitude must be a decimal number, like 33.64."],
    ["1e2", "lon", undefined, "Longitude must be a decimal number, like -117.92."],
    ["", "lon", undefined, "Longitude is required."],
  ] as const)("parseCoordinate(%j, %s)", (raw, kind, value, error) => {
    expect(parseCoordinate(raw, kind)).toEqual(error ? { error } : { value });
  });
});

describe("CSV import", () => {
  it("applies data, switches the metric, lists skipped rows, and can be removed", async () => {
    const { user } = setup();
    fireEvent.change(screen.getByLabelText("CSV text"), {
      target: { value: "county,Libraries\nOrange,34\nAtlantis,2" },
    });
    await user.click(screen.getByRole("button", { name: "Apply CSV" }));
    expect(screen.getByText(/Imported “Libraries” for 1 of 58 counties; 1 row skipped\./)).toBeInTheDocument();
    expect(screen.getByText('Line 3: "Atlantis" is not a county in this map.')).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Colour by" })).toHaveValue("imported");
    expect(option(/^Orange County, Libraries: 34$/)).toBeInTheDocument();
    expect(option(/^Kern County, Libraries: no data$/)).toBeInTheDocument();
    expect(screen.getByText("No data", { selector: "li" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove imported data" }));
    expect(screen.getByRole("combobox", { name: "Colour by" })).toHaveValue("area");
    expect(screen.queryByRole("option", { name: /Libraries/ })).not.toBeInTheDocument();
  });

  it("shows a linked error for a CSV without a key column", async () => {
    const { user } = setup();
    fireEvent.change(screen.getByLabelText("CSV text"), { target: { value: "a,b\n1,2" } });
    await user.click(screen.getByRole("button", { name: "Apply CSV" }));
    const box = screen.getByLabelText("CSV text");
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription(/No key column/);
  });
});

describe("axe (jsdom: structure and ARIA only, contrast is checked in Playwright)", () => {
  it("has no violations, before and after selecting and importing", async () => {
    const { user } = setup();
    const run = async () => {
      const result = await axe.run(document.body, {
        rules: { "color-contrast": { enabled: false } },
      });
      return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`);
    };
    expect(await run()).toEqual([]);
    await user.click(option(/^Orange County/));
    await user.click(screen.getByRole("button", { name: "Find county" }));
    fireEvent.change(screen.getByLabelText("CSV text"), { target: { value: "county,v\nOrange,1" } });
    await user.click(screen.getByRole("button", { name: "Apply CSV" }));
    expect(await run()).toEqual([]);
  });
});
