/*
 * chart-kit.js — the shared pieces every chart is built from.
 *
 * A chart file (static/js/charts/*.js) builds its SVG from these helpers:
 *
 *   import { d3, createChart, yAxis, xAxis, band, line, crosshair } from "../lib/chart-kit.js";
 *
 *   const chart = createChart(container, { height: 460, label: "Level of warming" });
 *   chart.draw(({ plot, width, height, isVisible }) => {
 *     const x = d3.scaleLinear([1850, 2025], [0, width]);
 *     const y = d3.scaleLinear([-0.5, 2], [height, 0]);
 *     yAxis(plot, y, width, { step: 0.5 });
 *     xAxis(plot, x, height, { every: 25 });
 *     band(plot, x, y, years, low, high, { series: "ant", color: "var(--c-human)" });
 *     line(plot, x, y, years, mid, { series: "ant", color: "var(--c-human)" });
 *     crosshair(plot, { x, y, width, height, years, lines, isVisible, onMove });
 *   });
 *
 * - draw() runs again whenever the chart's width changes, so a chart is
 *   always drawn at its real size (sharp text, round dots).
 * - Each helper adds one element to the SVG and returns it. Elements tagged
 *   with a series name (e.g. "ant") can be shown and hidden together, by
 *   the legend's checkboxes (bindLegend) or by chart.show().
 * - d3 (static/vendor/, loaded by the page before this file) does the maths
 *   for scales and paths. Fonts and neutral colours come from the .chart
 *   rules in components.css; series colours are passed in as CSS colours,
 *   e.g. "var(--c-human)", so they follow light and dark mode.
 */

import { signed } from "./format.js";

export const d3 = window.d3;

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Each series' colour (tokens.css), the same on every chart. The legends
 * (site/_legend.html) are given the same tokens by the page templates.
 */
export const SERIES_COLOR = {
  obs: "var(--c-observed)",
  ant: "var(--c-human)",
  nat: "var(--c-natural)",
  tot: "var(--c-total)",
  res: "var(--c-variability)",
};

// Space around the plot for the axis labels, in pixels
const MARGIN = { top: 12, right: 56, bottom: 32, left: 52 };

// The sides of the Methods charts in cards (the step-through and the "try
// it yourself" charts), the same for each so their plots line up
export const CARD_SIDES = { left: 52, right: 28 };

// Each chart's redraw and margin, by its container (for drawnAt, below)
const charts = new WeakMap();

/** Add an SVG element with the given attributes to parent, and return it. */
export function svgElement(parent, tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined) element.setAttribute(name, value);
  }
  parent.appendChild(element);
  return element;
}

/**
 * Create an empty chart in container (an HTML element; its width sets the
 * chart's width). On narrow screens the chart keeps minWidth and the
 * container scrolls sideways (give it the class "chart-scroll"), opening
 * at the chart's recent end: scrolled just far enough to show the last
 * year on the x axis in full. While it scrolls, the y axis's labels stay
 * at the left edge of the view, on top of the chart: they are moved into
 * a layer pinned there by CSS (.chart-pinned, position: sticky), so they
 * keep up with the scrolling exactly, with no script running as it scrolls.
 */
