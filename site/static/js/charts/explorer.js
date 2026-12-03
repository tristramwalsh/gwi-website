/*
 * explorer.js (charts) — the Explorer's level and rate charts.
 *
 * Both charts are drawn by explorerChart(), for whichever components are
 * picked and over the period chosen (static/js/pages/explorer.js). Each
 * component is drawn as its symbol in the picker says (explorer.html):
 *   - "band": a line in its colour, with its 5–95% range shaded when
 *     ranges are shown;
 *   - "observed" (observed warming): dots, with 5–95% whiskers when ranges
 *     are shown;
 *   - "bars" (internal variability): bars from zero, as on the Home page.
 * Dots and bars mark the two that are not forced responses.
 * The y axis fits whatever is shown in the period, always including zero.
 *
 * Each chart also shades one stretch of years, labelled if the label fits:
 * the level chart its pre-industrial baseline, the rate chart (hatched) the
 * years before the first decade in the rates file.
 *
 * Reading values: the page marks one year on both charts at once (mark()),
 * with a line at that year, a dot on each component and its value in its
 * colour by the right-hand axis (nudged apart so they never overlap). The
 * line is dashed while it follows the pointer and solid once pinned. The
 * chart reports what the pointer does, and the page decides what it means:
 *   onPoint(year)     the pointer is over this year (null: it has left)
 *   onClick(year)     a click or tap at this year (to pin or release it)
 *   onZoom(from, to)  a drag across these years (to show just them)
 *   onReset()         a double-click (to show every year again)
 */

import { d3, createChart, svgElement, yAxis, xAxis, band, line, dots, whiskers } from "../lib/chart-kit.js";
import { signed } from "../lib/format.js";

const YEAR_STEPS = [50, 25, 10, 5, 2, 1];   // years between labels on the x axis (see yearStep)
// 3 decimal places on this page only (the rest of the site uses 2): small
// but real signals such as the solar cycle would otherwise read as 0.00.
// The y axis never steps finer than that, so near-zero views (e.g. halogens
// early on) don't get labels like +0.0000005.
const DECIMALS = 3;      // decimal places on marked values (matches pages/explorer.js)
const MIN_STEP = 0.001;  // °C (or °C/decade): the finest y-axis step, matching 3 d.p.
const MARGIN = { top: 12, right: 60, bottom: 32, left: 60 };   // room for 3 d.p. labels either side
const LABEL_GAP = 14;    // px: the least space between two values at the right
const DRAG = 5;          // px: how far the pointer moves before a click is a drag

/**
 * Create a chart in container and return {update, mark}.
 *   seriesYears     the years of the values (e.g. a rate's final years)
 *   valuesOf(key)   a component's values by percentile ({"5", "50", "95"})
 *   region          {from, to, label, hatched}: the shaded stretch of years;
 *                   label is a list of lines
 *   label           the chart's description, for screen readers
 *   onPoint, onClick, onZoom, onReset: see above
 * update(picked, {start, end}, showRanges) draws the components picked
 * ([{key, color, symbol}]) over the years start to end.
 * mark(year, pinned) marks a year (null: none).
 */
