/*
 * explorer.js — the Explorer page.
 *
 * The component picker: a checkbox for each component (written by the
 * build in explorer.html), ready-made selections and a Clear button.
 *
 * Colours: human-induced, natural and observed keep their own colours
 * (data-color on the checkbox, as on every page). Every other picked
 * component takes the first Explorer series colour not already in use
 * (--c-series-1 to -12 in tokens.css), and keeps it while it stays picked,
 * so picking another component never recolours the ones already shown.
 * Past the twelfth, colours repeat and the line is dashed.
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
import { explorerChart, KIND } from "../charts/explorer.js";
import { signed } from "../lib/format.js";

const SERIES_COLOURS = 12;   // --c-series-1 … --c-series-12
const MIN_SPAN = 10;         // the shortest period shown, in years

let changed = () => {};   // redraws the charts, once they exist (below)

// -----------------------------------------------------------------------------
// Component picker
// -----------------------------------------------------------------------------

const boxes = [...document.querySelectorAll(".picker-tree input")];
const count = document.getElementById("picker-count");
const slots = new Map();     // component -> its series colour number (0, 1, …)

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

/** The picked components, in tree order: [{key, name, color, dashed}]. */
function selection() {
  return boxes.filter((box) => box.checked).map((box) => {
    const slot = slots.get(box.value);
    return {
      key: box.value,
      name: box.nextElementSibling.textContent,
      color: colourOf(box),
      dashed: slot !== undefined && slot >= SERIES_COLOURS,
    };
  });
}

function colourOf(box) {
  if (box.dataset.color) return box.dataset.color;
  return `var(--c-series-${(slots.get(box.value) % SERIES_COLOURS) + 1})`;
}

/** Give a newly picked component the first free series colour. */
function takeSlot(box) {
  if (box.dataset.color || slots.has(box.value)) return;
  const used = new Set(slots.values());
  let slot = 0;
  while (used.has(slot)) slot += 1;
  slots.set(box.value, slot);
}

/** Show the current selection: box colours and the count. */
function update() {
  for (const box of boxes) {
    if (!box.checked) slots.delete(box.value);
    else takeSlot(box);
    box.style.setProperty("--series", box.checked ? colourOf(box) : "");
  }
  count.textContent = boxes.filter((box) => box.checked).length;
  changed();
}

/** Pick exactly these components, colouring them in the order given. */
function pick(keys) {
  slots.clear();
  for (const box of boxes) box.checked = false;
  for (const key of keys) {
    const box = boxes.find((b) => b.value === key);
    box.checked = true;
    takeSlot(box);
  }
  update();
}

for (const box of boxes) box.addEventListener("change", update);
for (const button of document.querySelectorAll(".picker-presets .preset")) {
  button.addEventListener("click", () => pick(button.dataset.components.split(" ")));
}
document.getElementById("picker-clear").addEventListener("click", () => pick([]));

// The default selection, in tree order
pick(boxes.filter((box) => box.checked).map((box) => box.value));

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

