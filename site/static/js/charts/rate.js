/*
 * rate.js — the Home page's §02 chart: the rate of warming.
 *
 * Each value is the rate of warming over the ten years ending in that year
 * (the AR6 definition), plotted at the decade's final year. The data files
 * give °C per year; the chart shows °C per decade (× 10). From site_data.json:
 *   - human-induced: line and 5–95% band, red                (series "ant")
 *   - natural: line and band, blue                           (series "nat")
 *   - total forced: line and band, plum                      (series "tot")
 *   - internal variability: bars from zero, blue-grey        (series "res")
 *   - observed: dots, with 5–95% whiskers                    (series "obs")
 *
 * The legend (site/index.html) shows and hides the series, and the y axis
 * rescales to fit the ones shown. While the pointer is over the chart, the
 * legend's decade, values and 5–95% ranges follow it, back to the latest
 * decade on leaving.
 */

import {
  d3, createChart, yAxis, xAxis, band, line, dots, whiskers,
  endDot, crosshair, bindLegend, setLegendValues, SERIES_COLOR as COLOR,
} from "../lib/chart-kit.js";
import { alignSeries } from "../lib/data.js";
import { signed } from "../lib/format.js";

const DECADE = 10;   // per year → per decade

/** Draw the chart into container (an empty element), connect it to legend, and return it. */
export function drawRateChart(container, legend, data) {
  const years = data.series.gwi_rates.index;   // the final year of each decade
  const gwi = data.series.gwi_rates.values;
  const obsRates = data.series.obs_rates;
  // Each percentile ("5", "50", "95") of each series, in °C per decade;
  // observations are aligned by year in case the two tables start in different years
  const perDecade = (byPercentile) =>
    Object.fromEntries(["5", "50", "95"].map((p) => [p, byPercentile[p].map((v) => v * DECADE)]));
  const series = {
    ant: perDecade(gwi.Ant),
    nat: perDecade(gwi.Nat),
    tot: perDecade(gwi.Tot),
    res: perDecade(gwi.Res),
    obs: alignSeries(years, obsRates.index, obsRates.values.Obs, DECADE),
  };
  const { ant, nat, tot, res, obs } = series;
  const latest = years.length - 1;   // index of the latest decade

  // Show decade number i in the legend (the latest decade when i is null)
  const fmt = (value) => (value === null ? "–" : signed(value, 2));
  function showDecade(i) {
    const k = i === null ? latest : i;
    legend.querySelector("[data-legend-period]").textContent = `${years[k] - DECADE + 1}–${years[k]}`;
    for (const [name, values] of Object.entries(series)) {
      setLegendValues(legend, name, {
        value: fmt(values["50"][k]),
        low: fmt(values["5"][k]),
        high: fmt(values["95"][k]),
      });
    }
  }

  // The values each series puts on the chart, for fitting the y axis to the
  // series shown: ranges for lines and dots, bars from zero
  const extent = {
    ant: [ant["5"], ant["95"]],
    nat: [nat["5"], nat["95"]],
    tot: [tot["5"], tot["95"]],
    res: [res["50"]],
    obs: [obs["5"], obs["95"]],
  };

  const chart = createChart(container, {
    height: 460,
    label: `Chart of the rate of human-induced, natural, total forced, and observed warming per decade, with 5–95% ranges, for decades ending ${years[0]} to ${years[latest]}`,
  });

  chart.draw(({ plot, width, height, isVisible }) => {
    // Vertical range: zero and every value of the series shown, out to the
    // next 0.1 °C per decade with a little room
    const shown = Object.keys(extent).filter(isVisible).flatMap((name) => extent[name].flat());
    const low = Math.floor((Math.min(0, d3.min(shown) ?? 0) - 0.02) * 10) / 10;
    const high = Math.ceil((Math.max(0, d3.max(shown) ?? 0) + 0.02) * 10) / 10;

    const x = d3.scaleLinear([years[0], years[latest]], [0, width]);
    const y = d3.scaleLinear([low, high], [height, 0]);
    const zeros = years.map(() => 0);

    yAxis(plot, y, width, { step: 0.1 });
    xAxis(plot, x, height, { every: 25 });

    // Back to front: variability bars, bands, observations, then lines
    whiskers(plot, x, y, years, zeros, res["50"], { series: "res", color: COLOR.res, width: 3, opacity: 0.55 });
    band(plot, x, y, years, tot["5"], tot["95"], { series: "tot", color: COLOR.tot, opacity: 0.1 });
    band(plot, x, y, years, nat["5"], nat["95"], { series: "nat", color: COLOR.nat, opacity: 0.14 });
    band(plot, x, y, years, ant["5"], ant["95"], { series: "ant", color: COLOR.ant });
    whiskers(plot, x, y, years, obs["5"], obs["95"], { series: "obs", color: COLOR.obs });
    dots(plot, x, y, years, obs["50"], { series: "obs", color: COLOR.obs });
    line(plot, x, y, years, nat["50"], { series: "nat", color: COLOR.nat });
    line(plot, x, y, years, tot["50"], { series: "tot", color: COLOR.tot, width: 1.75 });
    line(plot, x, y, years, ant["50"], { series: "ant", color: COLOR.ant, width: 3 });

    // Red dot at the end of the human-induced line
    endDot(plot, x, y, years[latest], ant["50"][latest], { series: "ant", color: COLOR.ant });

    // Hover readout, last so it sits on top
    const lines = Object.entries(series).map(([name, values]) => ({ series: name, color: COLOR[name], values: values["50"] }));
    crosshair(plot, { x, y, width, height, years, lines, isVisible, onMove: showDecade });
  });

  // Fit the y axis to the series shown: now (the legend's unticked boxes
  // hide some), and again whenever a box is ticked or unticked
  bindLegend(legend, chart, () => chart.redraw());
  chart.redraw();
  return chart;
}
