/*
 * step-through.js — the Methods page's §02 walk-through: from forcing data
 * to the Global Warming Index in six steps, each drawn on one chart whose
 * lines glide from one step to the next.
 *
 * From site_data.json (5th, 50th and 95th percentiles, one value per year):
 *   series.erf        forcing of each group, W m⁻²       (step 1)
 *   series.priors     model-only warming, °C             (steps 2–4)
 *   series.gwi_annual attributed warming, °C             (steps 5–6)
 *   series.obs_annual observed warming, °C               (steps 4–6)
 * Groups: greenhouse gases (GHG), other human forcings (OHF), natural (Nat),
 * and their sums, human-induced (Ant) and total forced (Tot).
 *
 * The text, legend, mismatch box and source line of each step are in the
 * page (site/methods.html, data-step-panel="0" … "5"); this file shows the
 * current step's and draws the chart. Step 1 is in W m⁻² and the others in
 * °C, so the chart has two y axes, and shows the one the step uses.
 *
 * Blue-grey bars: on the Compare step, the difference between observed and
 * model-only total forced warming (medians); on the Constrain step they
 * glide to the internal variability left after the fit. The mismatch box
 * (the RMS of those bars) counts between its two values as they glide.
 *
 * Gliding: every line, band and bar keeps the same shape of path (one point
 * per year) at every step, so a d3 transition can move each point smoothly
 * from its old position to its new one. Unlike CSS path animation, this
 * works in every browser, Safari included (DECISIONS §4).
 */

import { d3, createChart, CARD_SIDES, yAxis, xAxis, svgElement, endDot } from "../lib/chart-kit.js";
import { alignSeries } from "../lib/data.js";

const GLIDE = 1000;          // ms for lines to glide to a new step
const PLAY_EVERY = 5000;     // ms per step while playing

// What each step shows. Groups (GHG, OHF, Nat) and totals (Ant, Tot) are
// drawn from erf, priors or gwi; the blue-grey bars show none, the
// difference (observed minus model-only total) or the residual; and each
// part of the chart has an opacity: 1 for what the step is about (its
// legend), FADED for earlier parts kept as background, 0 for hidden. One
// faded level throughout, so fading never suggests a change of importance.
// Step 1 (erf) is in W m⁻².
const FADED = 0.2;
const VIEWS = [
  { groups: "erf",    totals: "priors", bars: "none",       opacity: { groups: 1,     Ant: 0,     Tot: 0, bars: 0, obs: 0,     dot: 0 } },
  { groups: "priors", totals: "priors", bars: "none",       opacity: { groups: 1,     Ant: 0,     Tot: 0, bars: 0, obs: 0,     dot: 0 } },
  { groups: "priors", totals: "priors", bars: "none",       opacity: { groups: FADED, Ant: 1,     Tot: 1, bars: 0, obs: 0,     dot: 0 } },
  { groups: "priors", totals: "priors", bars: "difference", opacity: { groups: FADED, Ant: FADED, Tot: 1, bars: 1, obs: 1,     dot: 0 } },
  { groups: "gwi",    totals: "gwi",    bars: "residual",   opacity: { groups: FADED, Ant: FADED, Tot: 1, bars: 1, obs: 1,     dot: 0 } },
  { groups: "gwi",    totals: "gwi",    bars: "residual",   opacity: { groups: 0,     Ant: 1,     Tot: 0, bars: 0, obs: FADED, dot: 1 } },
];
const STEPS = VIEWS.length;

// How each group is drawn, back to front: colour, line width and band opacity
const STYLE = {
  GHG: { color: "var(--c-step-ghg)", width: 2, band: 0.14 },
  OHF: { color: "var(--c-step-ohf)", width: 2, band: 0.17 },
  Nat: { color: "var(--c-step-natural)", width: 1.5, band: 0.14 },
  Tot: { color: "var(--c-step-total)", width: 1.75, band: 0.12 },
  Ant: { color: "var(--c-step-human)", width: 3, band: 0.17 },
};
const isTotal = (name) => name === "Ant" || name === "Tot";