/** Set the period to these years. */
function setPeriod(start, end) {
  from.value = start;
  to.value = end;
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
// Ranges switch, marked year, charts and readout
// -----------------------------------------------------------------------------

const rangesSwitch = document.getElementById("show-ranges");
const showRanges = () => rangesSwitch.getAttribute("aria-pressed") === "true";
rangesSwitch.addEventListener("click", () => {
  rangesSwitch.setAttribute("aria-pressed", !showRanges());
  changed();
});

// The year marked on both charts: the pinned one, else the one under the
// pointer (null: none)
const hint = document.getElementById("explorer-hint");
const hintText = hint.textContent;   // as written in explorer.html
let pinned = null;
let pointed = null;

function showMarks() {
  const year = pinned ?? pointed;
  for (const chart of charts) chart.mark(year, pinned !== null);
  hint.textContent = pinned === null ? hintText : `Pinned at ${pinned} · click the chart to release`;
  showReadout();
}

const pointer = {
  onPoint: (year) => {
    if (year === pointed) return;   // same year: nothing to change
    pointed = year;
    showMarks();
  },
  onClick: (year) => { pinned = pinned === null ? year : null; showMarks(); },
  onZoom: zoomTo,
  onReset: () => { pinned = null; setPeriod(first, last); showMarks(); },
};

const data = await loadSiteData();
const annual = data.series.gwi_annual;
const rates = data.series.gwi_rates;
const perDecade = (byPercentile) =>
  Object.fromEntries(Object.entries(byPercentile).map(([p, values]) => [p, values.map((v) => v * 10)]));
// Each component's values by percentile: its level in °C, and its rate in
// °C per decade
const levelOf = (key) => (key === "Obs" ? data.series.obs_annual.values.Obs : annual.values[key]);
const rateOf = (key) => perDecade(key === "Obs" ? data.series.obs_rates.values.Obs : rates.values[key]);
const [baseFrom, baseTo] = document.getElementById("level-chart").dataset.baseline.split(" ").map(Number);

const charts = [
  explorerChart(document.getElementById("level-chart"), {
    years: annual.index,
    seriesYears: annual.index,
    valuesOf: levelOf,
    region: { from: baseFrom, to: baseTo, label: ["Pre-industrial baseline", `${baseFrom}–${baseTo}`] },
    label: "Chart of the level of warming from each component picked, in °C",
    ...pointer,
  }),
  explorerChart(document.getElementById("rate-chart"), {
    years: annual.index,
    seriesYears: rates.index,
    valuesOf: rateOf,
    region: { from: annual.index[0], to: rates.index[0], label: ["Decadal rates start", `in ${rates.index[0]}`], hatched: true },
    label: "Chart of the rate of warming from each component picked, in °C per decade",
    ...pointer,
  }),
];

// The readout: a row for each component picked, at the marked year or the
// period's last year
const readoutYears = document.querySelectorAll(".readout-year");
const readoutRows = document.getElementById("readout-rows");

/**
 * The picked components as tree rows, in order (each, then the ones under
 * it), as build/render.py tree_rows() does for the Home page: each with its
 * depth (0 at the top), whether it is the last under its parent, and rails,
 * for each level between the top and its parent, true if a tree line runs
 * down past the row there.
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
  const add = (component, rails, last, depth) => {
    const children = under.get(component.key);
    rows.push({ ...component, depth, last, rails, group: children.length > 0 });
    // A top row has no line of its own, so its children's rails start empty
    const childRails = depth > 0 ? [...rails, !last] : [];
    children.forEach((child, i) => add(child, childRails, i === children.length - 1, depth + 1));
  };
  tops.forEach((component, i) => add(component, [], i === tops.length - 1, 0));
  return rows;
}

function showReadout() {
  const year = pinned ?? pointed ?? period().end;
  const level = annual.index.indexOf(year);
  const rate = rates.index.indexOf(year);   // -1 before the first decade
  const range = (values, i) => `${signed(values["5"][i], 2)} to ${signed(values["95"][i], 2)}`;
  for (const span of readoutYears) span.textContent = year;
  readoutRows.replaceChildren(...treeRows(selection()).map(({ key, name, color, dashed, depth, last, rails, group }) => {
    const levels = levelOf(key);
    const decadal = rateOf(key);
    const row = document.createElement("tr");
    row.innerHTML = `
      <td><span class="tree-label">
        ${rails.map((on) => `<span class="tree-rail${on ? " is-on" : ""}"></span>`).join("")}
        ${depth > 0 ? `<span class="tree-elbow${last ? " is-last" : ""}"></span>` : ""}
        <span class="tree-key"><span class="readout-swatch ${KIND[key] || "line"}${dashed ? " dashed" : ""}" style="--series: ${color}"></span></span>
        <span class="tree-name${group ? " is-group" : ""}"></span>
      </span></td>
      <td class="readout-number">${signed(levels["50"][level], 2)}</td>
      <td class="readout-range">${range(levels, level)}</td>
      <td class="readout-number">${rate < 0 ? "–" : signed(decadal["50"][rate], 2)}</td>
      <td class="readout-range">${rate < 0 ? "" : range(decadal, rate)}</td>`;
    row.querySelector(".tree-name").textContent = name;   // as text, never as HTML
    return row;
  }));
}

changed = () => {
  for (const chart of charts) chart.update(selection(), period(), showRanges());
  showReadout();
};
changed();
