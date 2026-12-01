/*
 * analytics.js — cookieless visit and click counting with GoatCounter.
 *
 * Only production builds include this script (see site/_base.html), and it
 * loads GoatCounter's counting script only on the live site's hostnames. It
 * records one anonymous page view per visit; no cookies are set and no
 * personal data is stored (https://www.goatcounter.com/help/gdpr).
 *
 * Settings come from site.toml, via attributes on this script's tag:
 *   data-goatcounter  the GoatCounter site code ([analytics] goatcounter)
 *   data-hosts        the live site's hostnames ([site] production_hosts)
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
 * Dashboard: https://<code>.goatcounter.com
 */

const config = document.currentScript.dataset;
const productionHosts = config.hosts.split(" ");

// GoatCounter records page paths without the hostname, so counting only the
// live hostnames keeps any other copy of the site out of the figures.
if (config.goatcounter && productionHosts.includes(window.location.hostname)) {
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://gc.zgo.at/count.js";
  script.dataset.goatcounter = `https://${config.goatcounter}.goatcounter.com/count`;
  document.head.appendChild(script);
}
