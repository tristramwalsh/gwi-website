/*
 * live.js — the live counters: extending the latest assessed values to now.
 *
 * Each live number follows the same rule (written out in api/current.json):
 *
 *   value now = level + rate_per_year × (years since basis_time)
 *
 * where level, rate_per_year and basis_time come from site_data.json
 * ("live" section), worked out by the build from the files in data/. For
 * human-induced warming, the basis time is the middle of the latest year.
 *
 * The rates in the data files are "per year" of an annual series, with no
 * length of year attached. To extend them to the present second we take a
 * year as 365.25 days, the average length with leap years included (the
 * calendar's exact average, 365.2425 days, differs by 0.002%).
 *
 *   import { liveValue, secondsUntil, everyFrame } from "../lib/live.js";
 *   const w = data.live.warming;
 *   everyFrame((now) => {
 *     el.textContent = fixed(liveValue(w.Ant["50"], w.basis_time, now), 2);
 *   });
 */

const SECONDS_PER_YEAR = 365.25 * 24 * 3600;

/** Years (with fractions) from basisTime, an ISO date-time text, to now (ms). */
export function yearsSince(basisTime, now = Date.now()) {
  return (now - Date.parse(basisTime)) / 1000 / SECONDS_PER_YEAR;
}

/** The live value of a series with a level and rate_per_year. */
export function liveValue(series, basisTime, now = Date.now()) {
  return series.level + series.rate_per_year * yearsSince(basisTime, now);
}

/**
 * Seconds until a series reaches target at its current rate (e.g. time until
 * 1.5 °C). Zero once it has been reached, or if the series isn't rising.
 */
export function secondsUntil(target, series, basisTime, now = Date.now()) {
  const remaining = target - liveValue(series, basisTime, now);
  if (remaining <= 0 || series.rate_per_year <= 0) return 0;
  return (remaining / series.rate_per_year) * SECONDS_PER_YEAR;
}

/**
 * Call update(now) on every screen refresh, with now in milliseconds.
 * Browsers pause this while the tab is hidden, so it costs nothing then.
 */
export function everyFrame(update) {
  function frame() {
    update(Date.now());
    requestAnimationFrame(frame);
  }
  frame();
}
