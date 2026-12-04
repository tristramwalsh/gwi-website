/*
 * explorer.js — the Explorer page.
 *
 * The component picker: a checkbox for each component (written by the
 * build in explorer.html), ready-made selections and a Clear button.
 *
 * Each checkbox carries its component's colour (data-color, from
 * tokens.css), so it looks the same whatever else is picked, and how it is
 * drawn (data-symbol); its symbol beside it is reused by the readout.
 *
 * The period: ready-made periods ("All", "Since 1980") and a slider with
 * two handles, for the first and last year shown. The handles stay at
 * least MIN_SPAN years apart, and a ready-made period shows as pressed
 * while the slider matches it.
 *
 * "Show 5–95% ranges" switches the charts' shaded ranges on and off.
 *
 * The charts (static/js/charts/explorer.js) are redrawn after any change:
 * the components picked (in tree order), the period and the ranges switch.
 * Both charts mark the same year: the one under the pointer on either
 * chart, or the one pinned by a click (click again to release it). The hint
 * above the charts says which year is pinned. Dragging across a chart shows
 * just the years dragged over (at least MIN_SPAN); a double-click shows
 * every year again.
 *
 * The readout table below the charts lists each component picked, at the
 * marked year (or the period's last year, if none): its level and its rate
 * over the decade to that year ("–" before the first decade in the rates
 * file), each with its 5–95% range. The rows are nested as in the picker's
 * tree, with the tree lines of the Home page's full breakdown: each
 * component sits under the nearest of its parents that is also picked.
 */

import { loadSiteData } from "../lib/data.js";
import { explorerChart } from "../charts/explorer.js";
import { signed } from "../lib/format.js";
import { bindPngButtons } from "../lib/png.js";

const MIN_SPAN = 10;   // the shortest period shown, in years
// 3 decimal places on this page only (the rest of the site uses 2): small
// but real signals such as the solar cycle would otherwise read as 0.00
const DECIMALS = 3;    // decimal places in the readout (matches charts/explorer.js)

let changed = () => {};   // redraws the charts, once they exist (below)
let pinned = null;        // the year pinned by a click, or null
let pointed = null;       // the year under the pointer, or null

// -----------------------------------------------------------------------------
// Component picker
// -----------------------------------------------------------------------------

const boxes = [...document.querySelectorAll(".picker-tree input")];
const pickerPresets = [...document.querySelectorAll(".picker-presets .preset")];
const count = document.getElementById("picker-count");

// Each component's parent in the tree (null at the top): the nearest row
// above it with a smaller depth
const parentOf = new Map();
const ancestors = [];   // while reading down the tree: the row at each depth
for (const box of boxes) {
  const depth = Number(box.dataset.depth);
  ancestors.length = depth;
  parentOf.set(box.value, ancestors[depth - 1] ?? null);
  ancestors[depth] = box.value;
}

/** The picked components, in tree order: [{key, name, color, symbol,
 *  legendSymbol}], legendSymbol being the symbol's SVG in the picker. */
function selection() {
  return boxes.filter((box) => box.checked).map((box) => ({
    key: box.value,
    name: box.parentElement.querySelector(".picker-name").textContent,
    color: box.dataset.color,
    symbol: box.dataset.symbol,
    legendSymbol: box.nextElementSibling,
  }));
}

/** Show the number picked, which ready-made selection (if any) it is, and redraw. */
function update() {
  const checked = new Set(boxes.filter((box) => box.checked).map((box) => box.value));
  count.textContent = checked.size;
  for (const button of pickerPresets) {
    const keys = button.dataset.components.split(" ");
    button.setAttribute("aria-pressed", keys.length === checked.size && keys.every((k) => checked.has(k)));
  }
  changed();
}

/** Pick exactly these components. */
function pick(keys) {
  for (const box of boxes) box.checked = keys.includes(box.value);
  update();
}

for (const box of boxes) box.addEventListener("change", update);
for (const button of pickerPresets) {
  button.addEventListener("click", () => pick(button.dataset.components.split(" ")));
}
document.getElementById("picker-clear").addEventListener("click", () => pick([]));

update();   // the count for the default selection

// -----------------------------------------------------------------------------
// Period
// -----------------------------------------------------------------------------

const from = document.getElementById("period-from");
const to = document.getElementById("period-to");
const track = from.parentElement;
const periods = [...document.querySelectorAll(".period-presets .preset")];
const first = Number(from.min);
const last = Number(from.max);

