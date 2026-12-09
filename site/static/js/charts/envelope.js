/*
 * envelope.js — the Methods page's §05 chart: the back-of-the-envelope
 * estimate of human-induced warming, built up from its parts, against the
 * Global Warming Index.
 *
 *   T ≈ κ_E ΣE + κ_F (F + ρ ΣF)
 *
 * From site_data.json (back_of_envelope, worked out in build/derive.py),
 * one value per year of the index:
 *   terms.E           cumulative CO₂ emissions, TtCO₂
 *   terms.F_warm      non-CO₂ forcing from warming agents, W m⁻²
 *   terms.F_cool      forcing from aerosols and land use (negative), W m⁻²
 *   terms.sum_F_warm  and sum_F_cool: the same, summed over time, W m⁻² yr
 *   baseline          each term's average over the baseline years (1850–1900)
 *   kappa_e, kappa_f  κ_E and κ_F fitted together to the index
 * and from the page (the figure's data- attributes, from site.toml):
 *   ρ, and the assessed central values of κ_E and κ_F.
 *
 * Like the index, every term is measured from its baseline average: the
 * published value minus that average. The baseline years are shaded.
 *
 * Stacked from zero: CO₂, then the other warming agents (fast part, then
 * their slow adjustment, hatched) above zero; aerosol and land-use cooling
 * (fast, then slow, hatched) below it. The dashed line is their sum, the
 * estimate; the red line is the index (median, like every other part).
 *
 * The panel above the chart has two presets, a slider for each κ, and the
 * mismatch with the index (the RMS difference, as for the fitted values in
 * build/derive.py). The presets set the κ: fitted to the index
 * ("calibrated", where the sliders start) and IPCC-consistent central values;
 * the sliders, the chart and the mismatch glide to them together. Dragging
 * a slider sets the reader's own κ: the chart follows straight away, and
 * neither preset is pressed. The caption for each (calibrated, assessed,
 * own) is in the page. The vertical axis stays that of the two presets, so
 * extreme values run off the chart.
 *
 * While the pointer is over the chart, each area gets a bar of its own fill
 * at the hovered year, the two lines get dots, and the legend's values
 * follow that year (the latest year otherwise).
 */

import {
  d3, createChart, CARD_SIDES, yAxis, xAxis, line, svgElement, endDot, crosshair, setLegendValues,
} from "../lib/chart-kit.js";
import { signed } from "../lib/format.js";
import { fillTrack, rmsDifference, connectPresets } from "../lib/diy.js";

const AREA_OPACITY = 0.5;   // the areas at half strength, behind the lines

// The stacked areas, back to front: each fills from one edge (see layers()
// below; null is zero) to another
const AREAS = [
  { fill: "var(--c-env-co2)", from: null, to: "co2" },
  { fill: "var(--c-env-warm)", from: "co2", to: "warmFast" },
  { fill: "url(#envelope-slow-warm)", from: "warmFast", to: "warmSlow" },
  { fill: "var(--c-env-cool)", from: null, to: "coolFast" },
  { fill: "url(#envelope-slow-cool)", from: "coolFast", to: "coolSlow" },
];