export function explorerChart(container, { seriesYears, valuesOf, region, label, onPoint, onClick, onZoom, onReset }) {
  // Narrow enough for a phone (minWidth), so it never scrolls sideways
  const chart = createChart(container, { height: 400, minWidth: 280, margin: MARGIN, label });
  const indexOf = new Map(seriesYears.map((year, i) => [year, i]));
  let picked = [];
  let period = { start: seriesYears[0], end: seriesYears[seriesYears.length - 1] };   // until update()
  let showRanges = true;
  let marked = { year: null, pinned: false };
  let showMark = () => {};   // draws the marked year; set by each drawing

  chart.draw(({ svg, plot, width, height }) => {
    // The values in the period
    const inPeriod = seriesYears.map((year) => year >= period.start && year <= period.end);
    const shownYears = seriesYears.filter((_, i) => inPeriod[i]);
    const cut = (values) => values.filter((_, i) => inPeriod[i]);
    const series = picked.map((component) => {
      const values = valuesOf(component.key);
      return { ...component, low: cut(values["5"]), mid: cut(values["50"]), high: cut(values["95"]) };
    });
    const drawnAs = (symbol) => series.filter((s) => s.symbol === symbol);

    // Vertical range: zero and every value shown (bars have no range), out to
    // whole grid steps with a little room; never finer than MIN_STEP (0.001)
    const shown = series
      .flatMap((s) => (showRanges && s.symbol !== "bars" ? [s.low, s.high] : [s.mid]))
      .flat()
      .filter(Number.isFinite);
    const [low, high] = shown.length ? d3.extent([0, ...shown]) : [-0.5, 0.5];
    const room = shown.length ? Math.max(high - low, 2 * MIN_STEP) * 0.06 : 0;
    const step = shown.length ? Math.max(MIN_STEP, d3.tickStep(low - room, high + room, 6)) : 0.5;
    const x = d3.scaleLinear([period.start, period.end], [0, width]);
    const y = d3.scaleLinear(
      [Math.floor((low - room) / step) * step, Math.ceil((high + room) / step) * step],
      [height, 0],
    );

    // The shaded stretch, clipped to the period, behind everything else
    const from = Math.max(region.from, period.start);
    const to = Math.min(region.to, period.end);
    if (to > from) {
      svgElement(plot, "rect", {
        class: "explorer-region", x: x(from), width: x(to) - x(from), height,
        style: region.hatched ? `fill: ${hatch(svg, `${container.id}-hatch`)}` : undefined,
      });
      const texts = region.label.map((words, n) => {
        const text = svgElement(plot, "text", { class: "explorer-region-label", x: x(from) + 10, y: 20 + n * 16 });
        text.textContent = words;
        return text;
      });
      const room = x(to) - x(from) - 20;
      if (texts.some((text) => text.getComputedTextLength() > room)) texts.forEach((text) => text.remove());
    }

    yAxis(plot, y, width, { step });
    xAxis(plot, x, height, { every: yearStep(period, width) });

    // Back to front: bars, ranges, observations, then lines. Bars are 60%
    // of the space per year, between 1 and 6 px wide.
    const barWidth = Math.min(6, Math.max(1, (0.6 * width) / (period.end - period.start)));
    for (const s of drawnAs("bars")) {
      whiskers(plot, x, y, shownYears, shownYears.map(() => 0), s.mid, { color: s.color, width: barWidth, opacity: 0.55 });
    }
    if (showRanges) {
      for (const s of drawnAs("band")) {
        band(plot, x, y, shownYears, s.low, s.high, { color: s.color, opacity: 0.14 });
      }
    }
    for (const s of drawnAs("observed")) {
      if (showRanges) whiskers(plot, x, y, shownYears, s.low, s.high, { color: s.color });
      dots(plot, x, y, shownYears, s.mid, { color: s.color, size: 4 });
    }
    for (const s of drawnAs("band")) {
      line(plot, x, y, shownYears, s.mid, { color: s.color });
    }

    // The marked year: a line, a dot on each component, the year at the
    // foot, and each value by the right-hand axis
    const marks = svgElement(plot, "g", { class: "explorer-marks" });
    showMark = () => {
      marks.replaceChildren();
      const { year, pinned } = marked;
      if (year === null || year < period.start || year > period.end) return;
      const at = x(year);
      svgElement(marks, "line", { class: pinned ? "pinned" : undefined, x1: at, x2: at, y1: 0, y2: height });
      const yearText = svgElement(marks, "text", { class: "explorer-mark-year", x: at + 6, y: height - 8 });
      yearText.textContent = year;
      if (at + 6 + yearText.getComputedTextLength() > width) {   // no room on the right: put it on the left
        yearText.setAttribute("x", at - 6);
        yearText.setAttribute("text-anchor", "end");
      }
      const values = series
        .map((s) => ({ color: s.color, value: valuesOf(s.key)["50"][indexOf.get(year)] }))
        .filter(({ value }) => Number.isFinite(value));
      for (const { color, value } of values) {
        svgElement(marks, "circle", { cx: at, cy: y(value), r: 4, style: `fill: ${color}` });
      }
      for (const { color, value, top } of spreadOut(values.map((v) => ({ ...v, top: y(v.value) })), height)) {
        const text = svgElement(marks, "text", { class: "explorer-mark-value", x: width + 8, y: top, style: `fill: ${color}` });
        text.textContent = signed(value, DECIMALS);
      }
    };
    showMark();

    // A box shaded across the years being dragged over
    const dragBox = svgElement(plot, "rect", { class: "explorer-drag", height, width: 0 });

    // On top, catching the pointer
    const target = svgElement(plot, "rect", { class: "hover-target explorer-target", width, height });
    // Where the pointer is: in px across the plot (kept within it), and as
    // the nearest year
    const across = (event) => Math.min(width, Math.max(0, d3.pointer(event, plot)[0]));
    const yearAt = (event) => Math.round(x.invert(across(event)));
    let dragFrom = null;   // where a press started (px), while the button is down
    let dragging = false;
    target.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      dragFrom = across(event);
      dragging = false;
      target.setPointerCapture(event.pointerId);
    });
    target.addEventListener("pointermove", (event) => {
      if (!event.isPrimary) return;
      if (event.pointerType !== "touch" || dragFrom !== null) onPoint(yearAt(event));
      if (dragFrom === null) return;
      const left = across(event);
      if (Math.abs(left - dragFrom) > DRAG) dragging = true;
      if (!dragging) return;
      dragBox.setAttribute("x", Math.min(left, dragFrom));
      dragBox.setAttribute("width", Math.abs(left - dragFrom));
    });
    target.addEventListener("pointerup", (event) => {
      if (dragFrom === null || !event.isPrimary) return;
      const start = Math.round(x.invert(dragFrom));
      dragFrom = null;
      dragBox.setAttribute("width", 0);
      if (event.pointerType === "touch") onPoint(null);
      if (dragging) onZoom(Math.min(start, yearAt(event)), Math.max(start, yearAt(event)));
      else onClick(yearAt(event));
    });
    target.addEventListener("pointercancel", () => {   // e.g. the page scrolled instead
      dragFrom = null;
      dragBox.setAttribute("width", 0);
      onPoint(null);
    });
    target.addEventListener("pointerleave", () => onPoint(null));
    target.addEventListener("dblclick", () => onReset());
  });

  return {
    update(newPicked, newPeriod, newShowRanges) {
      picked = newPicked;
      period = newPeriod;
      showRanges = newShowRanges;
      chart.redraw();
    },
    mark(year, pinned) {
      marked = { year, pinned };
      showMark();
    },
  };
}