/** The years shown: {start, end}. */
function period() {
  return { start: Number(from.value), end: Number(to.value) };
}

/** Show the period: the years, the highlighted stretch of the track, and
 *  which ready-made period (if any) it is. */
function showPeriod() {
  const { start, end } = period();
  document.getElementById("period-start").textContent = start;
  document.getElementById("period-end").textContent = end;
  track.style.setProperty("--from", (start - first) / (last - first));
  track.style.setProperty("--to", (end - first) / (last - first));
  for (const button of periods) {
    const pressed = Number(button.dataset.start) === start && end === last;
    button.setAttribute("aria-pressed", pressed);
  }
  changed();
}

/** Set the period to these years, releasing any mark left outside it. */
function setPeriod(start, end) {
  start = Number(start);
  end = Number(end);
  from.value = start;
  to.value = end;
  if (pinned !== null && (pinned < start || pinned > end)) pinned = null;
  pointed = null;
  showPeriod();
}

/** Show the years from start to end, widened about their middle to at
 *  least MIN_SPAN years, and moved if need be to stay within the data. */
function zoomTo(start, end) {
  const span = Math.max(MIN_SPAN, end - start);
  const middle = (start + end) / 2;
  const startYear = Math.min(last - span, Math.max(first, Math.round(middle - span / 2)));
  setPeriod(startYear, startYear + span);
}

// Each handle stops MIN_SPAN years short of the other
from.addEventListener("input", () => setPeriod(Math.min(Number(from.value), Number(to.value) - MIN_SPAN), to.value));
to.addEventListener("input", () => setPeriod(from.value, Math.max(Number(to.value), Number(from.value) + MIN_SPAN)));
for (const button of periods) {
  button.addEventListener("click", () => setPeriod(button.dataset.start, last));
}

// -----------------------------------------------------------------------------
// Ranges switch
// -----------------------------------------------------------------------------

const rangesSwitch = document.getElementById("show-ranges");
const showRanges = () => rangesSwitch.getAttribute("aria-pressed") === "true";
rangesSwitch.addEventListener("click", () => {
  rangesSwitch.setAttribute("aria-pressed", !showRanges());
  changed();
});

// -----------------------------------------------------------------------------
// Data
// -----------------------------------------------------------------------------

bindPngButtons();   // the PNG buttons above the charts

const data = await loadSiteData();
const annual = data.series.gwi_annual;
const rates = data.series.gwi_rates;
const obsAnnual = data.series.obs_annual;
const obsRates = data.series.obs_rates;

/** Pick out byPercentile's values at years (null where sourceYears has none), scaled by scale. */
function align(years, sourceYears, byPercentile, scale = 1) {
  const indexOf = new Map(sourceYears.map((year, i) => [year, i]));
  return Object.fromEntries(Object.entries(byPercentile).map(([p, values]) => [
    p,
    years.map((year) => (indexOf.has(year) ? values[indexOf.get(year)] * scale : null)),
  ]));
}

// Each component's values by percentile ({"5", "50", "95"}, one per year):
// its level in °C, and its rate in °C per decade (the rates files are per
// year). Observed warming has files of its own, which may cover a different
// span of years, so they are lined up by year onto the GWI series.
const rateYears = rates.index.filter((year) => year >= first && year <= last);
const levels = {
  ...annual.values,
  Obs: align(annual.index, obsAnnual.index, obsAnnual.values.Obs),
};
const decadal = {
  ...Object.fromEntries(Object.entries(rates.values).map(([key, values]) => [key, align(rateYears, rates.index, values, 10)])),
  Obs: align(rateYears, obsRates.index, obsRates.values.Obs, 10),
};

// -----------------------------------------------------------------------------
// Charts, and the year they mark
// -----------------------------------------------------------------------------

// The year marked on both charts: the pinned one, else the one under the
// pointer (null: none)
const hint = document.getElementById("explorer-hint");
const hintText = hint.textContent;   // as written in explorer.html

function showMarks() {
  const year = pinned ?? pointed;
  for (const chart of charts) chart.mark(year, pinned !== null);
  hint.textContent = pinned === null ? hintText : `Pinned at ${pinned} · click the chart to release`;
  showReadout();
}

// What the pointer does on either chart (charts/explorer.js)
const pointer = {
  onPoint: (year) => {
    if (year === pointed) return;   // same year: nothing to change
    pointed = year;
    showMarks();
  },
  onClick: (year) => { pinned = pinned === null ? year : null; showMarks(); },
  onZoom: zoomTo,
  onReset: () => { pinned = null; setPeriod(first, last); },
};

