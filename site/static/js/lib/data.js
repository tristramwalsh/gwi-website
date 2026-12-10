/*
 * data.js — loads the site's data file, site_data.json, once per page.
 *
 * build.py writes public/data/site_data.json from the files in data/ (see
 * site_data() in build/outputs.py for what it contains). Every chart and
 * counter on a page shares the one download:
 *
 *   import { loadSiteData } from "../lib/data.js";
 *   const data = await loadSiteData();
 *   data.year              // e.g. 2025
 *   data.live.warming      // level, rate and basis time for the live counters
 */

// The file's address is worked out from this script's own address
// (static/js/lib/ -> data/), so it is found from any page.
const SITE_DATA_URL = new URL("../../../data/site_data.json", import.meta.url);

let request = null;   // the one fetch, shared by every caller

export function loadSiteData() {
  if (!request) {
    request = fetch(SITE_DATA_URL).then((response) => {
      if (!response.ok) {
        throw new Error(`Could not load ${SITE_DATA_URL} (${response.status})`);
      }
      return response.json();
    });
  }
  return request;
}

/**
 * Line up a percentile table ({ "5", "50", "95" }) from sourceYears onto
 * target years (null where sourceYears has no value), optionally scaled.
 * Used wherever observations and GWI series are plotted together, since
 * they may start in different years.
 */
export function alignSeries(years, sourceYears, byPercentile, scale = 1) {
  const indexOf = new Map(sourceYears.map((year, i) => [year, i]));
  return Object.fromEntries(Object.entries(byPercentile).map(([p, values]) => [
    p,
    years.map((year) => (indexOf.has(year) ? values[indexOf.get(year)] * scale : null)),
  ]));
}
