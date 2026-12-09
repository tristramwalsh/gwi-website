/*
 * diy-attribution.js — "Try it yourself" under the Methods §02
 * step-through: step 5 (constrain with observations), by hand.
 *
 * From site_data.json (medians, one value per year):
 *   series.priors      model-only warming of each group of drivers, °C
 *   series.obs_annual  observed warming, °C (dots)
 *   scaling_fit        the factors that fit best (build/derive.py scaling_fit)
 *
 * The page (site/methods.html) sets the groups: one slider each, marked
 * data-scale="<group>", with its line colour (data-color) and its starting
 * factor (value: natural factors alone).
 *
 *   - Each slider scales its group's model-only warming (thin lines); the
 *     total is total forced warming (plum, as elsewhere).
 *   - The mismatch with the observations is the RMS of the yearly
 *     differences, drawn as faint blue-grey lines from each dot to the
 *     total (internal variability, as in the step-through, once the fit is
 *     good; brighter while the score is hovered, components.css).
 *   - "Show it" sets the best fit; "Back to natural only" resets the
 *     sliders to their starting factors.
 *   - The vertical axis stays put, so extreme values run off the chart.
 */

import { d3, createChart, yAxis, xAxis, dots, svgElement } from "../lib/chart-kit.js";
import { fillTrack, rmsDifference } from "../lib/diy.js";

/** Draw the chart into figure (the .diy-figure element) and connect its sliders. */
export function drawDiyAttribution(figure, data) {
  const sliders = [...figure.querySelectorAll("[data-scale]")];
  const groups = sliders.map((slider) => slider.dataset.scale);
  const factorLabels = figure.querySelectorAll("[data-scale-value]");
  const mismatch = figure.querySelector("[data-mismatch]");

  // The years with both model warming and observations, matched by year
  // (as build/derive.py scaling_fit does)
  const { priors, obs_annual: obs } = data.series;
  const years = priors.index.filter((year) => obs.index.includes(year));
  const inYears = (series, values) => years.map((year) => values[series.index.indexOf(year)]);
  const responses = Object.fromEntries(groups.map((group) => [group, inYears(priors, priors.values[group]["50"])]));
  const observed = inYears(obs, obs.values.Obs["50"]);

  const presets = {
    best: data.scaling_fit.scale,
    start: Object.fromEntries(sliders.map((slider) => [slider.dataset.scale, Number(slider.defaultValue)])),
  };

  // The vertical range: the observations, with a little room, in half °C
  const range = [Math.floor((d3.min(observed) - 0.2) / 0.5) * 0.5, Math.ceil((d3.max(observed) + 0.2) / 0.5) * 0.5];

  const chart = createChart(figure.querySelector(".diy-chart"), {
    height: 320,
    minWidth: 280,
    margin: { top: 12, right: 16, bottom: 32, left: 44 },
    label: figure.dataset.label,
  });

  let x = null;      // the scales, at the drawn size
  let y = null;
  let lines = {};    // the path element of the gaps, of each group, and of the total

  chart.draw(({ svg, plot, width, height }) => {
    x = d3.scaleLinear([years[0], years[years.length - 1]], [0, width]);
    y = d3.scaleLinear(range, [height, 0]);
    yAxis(plot, y, width, { step: 0.5 });
    xAxis(plot, x, height, { every: width < 400 ? 50 : 25 });

    // The gaps at the back, then the observations, then the lines on top;
    // the gaps and lines are clipped to the plot area
    svgElement(svgElement(svgElement(svg, "defs"), "clipPath", { id: "diy-clip" }), "rect", { width, height });
    const clip = { "clip-path": "url(#diy-clip)" };
    const path = (parent, style, attributes = {}) => svgElement(parent, "path", { ...attributes, style: `fill: none; ${style}` });
    const gaps = path(plot, "stroke: var(--c-variability); stroke-width: 1px", { ...clip, class: "diy-gaps" });
    dots(plot, x, y, years, observed, { color: "var(--c-observed)", size: 3.5 });
    const clipped = svgElement(plot, "g", clip);
    lines = { gaps };
    for (const slider of sliders) {
      lines[slider.dataset.scale] = path(clipped, `stroke: ${slider.dataset.color}; stroke-width: 1.5px`);
    }
    lines.total = path(clipped, "stroke: var(--c-total); stroke-width: 3px");
    update();
  });

  // Redraw the lines for the sliders' factors, and show the factors and the
  // mismatch between the total and the observations
  function update() {
    const factors = Object.fromEntries(sliders.map((slider) => [slider.dataset.scale, Number(slider.value)]));
    const scaled = Object.fromEntries(groups.map((group) => [group, responses[group].map((value) => factors[group] * value)]));
    const total = years.map((_, i) => groups.reduce((sum, group) => sum + scaled[group][i], 0));

    const line = d3.line().x((_, i) => x(years[i])).y((value) => y(value));
    for (const group of groups) lines[group].setAttribute("d", line(scaled[group]));
    lines.total.setAttribute("d", line(total));
    lines.gaps.setAttribute("d", years.map((year, i) => `M${x(year)},${y(observed[i])}V${y(total[i])}`).join(""));

    sliders.forEach(fillTrack);
    for (const label of factorLabels) label.textContent = `×${factors[label.dataset.scaleValue].toFixed(2)}`;
    mismatch.textContent = rmsDifference(total, observed).toFixed(2);
  }

  for (const slider of sliders) slider.addEventListener("input", update);
  for (const button of figure.querySelectorAll("[data-preset]")) {
    button.addEventListener("click", () => {
      for (const slider of sliders) slider.value = presets[button.dataset.preset][slider.dataset.scale];
      update();
    });
  }
}
