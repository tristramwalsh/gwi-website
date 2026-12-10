/*
 * home.js — the Home page's live numbers (hero and KPI row) and its charts.
 *
 * The page arrives with every number already written in by the build (its
 * value at build time). This script takes over straight away and, on every
 * screen refresh, writes the values for this moment into each element marked
 * data-live="…" in site/index.html.
 *
 * Its inputs (levels, rates and basis times from the data files, the lower
 * Paris goal and the Paris bar's scale) are in the page's
 * <script id="live-data"> block, so nothing needs downloading first.
 *
 * The Paris bar (the warming, its range and the highlights) is drawn by
 * charts/paris-bar.js, on the same frames.
 */

import { fixed, grouped, longDate, countdown } from "../lib/format.js";
import { liveValue, yearsUntil, everyFrame, SECONDS_PER_YEAR } from "../lib/live.js";
import { loadSiteData } from "../lib/data.js";
import { bindExplainers, bindViews } from "../lib/chart-kit.js";
import { drawLevelChart } from "../charts/level.js";
import { drawRateChart } from "../charts/rate.js";
import { drawCausesChart } from "../charts/causes.js";
import { parisBar } from "../charts/paris-bar.js";
import { bindPngButtons } from "../lib/png.js";

const { live, paris_lower: parisLower, bar_max: barMax, co2_per_c: co2PerC } = JSON.parse(
  document.getElementById("live-data").textContent,
);
const warming = live.warming;
const emissions = live.co2_emissions;
const forcing = live.non_co2_forcing;

// Look up each [data-live] element once on load, rather than querying the DOM every frame
const liveElements = new Map();
for (const element of document.querySelectorAll("[data-live]")) {
  const name = element.dataset.live;
  if (!liveElements.has(name)) liveElements.set(name, []);
  liveElements.get(name).push(element);
}

// Set an element's text only when it changes, to save the browser work
function setText(name, text) {
  for (const element of liveElements.get(name) ?? []) {
    if (element.textContent !== text) element.textContent = text;
  }
}

const paris = parisBar(document.querySelector(".hero"), { barMax, parisLower });

everyFrame((now) => {
  // Hero: human-induced warming now, with its 5–95% range
  const level = liveValue(warming.Ant["50"], warming.basis_time, now);
  const low = liveValue(warming.Ant["5"], warming.basis_time, now);
  const high = liveValue(warming.Ant["95"], warming.basis_time, now);
  setText("date", longDate(new Date(now)));
  setText("warming", fixed(level, 2));
  setText("warming-ticker", fixed(level, 10));
  setText("warming-low", fixed(low, 2));
  setText("warming-high", fixed(high, 2));

  // Cumulative CO₂ emissions (tonnes)
  const co2 = liveValue(emissions, emissions.basis_time, now);
  setText("co2", fixed(co2 / 1e12, 2));
  setText("co2-ticker", grouped(co2));
  setText("co2-carbon", grouped(co2 / 1e9 / co2PerC));

  // Net non-CO₂ forcing (W m⁻²)
  const netForcing = liveValue(forcing, forcing.basis_time, now);
  setText("forcing", fixed(netForcing, 2));
  setText("forcing-ticker", fixed(netForcing, 9));

  // Time until the lower Paris goal, at the current rate
  const years = yearsUntil(parisLower, warming.Ant["50"], warming.basis_time, now);
  setText("years-left", fixed(years, 2));
  setText("countdown", countdown(years));
  setText("year-reached", String(new Date(now + years * SECONDS_PER_YEAR * 1000).getFullYear()));

  // Paris bar: the warming (in its parts from CO₂ and from everything else),
  // its range, and any highlight
  const co2Warming = liveValue(warming.co2["50"], warming.basis_time, now);
  paris.draw(now, { level, low, high, co2: co2Warming, yearsLeft: years });
});

// §01 and §02 legends: the explanations open straight away; the boxes and
// hover readout work once the charts are drawn
const levelLegend = document.getElementById("level-legend");
const rateLegend = document.getElementById("rate-legend");
bindExplainers(levelLegend);
bindExplainers(rateLegend);

// §03 view switcher (aggregates, full breakdown, over time)
bindViews(document.getElementById("causes-views"));

// The PNG buttons above the charts (§01, §02, §03 over time)
bindPngButtons();

// Charts: drawn once site_data.json (with the full time series) has loaded
loadSiteData().then((data) => {
  paris.setHistory(data.series.gwi_annual.index, data.series.gwi_annual.values.Ant["50"]);   // for the rate replay
  drawLevelChart(document.getElementById("level-chart"), levelLegend, data, parisLower);
  drawRateChart(document.getElementById("rate-chart"), rateLegend, data);
  drawCausesChart(document.getElementById("causes-chart"), document.getElementById("causes-chips"), data);
});
