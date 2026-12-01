/*
 * analytics.js — cookieless visit and click counting with GoatCounter.
 *
 * On the live site only, this loads GoatCounter's counting script. It records
 * one anonymous page view per visit; no cookies are set and no personal data
 * is stored (https://www.goatcounter.com/help/gdpr).
 *
 * Clicks are counted by GoatCounter itself on any element with a
 * data-goatcounter-click attribute, e.g.
 *   <button data-goatcounter-click="download-gwi-zip">Download</button>
 *
 * Event naming (keep these stable so counts stay continuous over time):
 *   download-<dataset>-<format>   e.g. download-gwi-zip, download-gwi-netcdf
 *   copy-citation-<what>          e.g. copy-citation-gwi
 *   Never put a year or version number in an event name.
 *
 * Dashboard: https://global-warming-index.goatcounter.com
 */

// Only these hostnames are counted. GoatCounter records page paths without
// the hostname, so without this check visits to the dev site
// (dev.globalwarmingindex.org) would be mixed into the live figures.
const PRODUCTION_HOSTS = ["globalwarmingindex.org", "www.globalwarmingindex.org"];

if (PRODUCTION_HOSTS.includes(window.location.hostname)) {
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://gc.zgo.at/count.js";
  script.dataset.goatcounter = "https://global-warming-index.goatcounter.com/count";
  document.head.appendChild(script);
}
