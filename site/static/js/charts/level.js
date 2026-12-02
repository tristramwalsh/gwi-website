/*
 * level.js — the Home page's §01 chart: the level of warming since 1850.
 *
 * Draws, from site_data.json:
 *   - observed annual temperatures: dots, with 5–95% whiskers   (series "obs")
 *   - human-induced warming: line and 5–95% band, red            (series "ant")
 *   - natural warming: line and band, blue                       (series "nat")
 *   - total forced warming: line and band, ink                   (series "tot")
 *   - internal variability: bars from zero, purple               (series "res")
 *   - a dashed line at the lower Paris goal (1.5 °C; the y axis labels it)
 *
 * All values are °C relative to the pre-industrial baseline.
 *
 * The legend (HTML, written by the build in site/index.html) shows and hides
 * the series; its unticked boxes set which start hidden. While the pointer
 * is over the chart, a crosshair snaps to the nearest year and the legend's
 * year, values and 5–95% ranges follow it, back to the latest year on leaving.
 */

import {
  d3, createChart, svgElement, yAxis, xAxis, band, line, dots, whiskers,
  crosshair, bindLegend, setLegendValues,
} from "../lib/chart-kit.js";
import { signed } from "../lib/format.js";

// Each series' colour (tokens.css), as used on the chart and its hover dots
const COLOR = {
  obs: "var(--c-observed)",
  ant: "var(--c-human)",
  nat: "var(--c-natural)",
  tot: "var(--c-total)",
  res: "var(--c-variability)",
};

/**
 * Draw the chart into container (an empty element), connect it to legend,
 * and return it. parisLower is the lower Paris goal in °C (site.toml),
 * drawn as a dashed line.
 */
export function drawLevelChart(container, legend, data, parisLower) {
  const years = data.series.gwi_annual.index;
  const gwi = data.series.gwi_annual.values;
  // The five series, each by percentile ("5", "50", "95", ...)
  const series = { obs: data.series.obs_annual.values.Obs, ant: gwi.Ant, nat: gwi.Nat, tot: gwi.Tot, res: gwi.Res };
  const { obs, ant, nat, tot, res } = series;
  const latest = years.length - 1;   // index of the latest year

  // Show year number i in the legend (the latest year when i is null)
  function showYear(i) {
    const k = i === null ? latest : i;
    legend.querySelector("[data-legend-year]").textContent = String(years[k]);
    for (const [name, values] of Object.entries(series)) {
      setLegendValues(legend, name, {
        value: signed(values["50"][k], 2),
        low: signed(values["5"][k], 2),
        high: signed(values["95"][k], 2),
      });
    }
  }

  // Vertical range: from the lowest observed whisker (down to a multiple of
  // 0.5 °C) to a little above the highest one (up to the next 0.1 °C)
  const low = Math.floor(d3.min(obs["5"]) / 0.5) * 0.5;
  const high = Math.ceil((d3.max(obs["95"]) + 0.05) * 10) / 10;

  const chart = createChart(container, {
    height: 460,
    label: `Chart of observed temperature with uncertainty, and human-induced, natural and total forced warming with 5–95% ranges, ${years[0]} to ${years[latest]}`,
  });

  chart.draw(({ plot, width, height, isVisible }) => {
    const x = d3.scaleLinear([years[0], years[latest]], [0, width]);
    const y = d3.scaleLinear([low, high], [height, 0]);
    const zeros = years.map(() => 0);

    yAxis(plot, y, width, { step: 0.5 });
    xAxis(plot, x, height, { every: 25 });

    // Back to front: variability bars, bands, observations, then lines
    whiskers(plot, x, y, years, zeros, res["50"], { series: "res", color: COLOR.res, width: 3, opacity: 0.55 });
    band(plot, x, y, years, tot["5"], tot["95"], { series: "tot", color: COLOR.tot, opacity: 0.07 });
    band(plot, x, y, years, nat["5"], nat["95"], { series: "nat", color: COLOR.nat, opacity: 0.14 });
    band(plot, x, y, years, ant["5"], ant["95"], { series: "ant", color: COLOR.ant });
    whiskers(plot, x, y, years, obs["5"], obs["95"], { series: "obs", color: COLOR.obs });
    dots(plot, x, y, years, obs["50"], { series: "obs", color: COLOR.obs });
    line(plot, x, y, years, nat["50"], { series: "nat", color: COLOR.nat });
    line(plot, x, y, years, tot["50"], { series: "tot", color: COLOR.tot, width: 1.75 });
    line(plot, x, y, years, ant["50"], { series: "ant", color: COLOR.ant, width: 3 });

    // Red dot at the end of the human-induced line (hidden while hovering)
    svgElement(plot, "circle", {
      class: "hide-on-hover",
      cx: x(years[latest]),
      cy: y(ant["50"][latest]),
      r: 6,
      "data-series": "ant",
      style: `fill: ${COLOR.ant}; stroke: var(--bg); stroke-width: 3px`,
    });

    // The lower Paris goal (labelled by the y axis)
    const goal = y(parisLower);
    svgElement(plot, "line", { class: "goal-line", x1: 0, x2: width, y1: goal, y2: goal });

    // Hover readout, last so it sits on top: a dot on each visible series
    // (for internal variability, at the end of its bar)
    const lines = Object.entries(series).map(([name, values]) => ({ series: name, color: COLOR[name], values: values["50"] }));
    crosshair(plot, { x, y, width, height, years, lines, isVisible, onMove: showYear });
  });

  bindLegend(legend, chart);
  return chart;
}