export function createChart(container, { height = 460, minWidth = 600, margin = MARGIN, label = "" } = {}) {
  const pinned = document.createElement("div");   // the layer for the y axis's labels (above)
  pinned.className = "chart-pinned";
  pinned.setAttribute("aria-hidden", "true");      // the chart's own label describes it
  container.append(pinned);
  const svg = svgElement(container, "svg", { class: "chart", role: "img", "aria-label": label });
  const hidden = new Set();   // names of the series currently switched off
  let drawPlot = null;
  let drawnWidth = 0;
  let scrolled = false;   // whether it has been scrolled to its recent end yet
  // The container's width in whole pixels, rounded down: some phones have
  // fractional widths, and rounding up would leave a sliver to scroll
  const containerWidth = () => Math.floor(container.getBoundingClientRect().width);

  // Mark every element of a hidden series with the class "off" (CSS fades it out)
  function applyVisibility() {
    for (const element of svg.querySelectorAll("[data-series]")) {
      element.classList.toggle("off", hidden.has(element.dataset.series));
    }
  }

  // Clear the SVG and draw it again at the container's current width (or
  // at atWidth, for drawnAt)
  function redraw(atWidth) {
    if (!drawPlot) return;
    drawnWidth = atWidth ?? containerWidth();
    const width = Math.max(drawnWidth, minWidth);
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    svg.replaceChildren();
    const plot = svgElement(svg, "g", { transform: `translate(${margin.left},${margin.top})` });
    drawPlot({
      svg,
      plot,
      width: width - margin.left - margin.right,
      height: height - margin.top - margin.bottom,
      isVisible: (series) => !hidden.has(series),
    });
    applyVisibility();
    // Tell the figure where the plot ends, so the tools above it (Data, PNG)
    // line up with its right edge, not the margin beyond it (components.css,
    // .chart-tools). Too wide to fit, the plot runs on out of view: no margin.
    container.parentElement.style.setProperty("--plot-margin-right", `${width > drawnWidth ? 0 : margin.right}px`);
    // Too wide to fit: move the y axis's labels into the pinned layer, in
    // the same place relative to the plot
    pinned.replaceChildren();
    if (width > drawnWidth) {
      const labels = svgElement(svgElement(pinned, "svg", { class: "chart", width: margin.left, height }), "g", {
        transform: `translate(${margin.left},${margin.top})`,
      });
      for (const axis of plot.querySelectorAll(".axis-y")) labels.append(...axis.querySelectorAll(":scope > text"));
    }
    // The first time it is too wide to fit, open at its recent end (above):
    // the right edge of the x axis's last label, or else of the plot
    if (!scrolled && drawnWidth > 0 && width > drawnWidth) {   // (0: not shown yet)
      const last = [...svg.querySelectorAll(".axis-x text")].pop();
      const end = last
        ? last.getBoundingClientRect().right - svg.getBoundingClientRect().left
        : width - margin.right;
      container.scrollLeft = Math.ceil(end) - drawnWidth;
      scrolled = true;
    }
  }

  charts.set(container, { redraw, margin });

  new ResizeObserver(() => {
    if (containerWidth() !== drawnWidth) redraw();
  }).observe(container);

  return {
    svg,
    /** Set the function that draws the chart, and draw it. */
    draw(fn) {
      drawPlot = fn;
      redraw();
    },
    redraw: () => redraw(),   // (always at the container's width; drawnAt picks others)
    /** Show or hide every element of one series. */
    show(series, visible) {
      if (visible) hidden.delete(series);
      else hidden.add(series);
      applyVisibility();
    },
  };
}

/**
 * Run read({ margin }) with the chart in container drawn at width pixels,
 * whatever the width of its box, then draw it at its own width again. It
 * all happens before the screen next updates, so nothing shows. Used to
 * save a chart as an image at the same size on every screen (png.js).
 */
export function drawnAt(container, width, read) {
  const { redraw, margin } = charts.get(container);
  redraw(width);
  try {
    return read({ margin });
  } finally {
    redraw();
  }
}

/**
 * Horizontal gridlines with value labels on the left; the zero line is
 * stronger. Lines every `step` (e.g. 0.5), or at d3's "nice" ticks if no step
 * is given. Labels are signed ("+0.5", "−0.5") unless `format` is given.
 */
export function yAxis(plot, y, width, { step, format } = {}) {
  const [low, high] = y.domain().slice().sort((a, b) => a - b);
  const values = step
    ? d3.range(Math.ceil(low / step - 1e-9), Math.floor(high / step + 1e-9) + 1).map((i) => i * step)
    : y.ticks(6);
  // Enough decimals to tell the labels apart (at least one for d3's ticks,
  // e.g. "+0.05" when they are 0.05 apart)
  const decimals = step
    ? Math.max(0, -Math.floor(Math.log10(step) + 1e-9))
    : Math.max(1, -Math.floor(Math.log10(d3.tickStep(low, high, 6)) + 1e-9));
  const label = format || ((value) => (value === 0 ? "0" : signed(value, decimals)));

  const axis = svgElement(plot, "g", { class: "axis axis-y" });
  for (const value of values) {
    const top = y(value);
    svgElement(axis, "line", { class: value === 0 ? "zero" : "grid", x1: 0, x2: width, y1: top, y2: top });
    const text = svgElement(axis, "text", { x: -12, y: top, dy: "0.32em", "text-anchor": "end" });
    text.textContent = label(value);
  }
  return axis;
}

/**
 * Year labels along the bottom, each with a small tick mark. Labels every
 * `every` years (e.g. 25, at multiples of 25), or at about `count` of d3's
 * "nice" ticks.
 */