/**
 * The years between labels on the x axis. Of the steps in YEAR_STEPS that
 * keep labels at least 48 px apart: the widest that still gives at least
 * three labels (every 50 years, or finer when zoomed in), else (on a
 * narrow chart) the finest of them; if none, every 50 years.
 */
function yearStep({ start, end }, width) {
  const labels = (step) => Math.floor(end / step) - Math.ceil(start / step) + 1;
  const apart = (step) => (width * step) / (end - start);   // px between labels
  const spaced = YEAR_STEPS.filter((step) => apart(step) >= 48);
  return spaced.find((step) => labels(step) >= 3) ?? spaced[spaced.length - 1] ?? YEAR_STEPS[0];
}

/**
 * Labels ([{top, ...}], top in px) moved apart so each is at least
 * LABEL_GAP below the one above, and all stay between 0 and height:
 * pushed down from the top, then back up from the bottom if they ran off.
 */
function spreadOut(labels, height) {
  const sorted = labels.slice().sort((a, b) => a.top - b.top);
  sorted.forEach((label, i) => {
    const above = i > 0 ? sorted[i - 1].top + LABEL_GAP : LABEL_GAP / 2;
    label.top = Math.max(label.top, above);
  });
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const below = i < sorted.length - 1 ? sorted[i + 1].top - LABEL_GAP : height - LABEL_GAP / 2;
    sorted[i].top = Math.min(sorted[i].top, below);
  }
  return sorted;
}

/** A diagonal-stripe fill with this id, defined in svg; returns its url(). */
function hatch(svg, id) {
  const defs = svgElement(svg, "defs");
  const pattern = svgElement(defs, "pattern", {
    id, patternUnits: "userSpaceOnUse", width: 8, height: 8, patternTransform: "rotate(45)",
  });
  svgElement(pattern, "rect", { class: "explorer-hatch", width: 1.5, height: 8 });
  return `url(#${id})`;
}
