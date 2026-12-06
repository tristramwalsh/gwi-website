/*
 * causes.js — the Home page's §03 "Over time" chart: warming from each
 * group of human drivers since 1850, as stacked areas.
 *
 * From site_data.json (median estimates, °C):
 *   - stacked upwards from zero: CO₂, then methane, N₂O and halogenated
 *     gases, then ozone and other warming agents
 *   - below zero: aerosols and land use
 *   - the net human-induced warming as a red line
 * The groups are sums of components, made by the build (GROUPS in
 * build/derive.py).
 *
 * The areas are drawn at AREA_OPACITY, so the net line stands out. While
 * the pointer is over the chart, each area gets a bar of its own colour at
 * the hovered year, and the chips below the chart (site/index.html) show
 * each group's value in that year, back to the latest year on leaving.
 */

import {
  d3, createChart, yAxis, xAxis, band, line, endDot, crosshair, setLegendValues,
} from "../lib/chart-kit.js";
import { signed } from "../lib/format.js";

const AREA_OPACITY = 0.7;   // the areas a little see-through (the chips' swatches match, in CSS)

/** Draw the chart into container (an empty element), connect it to chips, and return it. */
export function drawCausesChart(container, chips, data) {
  const years = data.series.gwi_annual.index;
  const groups = data.groups;
  const latest = years.length - 1;   // index of the latest year

  // Each group's values (one per year), its colour, and which side of zero
  // it is stacked on, in stacking order (from zero outwards)
  const stack = [
    { name: "co2", values: data.series.gwi_annual.values.co2["50"], color: "var(--c-co2)", up: true },
    { name: "ghg_other", values: groups.ghg_other.values, color: "var(--c-ghg-other)", up: true },
    { name: "warming_other", values: groups.warming_other.values, color: "var(--c-warm-other)", up: true },
    { name: "aerosols_land_use", values: groups.aerosols_land_use.values, color: "var(--c-cool)", up: false },
  ];
  const net = data.series.gwi_annual.values.Ant["50"];

  // Where each area starts and ends: it sits on the outer edge of the ones
  // before it on the same side of zero
  let top = years.map(() => 0);      // outer edge of the areas above zero so far
  let bottom = years.map(() => 0);   // ... and below zero
  for (const group of stack) {
    group.from = group.up ? top : bottom;
    group.to = group.from.map((value, i) => value + group.values[i]);
    if (group.up) top = group.to;
    else bottom = group.to;
  }

  // Show year number i in the chips (the latest year when i is null)
  function showYear(i) {
    const k = i === null ? latest : i;
    chips.querySelector("[data-legend-year]").textContent = String(years[k]);
    for (const group of stack) setLegendValues(chips, group.name, { value: signed(group.values[k], 2) });
    setLegendValues(chips, "net", { value: signed(net[k], 2) });
  }

  // Vertical range: from the bottom of the lowest area to the top of the
  // highest (or the net line), out to whole multiples of 0.5 °C
  const low = Math.floor(Math.min(0, d3.min(bottom)) / 0.5) * 0.5;
  const high = Math.ceil(Math.max(d3.max(top), d3.max(net)) / 0.5) * 0.5;

  const chart = createChart(container, {
    height: 460,
    label: `Stacked area chart of warming from carbon dioxide; methane, nitrous oxide, and halogenated gases; and ozone and other warming agents, and of cooling from aerosols and land use, with net human-induced warming, ${years[0]} to ${years[latest]}`,
  });

  chart.draw(({ plot, width, height }) => {
    const x = d3.scaleLinear([years[0], years[latest]], [0, width]);
    const y = d3.scaleLinear([low, high], [height, 0]);

    yAxis(plot, y, width, { step: 0.5 });
    xAxis(plot, x, height, { every: 25 });
    for (const group of stack) {
      band(plot, x, y, years, group.from, group.to, { color: group.color, opacity: AREA_OPACITY });
    }
    // The net line, with a faint background-coloured edge so it stands out
    // from the areas beneath, and a dot at its end (hidden while hovering)
    line(plot, x, y, years, net, { color: "var(--bg)", width: 6, opacity: 0.6 });
    line(plot, x, y, years, net, { color: "var(--c-human)", width: 3 });
    endDot(plot, x, y, years[latest], net[latest], { color: "var(--c-human)" });

    // Hover readout: a bar spanning each area at the hovered year, in its
    // colour at full strength, and a dot on the net line
    const columns = stack.map((group) => ({ fill: group.color, range: (i) => [group.from[i], group.to[i]] }));
    const lines = [{ color: "var(--c-human)", values: net }];
    crosshair(plot, { x, y, width, height, years, lines, columns, isVisible: () => true, onMove: showYear });
  });

  return chart;
}