const [baseFrom, baseTo] = document.getElementById("level-chart").dataset.baseline.split(" ").map(Number);
const charts = [
  explorerChart(document.getElementById("level-chart"), {
    seriesYears: annual.index,
    valuesOf: (key) => levels[key],
    region: { from: baseFrom, to: baseTo, label: ["Pre-industrial baseline", `${baseFrom}–${baseTo}`] },
    label: "Chart of the level of warming from each component picked, in °C",
    ...pointer,
  }),
  explorerChart(document.getElementById("rate-chart"), {
    seriesYears: rateYears,
    valuesOf: (key) => decadal[key],
    region: { from: first, to: rateYears[0] ?? first, label: ["Decadal rates start", `in ${rateYears[0]}`], hatched: true },
    label: "Chart of the rate of warming from each component picked, in °C per decade",
    ...pointer,
  }),
];

// -----------------------------------------------------------------------------
// Readout table
// -----------------------------------------------------------------------------

const readoutYears = document.querySelectorAll(".readout-year");
const readoutRows = document.getElementById("readout-rows");

/**
 * The picked components as tree rows, in order (each, then the ones under
 * it), as build/render.py tree_rows() does for the Home page: each with its
 * depth (0 at the top), isLast (the last under its parent), and rails: for
 * each level between the top and its parent, true if a tree line runs down
 * past the row there.
 */
function treeRows(picked) {
  const keys = new Set(picked.map((c) => c.key));
  const under = new Map(picked.map((c) => [c.key, []]));   // component -> the picked ones under it
  const tops = [];
  for (const component of picked) {
    let parent = parentOf.get(component.key);
    while (parent !== null && !keys.has(parent)) parent = parentOf.get(parent);   // skip parents not picked
    (parent === null ? tops : under.get(parent)).push(component);
  }
  const rows = [];
  const add = (component, rails, isLast, depth) => {
    const children = under.get(component.key);
    rows.push({ ...component, depth, isLast, rails, group: children.length > 0 });
    // A top row has no line of its own, so its children's rails start empty
    const childRails = depth > 0 ? [...rails, !isLast] : [];
    children.forEach((child, i) => add(child, childRails, i === children.length - 1, depth + 1));
  };
  tops.forEach((component, i) => add(component, [], i === tops.length - 1, 0));
  return rows;
}

/** Fill the readout for the marked year, or the period's last year. */
function showReadout() {
  const year = pinned ?? pointed ?? period().end;
  const level = annual.index.indexOf(year);
  const rate = rateYears.indexOf(year);   // -1 before the first decade
  const cells = (values, i) => (i < 0 || values["50"][i] === null
    ? ["–", ""]
    : [signed(values["50"][i], DECIMALS), `${signed(values["5"][i], DECIMALS)} to ${signed(values["95"][i], DECIMALS)}`]);
  for (const span of readoutYears) span.textContent = year;
  readoutRows.replaceChildren(...treeRows(selection()).map(({ key, name, color, legendSymbol, depth, isLast, rails, group }) => {
    const [levelValue, levelRange] = cells(levels[key], level);
    const [rateValue, rateRange] = cells(decadal[key], rate);
    const row = document.createElement("tr");
    row.innerHTML = `
      <td><span class="tree-label">
        ${rails.map((on) => `<span class="tree-rail${on ? " is-on" : ""}"></span>`).join("")}
        ${depth > 0 ? `<span class="tree-elbow${isLast ? " is-last" : ""}"></span>` : ""}
        <span class="tree-key" style="--series: ${color}"></span>
        <span class="tree-name${group ? " is-group" : ""}"></span>
      </span></td>
      <td class="readout-number">${levelValue}</td>
      <td class="readout-range">${levelRange}</td>
      <td class="readout-number">${rateValue}</td>
      <td class="readout-range">${rateRange}</td>`;
    row.querySelector(".tree-key").append(legendSymbol.cloneNode(true));
    row.querySelector(".tree-name").textContent = name;   // as text, never as HTML
    return row;
  }));
}

// -----------------------------------------------------------------------------
// Redraw after any change
// -----------------------------------------------------------------------------

changed = () => {
  for (const chart of charts) chart.update(selection(), period(), showRanges());
  showMarks();
};
changed();
