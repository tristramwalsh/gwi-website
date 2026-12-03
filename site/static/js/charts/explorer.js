/*
 * explorer.js (charts) — the Explorer's level and rate charts.
 *
 * Both charts are drawn by explorerChart(), for whichever components are
 * picked and over the period chosen (static/js/pages/explorer.js):
 *   - each component: a line in its colour (dashed past the twelfth
 *     colour), with its 5–95% range shaded when ranges are shown;
 *   - observed warming: dots, with 5–95% whiskers when ranges are shown;
 *   - internal variability: bars from zero, as on the Home page.
 * Dots and bars mark the two that are not forced responses.
 * The y axis fits whatever is shown in the period, always including zero.
 *
 * Each chart also shades one stretch of years, labelled if the label fits:
 * the level chart its pre-industrial baseline, the rate chart (hatched) the
 * years before the first decade in the rates file.
 */

import { d3, createChart, svgElement, yAxis, xAxis, band, line, dots, whiskers } from "../lib/chart-kit.js";

// How each component is drawn, if not as a line
const KIND = { Obs: "dots", Res: "bars" };

/**
 * Create a chart in container and return its update function.
 *   years           the chart's full x range (every year the period can show)
 *   seriesYears     the years of the values (e.g. a rate's final years)
 *   valuesOf(key)   a component's values by percentile ({"5", "50", "95"})
 *   region          {from, to, label, hatched}: the shaded stretch of years;
 *                   label is a list of lines
 *   label           the chart's description, for screen readers
 * update(picked, {start, end}, showRanges) draws the components picked
 * ([{key, color, dashed}]) over the years start to end.
 */
export function explorerChart(container, { years, seriesYears, valuesOf, region, label }) {
  // Narrow enough for a phone (minWidth), so it never scrolls sideways
  const chart = createChart(container, { height: 400, minWidth: 280, label });
  let picked = [];
  let period = { start: years[0], end: years[years.length - 1] };
  let showRanges = true;

  chart.draw(({ svg, plot, width, height }) => {
    // The values in the period
    const inPeriod = seriesYears.map((year) => year >= period.start && year <= period.end);
    const shownYears = seriesYears.filter((_, i) => inPeriod[i]);
    const cut = (values) => values.filter((_, i) => inPeriod[i]);
    const series = picked.map((component) => {
      const values = valuesOf(component.key);
      const kind = KIND[component.key] || "line";
      return { ...component, kind, low: cut(values["5"]), mid: cut(values["50"]), high: cut(values["95"]) };
    });
    const ofKind = (kind) => series.filter((s) => s.kind === kind);

    // Vertical range: zero and every value shown (bars have no range), a
    // little beyond
    const shown = series.flatMap((s) => (showRanges && s.kind !== "bars" ? [s.low, s.high] : [s.mid])).flat();
    const [low, high] = d3.extent([0, ...shown]);
    const room = (high - low || 1) * 0.06;
    const x = d3.scaleLinear([period.start, period.end], [0, width]);
    const y = d3.scaleLinear([low - room, high + room], [height, 0]).nice();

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

    yAxis(plot, y, width);
    xAxis(plot, x, height, { count: Math.max(2, Math.round(width / 60)) });   // a label every ~60 px

    // Back to front: bars, ranges, observations, then lines. Bars are 60%
    // of the space per year, between 1 and 6 px wide.
    const barWidth = Math.min(6, Math.max(1, (0.6 * width) / (period.end - period.start)));
    for (const s of ofKind("bars")) {
      whiskers(plot, x, y, shownYears, shownYears.map(() => 0), s.mid, { color: s.color, width: barWidth, opacity: 0.55 });
    }
    if (showRanges) {
      for (const s of ofKind("line")) {
        band(plot, x, y, shownYears, s.low, s.high, { color: s.color, opacity: 0.14 });
      }
    }
    for (const s of ofKind("dots")) {
      if (showRanges) whiskers(plot, x, y, shownYears, s.low, s.high, { color: s.color });
      dots(plot, x, y, shownYears, s.mid, { color: s.color, size: 4 });
    }
    for (const s of ofKind("line")) {
      line(plot, x, y, shownYears, s.mid, { color: s.color, dash: s.dashed ? "6 4" : null });
    }
  });

  return function update(newPicked, newPeriod, newShowRanges) {
    picked = newPicked;
    period = newPeriod;
    showRanges = newShowRanges;
    chart.redraw();
  };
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
