/*
 * analytics.js — cookieless visit and click counting with GoatCounter.
 *
 * Only production builds include this script (see site/_base.html and
 * site/_embed.html), and it loads GoatCounter's counting script only on the
 * live site's hostnames. It records one anonymous page view per visit; no
 * cookies are set and no personal data is stored
 * (https://www.goatcounter.com/help/gdpr).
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
 *   copy-embed-<counter>          e.g. copy-embed-level, copy-embed-countdown
 *   Never put a year or version number in an event name.
 *
 * Dashboard: https://<code>.goatcounter.com
 */

const config = document.currentScript.dataset;
const productionHosts = config.hosts.split(" ");

// True when this page is shown in an iframe on the live site itself, i.e.
// the embeddable counters' examples on the Data page: not counted, as the
// Data page visit is already counted (embeds on other sites are counted).
function framedByThisSite() {
  if (window.self === window.top) return false;
  try {
    return productionHosts.includes(new URL(document.referrer).hostname);
  } catch {
    return false;   // no referrer: can't tell, so count it
  }
}

// GoatCounter records page paths without the hostname, so counting only the
// live hostnames keeps any other copy of the site out of the figures.
if (config.goatcounter && productionHosts.includes(window.location.hostname) && !framedByThisSite()) {
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://gc.zgo.at/count.js";
  script.dataset.goatcounter = `https://${config.goatcounter}.goatcounter.com/count`;
  document.head.appendChild(script);
}
