/*
 * level.js — the Home page's §01 chart: the level of warming since 1850.
 *
 * Draws, from site_data.json:
 *   - observed annual temperatures: dots, with 5–95% whiskers   (series "obs")
 *   - human-induced warming: line and 5–95% band, red            (series "ant")
 *   - natural warming: line and band, blue                       (series "nat")
 *   - total forced warming: line and band, ink; hidden at first  (series "tot")
 *   - internal variability: bars from zero, purple; hidden at first (series "res")
 *   - a dashed line at the lower Paris goal (1.5 °C; the y axis labels it)
 *
 * All values are °C relative to the pre-industrial baseline. Series named
 * here can be shown and hidden with chart.show(), e.g. by the legend.
 */

import { d3, createChart, svgElement, yAxis, xAxis, band, line, dots, whiskers } from "../lib/chart-kit.js";

// Series switched off when the page opens (the legend can switch them on)
const HIDDEN_AT_FIRST = ["tot", "res"];

/**
 * Draw the chart into container (an empty element) and return it.
 * parisLower is the lower Paris goal in °C (site.toml), drawn as a dashed line.
 */
export function drawLevelChart(container, data, parisLower) {
  const years = data.series.gwi_annual.index;
  const gwi = data.series.gwi_annual.values;   // by component, then percentile
  const obs = data.series.obs_annual.values.Obs;
  const first = years[0];
  const last = years[years.length - 1];

  // Vertical range: from the lowest observed whisker (down to a multiple of
  // 0.5 °C) to a little above the highest one (up to the next 0.1 °C)
  const low = Math.floor(d3.min(obs["5"]) / 0.5) * 0.5;
  const high = Math.ceil((d3.max(obs["95"]) + 0.05) * 10) / 10;

  const chart = createChart(container, {
    height: 460,
    label: `Chart of observed temperature with uncertainty, and human-induced, natural and total forced warming with 5–95% ranges, ${first} to ${last}`,
  });

  chart.draw(({ plot, width, height }) => {
    const x = d3.scaleLinear([first, last], [0, width]);
    const y = d3.scaleLinear([low, high], [height, 0]);
    const zeros = years.map(() => 0);

    yAxis(plot, y, width, { step: 0.5 });
    xAxis(plot, x, height, { every: 25 });

    // Back to front: variability bars, bands, observations, then lines
    whiskers(plot, x, y, years, zeros, gwi.Res["50"], { series: "res", color: "var(--c-variability)", width: 3, opacity: 0.55 });
    band(plot, x, y, years, gwi.Tot["5"], gwi.Tot["95"], { series: "tot", color: "var(--c-total)", opacity: 0.07 });
    band(plot, x, y, years, gwi.Nat["5"], gwi.Nat["95"], { series: "nat", color: "var(--c-natural)", opacity: 0.14 });
    band(plot, x, y, years, gwi.Ant["5"], gwi.Ant["95"], { series: "ant", color: "var(--c-human)" });
    whiskers(plot, x, y, years, obs["5"], obs["95"], { series: "obs", color: "var(--c-observed)" });
    dots(plot, x, y, years, obs["50"], { series: "obs", color: "var(--c-observed)" });
    line(plot, x, y, years, gwi.Nat["50"], { series: "nat", color: "var(--c-natural)" });
    line(plot, x, y, years, gwi.Tot["50"], { series: "tot", color: "var(--c-total)", width: 1.75 });
    line(plot, x, y, years, gwi.Ant["50"], { series: "ant", color: "var(--c-human)", width: 3 });

    // Red dot at the end of the human-induced line
    svgElement(plot, "circle", {
      cx: x(last),
      cy: y(gwi.Ant["50"][years.length - 1]),
      r: 6,
      "data-series": "ant",
      style: "fill: var(--c-human); stroke: var(--bg); stroke-width: 3px",
    });

    // The lower Paris goal (labelled by the y axis)
    const goal = y(parisLower);
    svgElement(plot, "line", { class: "goal-line", x1: 0, x2: width, y1: goal, y2: goal });
  });

  for (const series of HIDDEN_AT_FIRST) chart.show(series, false);
  return chart;
}