/** Draw the walk-through into stepper (the .stepper element) and connect its buttons. */
export function drawStepThrough(stepper, data) {
  const years = data.series.gwi_annual.index;
  const last = years.length - 1;
  const values = {
    erf: data.series.erf.values,
    priors: data.series.priors.values,
    gwi: data.series.gwi_annual.values,
  };
  const obsAnnual = data.series.obs_annual;
  const observed = alignSeries(years, obsAnnual.index, obsAnnual.values.Obs)["50"];
  const bars = {
    difference: observed.map((value, i) => (value === null ? 0 : value - values.priors.Tot["50"][i])),
    residual: values.gwi.Res["50"],
    none: years.map(() => 0),
  };
  // Where step s draws a group from, and how opaque it is
  const source = (name, s) => values[isTotal(name) ? VIEWS[s].totals : VIEWS[s].groups][name];
  const opacity = (name, s) => VIEWS[s].opacity[isTotal(name) ? name : "groups"];

  // From the page: each step's panels, tab, title and mismatch value (if any)
  const panels = stepper.querySelectorAll("[data-step-panel]");
  const tabs = stepper.querySelectorAll("[data-step]");
  const titles = [...stepper.querySelectorAll(".stepper-step h3")].map((h) => h.textContent);
  const mismatches = [...stepper.querySelectorAll(".stepper-step")].map((panel) => {
    const element = panel.querySelector("[data-rms]");
    return element && { value: Number(element.dataset.rms), number: element.querySelector("[data-rms-number]") };
  });

  let step = 0;          // the step shown
  let counting = null;   // the mismatch count in progress, if any
  let parts = [];        // the chart's parts (see chart.draw below)

  // Vertical ranges: every value shown (5–95% ranges, observations), out to
  // whole W m⁻² and half °C
  const range = (arrays, round) => {
    const all = arrays.flat();
    return [Math.floor(d3.min(all) / round) * round, Math.ceil(d3.max(all) / round) * round];
  };
  const ranges = (sources, names) =>
    sources.flatMap((s) => names.flatMap((name) => [values[s][name]["5"], values[s][name]["95"]]));
  const forcingRange = range(ranges(["erf"], ["GHG", "OHF", "Nat"]), 1);
  const warmingRange = range([...ranges(["priors", "gwi"], Object.keys(STYLE)), observed], 0.5);

  const chart = createChart(stepper.querySelector("#stepper-chart"), {
    height: 380,
    minWidth: 280,   // squeezes onto a phone without scrolling (unlike the Home charts): it illustrates the method
    margin: { top: 32, bottom: 32, ...CARD_SIDES },
  });

  chart.draw(({ plot, width, height }) => {
    const x = d3.scaleLinear([years[0], years[last]], [0, width]);
    const yForcing = d3.scaleLinear(forcingRange, [height, 0]);
    const yWarming = d3.scaleLinear(warmingRange, [height, 0]);
    const y = (name, s) => (!isTotal(name) && VIEWS[s].groups === "erf" ? yForcing : yWarming);

    // Two y axes, each with its unit above it; the step shows one of them
    const axis = (scale, step, unit) => {
      const group = yAxis(plot, scale, width, { step });
      svgElement(group, "text", { x: -52, y: -18 }).textContent = unit;
      return group;
    };
    const forcingAxis = axis(yForcing, 2, "W m⁻²");
    const warmingAxis = axis(yWarming, 1, `°C vs ${stepper.dataset.baseline}`);
    xAxis(plot, x, height, { every: width < 400 ? 50 : 25 });   // fewer year labels when squeezed

    // Paths with one point per year, so they can glide between steps
    const linePath = (scale, v) => d3.line().x((_, i) => x(years[i])).y(scale)(v);
    const bandPath = (scale, v) => d3.area().x((_, i) => x(years[i])).y0((_, i) => scale(v["5"][i])).y1((_, i) => scale(v["95"][i]))(years);
    const barsPath = (v) => years.map((year, i) => `M${x(year)},${yWarming(0)}V${yWarming(v[i])}`).join("");
    const path = (attributes) => svgElement(plot, "path", attributes);
    const names = Object.keys(STYLE);

    // Each part: an SVG element, its path at step s (if it moves) and its
    // opacity at step s. Back to front: bars, bands, observations, lines.
    parts = [
      { element: path({ class: "series-whiskers", style: "stroke: var(--c-step-variability); stroke-width: 3px; stroke-opacity: 0.55" }),
        path: (s) => barsPath(bars[VIEWS[s].bars]), opacity: (s) => VIEWS[s].opacity.bars },
      ...names.map((name) => ({
        element: path({ class: "series-band", style: `fill: ${STYLE[name].color}; fill-opacity: ${STYLE[name].band}` }),
        path: (s) => bandPath(y(name, s), source(name, s)), opacity: (s) => opacity(name, s) })),
      { element: path({ class: "series-dots", style: "stroke: var(--c-observed); stroke-width: 4px",
                        d: years.map((year, i) => (observed[i] === null ? "" : `M${x(year)},${yWarming(observed[i])}h0`)).join("") }),
        opacity: (s) => VIEWS[s].opacity.obs },
      ...names.map((name) => ({
        element: path({ class: "series-line", style: `stroke: ${STYLE[name].color}; stroke-width: ${STYLE[name].width}px` }),
        path: (s) => linePath(y(name, s), source(name, s)["50"]), opacity: (s) => opacity(name, s) })),
      // The red dot at the end of the index, as on the Home page
      { element: endDot(plot, x, yWarming, years[last], values.gwi.Ant["50"][last], { color: "var(--c-step-human)" }),
        opacity: (s) => VIEWS[s].opacity.dot },
      { element: forcingAxis, opacity: (s) => (VIEWS[s].groups === "erf" ? 1 : 0) },
      { element: warmingAxis, opacity: (s) => (VIEWS[s].groups === "erf" ? 0 : 1) },
    ];
    show(step, 0);   // redrawn (e.g. resized): no gliding
  });

  // Show step s: its text and tab, and the chart gliding to it over `duration` ms
  function show(s, duration) {
    countMismatch(mismatches[step]?.value, s, duration);
    step = s;
    panels.forEach((panel) => { panel.hidden = Number(panel.dataset.stepPanel) !== s; });
    tabs.forEach((tab) => {
      const i = Number(tab.dataset.step);
      if (i === s) tab.setAttribute("aria-current", "step");
      else tab.removeAttribute("aria-current");
      tab.classList.toggle("is-done", i < s);
    });
    chart.svg.setAttribute("aria-label", `Step ${s + 1}: ${titles[s]}`);
    for (const part of parts) {
      const glide = d3.select(part.element).interrupt().transition().duration(duration).ease(d3.easeCubicInOut);
      if (part.path) glide.attr("d", part.path(s));
      glide.style("opacity", part.opacity(s));
    }
  }

  // Step s's mismatch value counts from the previous step's value (if it had
  // one) as the bars glide, to three decimal places so the count runs smoothly
  function countMismatch(from, s, duration) {
    counting?.stop();
    if (!mismatches[s]) return;
    const { value, number } = mismatches[s];
    if (from === undefined || duration === 0) {
      number.textContent = value.toFixed(3);
      return;
    }
    const count = d3.interpolateNumber(from, value);
    counting = d3.timer((elapsed) => {
      const t = Math.min(1, elapsed / duration);
      number.textContent = count(d3.easeCubicInOut(t)).toFixed(3);
      if (t === 1) counting.stop();
    });
  }

  // Go to step s (wrapping round), gliding unless the visitor's system asks for less motion
  const go = (s) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    show(((s % STEPS) + STEPS) % STEPS, reduced ? 0 : GLIDE);
  };

  // Play and pause: move on one step every PLAY_EVERY ms, round and round.
  // While playing, the button fills from left to right in darker grey,
  // reaching the right-hand edge as the next step comes.
  const play = stepper.querySelector("[data-step-play]");
  const fill = play.querySelector(".stepper-play-fill");
  let timer = null;     // the wait for the next step, while playing
  let filling = null;   // the button's fill animation
  function wait() {     // (re)start the wait before the next step
    clearTimeout(timer);
    filling?.cancel();
    filling = fill.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
                           { duration: PLAY_EVERY, easing: "linear" });
    timer = setTimeout(() => { go(step + 1); wait(); }, PLAY_EVERY);
  }
  function setPlaying(playing) {
    if (playing) wait();
    else {
      clearTimeout(timer);
      filling?.cancel();
      timer = null;
    }
    stepper.classList.toggle("is-playing", playing);
    play.querySelector("[data-play-label]").textContent = playing ? "Pause" : "Play";
    play.setAttribute("aria-label", playing ? "Pause the walk-through" : "Play the walk-through");
  }
  play.addEventListener("click", () => setPlaying(!timer));

  // The tabs and arrows; choosing a step while playing starts the wait afresh
  const choose = (s) => {
    go(s);
    if (timer) wait();
  };
  tabs.forEach((tab) => tab.addEventListener("click", () => choose(Number(tab.dataset.step))));
  stepper.querySelectorAll("[data-step-move]").forEach((button) =>
    button.addEventListener("click", () => choose(step + Number(button.dataset.stepMove))));

  return chart;
}
