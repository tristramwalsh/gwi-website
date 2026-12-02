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
 */

import { fixed, grouped, longDate, countdown } from "../lib/format.js";
import { liveValue, yearsUntil, everyFrame, SECONDS_PER_YEAR } from "../lib/live.js";
import { loadSiteData } from "../lib/data.js";
import { bindExplainers, bindViews } from "../lib/chart-kit.js";
import { drawLevelChart } from "../charts/level.js";
import { drawRateChart } from "../charts/rate.js";
import { drawCausesChart } from "../charts/causes.js";

const { live, paris_lower: parisLower, bar_max: barMax } = JSON.parse(
  document.getElementById("live-data").textContent,
);
const warming = live.warming;
const emissions = live.co2_emissions;
const forcing = live.non_co2_forcing;

const CARBON_PER_CO2 = 12 / 44;   // tonnes of carbon in a tonne of CO₂

// Set an element's text (or width) only when it changes, to save the browser work
function setText(name, text) {
  for (const element of document.querySelectorAll(`[data-live="${name}"]`)) {
    if (element.textContent !== text) element.textContent = text;
  }
}
function setStyle(name, property, value) {
  const element = document.querySelector(`[data-live="${name}"]`);
  if (element && element.style[property] !== value) element.style[property] = value;
}

// Position along the Paris bar (0 °C to barMax), in %
const bar = (value) => `${((value / barMax) * 100).toFixed(2)}%`;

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
  setStyle("bar-fill", "width", bar(level));
  setStyle("bar-range", "left", bar(low));
  setStyle("bar-range", "width", bar(high - low));

  // Cumulative CO₂ emissions (tonnes)
  const co2 = liveValue(emissions, emissions.basis_time, now);
  setText("co2", fixed(co2 / 1e12, 2));
  setText("co2-ticker", grouped(co2));
  setText("co2-carbon", grouped((co2 / 1e9) * CARBON_PER_CO2));

  // Net non-CO₂ forcing (W m⁻²)
  const netForcing = liveValue(forcing, forcing.basis_time, now);
  setText("forcing", fixed(netForcing, 2));
  setText("forcing-ticker", fixed(netForcing, 9));

  // Time until the lower Paris goal, at the current rate
  const years = yearsUntil(parisLower, warming.Ant["50"], warming.basis_time, now);
  setText("years-left", fixed(years, 2));
  setText("countdown", countdown(years));
  setText("year-reached", String(new Date(now + years * SECONDS_PER_YEAR * 1000).getFullYear()));
});

// §01 and §02 legends: the explanations open straight away; the boxes and
// hover readout work once the charts are drawn
const levelLegend = document.getElementById("level-legend");
const rateLegend = document.getElementById("rate-legend");
bindExplainers(levelLegend);
bindExplainers(rateLegend);

// §03 view switcher (aggregates, full breakdown, over time)
bindViews(document.getElementById("causes-views"));

// Charts: drawn once site_data.json (with the full time series) has loaded
loadSiteData().then((data) => {
  drawLevelChart(document.getElementById("level-chart"), levelLegend, data, parisLower);
  drawRateChart(document.getElementById("rate-chart"), rateLegend, data);
  drawCausesChart(document.getElementById("causes-chart"), document.getElementById("causes-chips"), data);
});
