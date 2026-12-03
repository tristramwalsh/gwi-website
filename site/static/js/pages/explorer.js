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
 */

import { loadSiteData } from "../lib/data.js";
import { explorerChart } from "../charts/explorer.js";

const SERIES_COLOURS = 12;   // --c-series-1 … --c-series-12
const MIN_SPAN = 10;         // the shortest period shown, in years

let changed = () => {};   // redraws the charts, once they exist (below)

// -----------------------------------------------------------------------------
// Component picker
// -----------------------------------------------------------------------------

const boxes = [...document.querySelectorAll(".picker-tree input")];
const count = document.getElementById("picker-count");
const slots = new Map();     // component -> its series colour number (0, 1, …)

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
// Ranges switch, marked year and charts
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
const [baseFrom, baseTo] = document.getElementById("level-chart").dataset.baseline.split(" ").map(Number);

const charts = [
  explorerChart(document.getElementById("level-chart"), {
    years: annual.index,
    seriesYears: annual.index,
    valuesOf: (key) => (key === "Obs" ? data.series.obs_annual.values.Obs : annual.values[key]),
    region: { from: baseFrom, to: baseTo, label: ["Pre-industrial baseline", `${baseFrom}–${baseTo}`] },
    label: "Chart of the level of warming from each component picked, in °C",
    ...pointer,
  }),
  explorerChart(document.getElementById("rate-chart"), {
    years: annual.index,
    seriesYears: rates.index,
    valuesOf: (key) => perDecade(key === "Obs" ? data.series.obs_rates.values.Obs : rates.values[key]),
    region: { from: annual.index[0], to: rates.index[0], label: ["Decadal rates start", `in ${rates.index[0]}`], hatched: true },
    label: "Chart of the rate of warming from each component picked, in °C per decade",
    ...pointer,
  }),
];

changed = () => {
  for (const chart of charts) chart.update(selection(), period(), showRanges());
};
changed();