export function xAxis(plot, x, height, { every, count = 6 } = {}) {
  const [first, last] = x.domain();
  const years = every
    ? d3.range(Math.ceil(first / every) * every, last + 1, every)
    : x.ticks(count).filter(Number.isInteger);

  const axis = svgElement(plot, "g", { class: "axis axis-x" });
  for (const year of years) {
    const left = x(year);
    svgElement(axis, "line", { class: "tick", x1: left, x2: left, y1: height, y2: height + 6 });
    const text = svgElement(axis, "text", { x: left, y: height + 20, "text-anchor": "middle" });
    text.textContent = String(year);
  }
  return axis;
}

// A missing value (null or NaN) leaves a gap in a line or band
const present = (value) => value !== null && !Number.isNaN(value);

/** A line through values (one per year). */
export function line(plot, x, y, years, values, { series, color, width = 2, opacity = 1 } = {}) {
  const path = d3.line()
    .defined(present)
    .x((_, i) => x(years[i]))
    .y((value) => y(value));
  return svgElement(plot, "path", {
    class: "series-line",
    d: path(values),
    "data-series": series,
    style: `stroke: ${color}; stroke-width: ${width}px; stroke-opacity: ${opacity}`,
  });
}

/** A shaded range between low and high (e.g. the 5–95% range). */
export function band(plot, x, y, years, low, high, { series, color, opacity = 0.16 } = {}) {
  const path = d3.area()
    .defined((_, i) => present(low[i]) && present(high[i]))
    .x((_, i) => x(years[i]))
    .y0((_, i) => y(low[i]))
    .y1((_, i) => y(high[i]));
  return svgElement(plot, "path", {
    class: "series-band",
    d: path(years),
    "data-series": series,
    style: `fill: ${color}; fill-opacity: ${opacity}`,
  });
}

/**
 * The large dot marking the latest value at the end of a line. It shrinks
 * away while the hover readout is showing ("hide-on-hover", components.css).
 */
export function endDot(plot, x, y, year, value, { series, color } = {}) {
  return svgElement(plot, "circle", {
    class: "hide-on-hover",
    cx: x(year),
    cy: y(value),
    r: 6,
    "data-series": series,
    style: `fill: ${color}; stroke: var(--bg); stroke-width: 3px`,
  });
}

/** A round dot at each value (e.g. observed annual temperatures). */
export function dots(plot, x, y, years, values, { series, color, size = 4.5 } = {}) {
  // One path of zero-length segments with round ends: one element, not one per dot
  const d = years
    .map((year, i) => (present(values[i]) ? `M${x(year)},${y(values[i])}h0` : ""))
    .join("");
  return svgElement(plot, "path", {
    class: "series-dots",
    d,
    "data-series": series,
    style: `stroke: ${color}; stroke-width: ${size}px`,
  });
}

/**
 * A vertical line from low to high at each year: uncertainty whiskers, or
 * bars from zero (pass an array of zeros as low).
 */
export function whiskers(plot, x, y, years, low, high, { series, color, width = 1, opacity = 0.35 } = {}) {
  const d = years
    .map((year, i) => (present(low[i]) && present(high[i]) ? `M${x(year)},${y(low[i])}V${y(high[i])}` : ""))
    .join("");
  return svgElement(plot, "path", {
    class: "series-whiskers",
    d,
    "data-series": series,
    style: `stroke: ${color}; stroke-width: ${width}px; stroke-opacity: ${opacity}`,
  });
}

const COLUMN_WIDTH = 5;   // px: the hover bars on stacked areas (see crosshair)

/**
 * Hover readout: a vertical line follows the pointer, snapping to the
 * nearest year, with a dot on each visible line in `lines`
 * ([{ series, color, values }]). Pass draw()'s isVisible, so hidden series
 * get no dot. onMove(i) is called with the index of the hovered year, and
 * with null when the pointer leaves, so the page can update the legend.
 * Draw this last, so it sits on top and catches the pointer.
 *
 * A line's values can also be a function of the year's index, for a line
 * that changes (e.g. with a toggle).
 *
 * For stacked areas, pass `columns` ([{ fill, range }]): at the hovered
 * year each area gets a short vertical bar in its own fill, spanning the
 * area's thickness there; range(i) gives the area's [from, to] values.
 *
 * Only classes change here; components.css does the animation. Each line
 * has two dots that take turns: on moving to a new year, the dot at the old
 * year shrinks away while the other pops up at the new one. While the
 * pointer is over the plot the SVG has the class "hovering", which hides
 * any element marked "hide-on-hover".
 */