/** Draw the chart into figure (the .envelope element) and connect its buttons. */
export function drawEnvelope(figure, data) {
  const years = data.series.gwi_annual.index;
  const last = years.length - 1;
  const { baseline } = data.back_of_envelope;
  const [baseStart, baseEnd] = data.back_of_envelope.baseline_years;
  // Each term's change from its baseline average
  const terms = Object.fromEntries(Object.entries(data.back_of_envelope.terms)
    .map(([name, series]) => [name, series.values.map((value) => value - baseline[name])]));
  const gwi = data.series.gwi_annual.values.Ant;
  const rho = Number(figure.dataset.rho);
  const presets = {
    calibrated: { e: data.back_of_envelope.kappa_e, f: data.back_of_envelope.kappa_f },
    assessed: { e: Number(figure.dataset.kappaE), f: Number(figure.dataset.kappaF) },
  };

  // The edges of the stacked areas for one pair of κ, one point per year
  function layers({ e, f }) {
    return years.map((_, i) => {
      const co2 = e * terms.E[i];
      const warmFast = co2 + f * terms.F_warm[i];
      const warmSlow = warmFast + f * rho * terms.sum_F_warm[i];
      const coolFast = f * terms.F_cool[i];
      const coolSlow = coolFast + f * rho * terms.sum_F_cool[i];
      // net: the estimate, CO₂ plus every non-CO₂ part, fast and slow
      return { co2, warmFast, warmSlow, coolFast, coolSlow, net: warmSlow + coolSlow };
    });
  }

  // One vertical range for the two presets (so the axis stays put), in half °C
  const all = Object.values(presets).flatMap((k) => layers(k).flatMap((p) => [p.warmSlow, p.coolSlow]))
    .concat(gwi["50"]);
  const range = [Math.floor(d3.min(all) / 0.5) * 0.5, Math.ceil(d3.max(all) / 0.5) * 0.5];

  const sliders = [...figure.querySelectorAll("[data-kappa]")];
  const kappaLabels = figure.querySelectorAll("[data-kappa-value]");
  const mismatch = figure.querySelector("[data-mismatch]");
  const captions = [...figure.querySelectorAll("[data-caption]")];
  const legend = figure.querySelector(".envelope-legend");
  let kappa = presets.calibrated;   // the κ shown
  let shape = layers(kappa);        // and the chart's edges for them
  let hovered = null;               // index of the hovered year, or null
  let parts = [];

  // The legend's values for year number i (the latest year when i is null),
  // with the current κ
  function showYear(i) {
    hovered = i;
    const k = i === null ? last : i;
    const p = shape[k];
    const values = {
      co2: p.co2, warm: p.warmFast - p.co2, cool: p.coolFast,
      slow: (p.warmSlow - p.warmFast) + (p.coolSlow - p.coolFast), net: p.net, gwi: gwi["50"][k],
    };
    figure.querySelector("[data-legend-year]").textContent = String(years[k]);
    for (const [name, value] of Object.entries(values)) setLegendValues(legend, name, { value: signed(value, 2) });
  }

  const chart = createChart(figure.querySelector("#envelope-chart"), {
    height: 420,
    minWidth: 280,   // squeezes onto a phone without scrolling, like the step-through
    margin: { top: 12, bottom: 32, ...CARD_SIDES },
    label: figure.dataset.label,
  });

  chart.draw(({ svg, plot, width, height }) => {
    const x = d3.scaleLinear([years[0], years[last]], [0, width]);
    const y = d3.scaleLinear(range, [height, 0]);
    yAxis(plot, y, width, { step: 0.5 });
    xAxis(plot, x, height, { every: width < 400 ? 50 : 25 });

    // The baseline years, faintly shaded and labelled just above the x axis
    // (the years themselves are in the units label): every part averages
    // zero over them, as the index does
    svgElement(plot, "rect", {
      x: x(baseStart), y: 0, width: x(baseEnd) - x(baseStart), height,
      style: "fill: var(--ink); fill-opacity: 0.05" });
    svgElement(plot, "text", { x: (x(baseStart) + x(baseEnd)) / 2, y: height - 8, "text-anchor": "middle" })
      .textContent = "Baseline";

    // Diagonal hatching for the slow parts: stripes of the area's colour on
    // a pale wash of it
    const defs = svgElement(svg, "defs");
    const hatch = (id, color) => {
      const pattern = svgElement(defs, "pattern", {
        id, patternUnits: "userSpaceOnUse", width: 7, height: 7, patternTransform: "rotate(45)" });
      svgElement(pattern, "rect", { width: 7, height: 7, style: `fill: ${color}; fill-opacity: 0.4` });
      svgElement(pattern, "rect", { width: 2.5, height: 7, style: `fill: ${color}` });
    };
    hatch("envelope-slow-warm", "var(--c-env-warm)");
    hatch("envelope-slow-cool", "var(--c-env-cool)");
    // The plot area, to clip what the sliders send off the chart
    svgElement(svgElement(defs, "clipPath", { id: "envelope-clip" }), "rect", { width, height });

    // The paths, one point per year
    const edge = (point, name) => (name ? point[name] : 0);
    const areaPath = ({ from, to }) => (shape) => d3.area().x((_, i) => x(years[i]))
      .y0((point) => y(edge(point, from))).y1((point) => y(edge(point, to)))(shape);
    const estimatePath = (shape) => d3.line().x((_, i) => x(years[i])).y((point) => y(point.net))(shape);

    // The areas, in the Home §03 colours (so the two stacked charts match)
    // but at half strength, together, so that they sit back behind the two
    // lines this chart is about. Over a light background they come out pale,
    // over a dark one muted, so one setting suits both modes.
    const areas = svgElement(plot, "g", { style: `opacity: ${AREA_OPACITY}`, "clip-path": "url(#envelope-clip)" });
    parts = AREAS.map((area) => ({
      element: svgElement(areas, "path", { style: `fill: ${area.fill}` }), path: areaPath(area) }));

    // The index (median only, like every other part of this chart; it
    // doesn't move), with a faint background-coloured edge as on the Home
    // charts, then the dashed estimate on top in ink: black in light mode,
    // near-white in dark mode. The paler areas need no edge for it.
    line(plot, x, y, years, gwi["50"], { color: "var(--bg)", width: 6, opacity: 0.6 });
    line(plot, x, y, years, gwi["50"], { color: "var(--c-env-gwi)", width: 3 });
    parts.push({
      element: svgElement(plot, "path", {
        style: "fill: none; stroke: var(--c-env-estimate); stroke-width: 1.75px; stroke-dasharray: 6 4",
        "clip-path": "url(#envelope-clip)" }),
      path: estimatePath });
    endDot(plot, x, y, years[last], gwi["50"][last], { color: "var(--c-env-gwi)" });

    // Hover readout: a bar spanning each area (in its own fill, at full
    // strength) and a dot on each line, for the κ currently shown
    const columns = AREAS.map(({ fill, from, to }) => ({
      fill, range: (i) => [edge(shape[i], from), edge(shape[i], to)] }));
    const lines = [
      { color: "var(--c-env-gwi)", values: gwi["50"] },
      { color: "var(--c-env-estimate)", values: (i) => shape[i].net },
    ];
    crosshair(plot, { x, y, width, height, years, lines, columns, isVisible: () => true, onMove: showYear });

    draw();
  });

  // Draw everything that depends on the κ: the areas and the estimate, the
  // sliders' values and tracks, the mismatch with the index, and the legend
  function draw() {
    for (const part of parts) part.element.setAttribute("d", part.path(shape));
    for (const label of kappaLabels) label.textContent = kappa[label.dataset.kappaValue].toFixed(2);
    sliders.forEach(fillTrack);
    mismatch.textContent = rmsDifference(shape.map((p) => p.net), gwi["50"]).toFixed(2);
    showYear(hovered);
  }
  function setKappa(next) {
    kappa = next;
    shape = layers(kappa);
    draw();
  }

  // The presets and sliders set the κ; each has its caption (the reader's
  // own κ, with no preset pressed, too)
  connectPresets(figure, {
    key: "kappa", presets, apply: setKappa,
    onChoose: (name) => captions.forEach((caption) => { caption.hidden = caption.dataset.caption !== (name ?? "own"); }),
  });
}