export function crosshair(plot, { x, y, width, height, years, lines, columns = [], isVisible, onMove }) {
  const layer = svgElement(plot, "g", { class: "crosshair" });
  const rule = svgElement(layer, "line", { y1: 0, y2: height });
  const bars = columns.map(({ fill }) => svgElement(layer, "rect", { class: "crosshair-bar", width: COLUMN_WIDTH, style: `fill: ${fill}` }));
  const dotPairs = lines.map(({ color }) =>
    [0, 1].map(() => svgElement(layer, "circle", { r: 4.5, style: `fill: ${color}` })));
  const target = svgElement(plot, "rect", { class: "hover-target", width, height });
  const svg = plot.ownerSVGElement;
  let turn = 0;          // which dot of each pair marks the current year
  let current = null;    // index of the year shown, or null

  target.addEventListener("pointermove", (event) => {
    const [left] = d3.pointer(event, plot);
    const i = d3.leastIndex(years, (year) => Math.abs(x(year) - left));
    if (i === current) return;   // same year: nothing changes
    current = i;
    turn = 1 - turn;
    const at = x(years[i]);
    rule.setAttribute("x1", at);
    rule.setAttribute("x2", at);
    columns.forEach(({ range }, n) => {
      const [a, b] = range(i).map(y);
      bars[n].setAttribute("x", at - COLUMN_WIDTH / 2);
      bars[n].setAttribute("y", Math.min(a, b));
      bars[n].setAttribute("height", Math.abs(a - b));
    });
    lines.forEach(({ series, values }, n) => {
      const dot = dotPairs[n][turn];
      dotPairs[n][1 - turn].classList.remove("shown");   // shrinks away at the old year
      const value = typeof values === "function" ? values(i) : values[i];
      const show = isVisible(series) && present(value);
      if (show) {
        dot.setAttribute("cx", at);
        dot.setAttribute("cy", y(value));
      }
      dot.classList.toggle("shown", show);  // pops up at the new year
    });
    svg.classList.add("hovering");
    onMove(i);
  });
  target.addEventListener("pointerleave", () => {
    current = null;
    svg.classList.remove("hovering");
    for (const dot of dotPairs.flat()) dot.classList.remove("shown");
    onMove(null);
  });
  return layer;
}

/**
 * Connect a legend (HTML) to a chart. In the legend's markup:
 *   <input type="checkbox" data-series="ant" checked>   shows/hides series "ant"
 *   <span data-value="ant"></span>                      filled by setLegendValues
 * onChange (optional) runs after a box is ticked or unticked, e.g. to
 * redraw a chart whose axis fits the visible series.
 */
export function bindLegend(legend, chart, onChange) {
  for (const box of legend.querySelectorAll("input[data-series]")) {
    chart.show(box.dataset.series, box.checked);
    box.addEventListener("change", () => {
      chart.show(box.dataset.series, box.checked);
      if (onChange) onChange();
    });
  }
}

/**
 * Make a legend's "more" buttons open and close their explanations:
 *   <button aria-expanded="false" aria-controls="about-ant">   opens #about-ant
 */
export function bindExplainers(legend) {
  for (const button of legend.querySelectorAll("button[aria-controls]")) {
    button.addEventListener("click", () => {
      const open = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded", String(open));
      document.getElementById(button.getAttribute("aria-controls")).hidden = !open;
    });
  }
}

/**
 * Make a view switcher's radio buttons show one panel at a time:
 *   <input type="radio" name="causes-view" aria-controls="causes-aggregates">
 * shows #causes-aggregates and hides the panels of the other radios in container.
 */
export function bindViews(container) {
  // (a disabled radio is a view not built yet, with no panel)
  const radios = [...container.querySelectorAll('input[type="radio"][aria-controls]:not(:disabled)')];
  for (const radio of radios) {
    radio.addEventListener("change", () => {
      for (const other of radios) {
        document.getElementById(other.getAttribute("aria-controls")).hidden = !other.checked;
      }
    });
  }
}

/**
 * Fill one series' numbers in a legend:
 *   setLegendValues(legend, "ant", { value: "+1.33", low: "+1.18", high: "+1.48" })
 * fills <span data-value="ant">, <span data-low="ant"> and <span data-high="ant">.
 */
export function setLegendValues(legend, series, fields) {
  for (const [field, text] of Object.entries(fields)) {
    for (const element of legend.querySelectorAll(`[data-${field}="${series}"]`)) {
      if (element.textContent !== text) element.textContent = text;
    }
  }
}
