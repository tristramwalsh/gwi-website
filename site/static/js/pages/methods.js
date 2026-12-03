/*
 * methods.js — the Methods page.
 *
 * Contents menu: marks the section being read (the last one whose heading
 * has scrolled past the top third of the screen), with aria-current so
 * screen readers announce it too.
 *
 * §02 step-through and §05 back-of-the-envelope chart: drawn once
 * site_data.json has loaded. §05's "Try it with today's numbers" is then
 * brought up to date from the live counters (the build wrote in its values
 * at build time).
 */

import { loadSiteData } from "../lib/data.js";
import { liveValue } from "../lib/live.js";
import { fixed } from "../lib/format.js";
import { drawStepThrough } from "../charts/step-through.js";
import { drawEnvelope } from "../charts/envelope.js";

const links = [...document.querySelectorAll(".contents a")];
const sections = links.map((link) => document.querySelector(link.getAttribute("href")));

function markCurrent() {
  const line = window.innerHeight / 3;
  // The first section counts as current until another one reaches the line
  let current = 0;
  sections.forEach((section, i) => {
    if (section.getBoundingClientRect().top <= line) current = i;
  });
  links.forEach((link, i) => {
    if (i === current) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  });
}

window.addEventListener("scroll", markCurrent, { passive: true });
window.addEventListener("resize", markCurrent);
markCurrent();

/**
 * §05 "Try it": κ_E ΣE + κ_F (F + ρ ΣF) with the calibrated κ and today's
 * values, as on the Home page's live counters, each minus its average over
 * the baseline years (as in the table and chart). ΣF carries on growing
 * from its latest value at the latest year's non-CO₂ forcing.
 */
function updateTryIt(box, data) {
  const { kappa_e: kappaE, kappa_f: kappaF, terms, baseline } = data.back_of_envelope;
  const { co2_emissions: emissions, non_co2_forcing: forcing, warming } = data.live;
  const latest = (name) => terms[name].values.at(-1);
  // ΣF as published (summed since the start of the forcing record), carried
  // on at today's forcing
  const summed = { level: latest("sum_F_warm") + latest("sum_F_cool"),
                   rate_per_year: latest("F_warm") + latest("F_cool") };

  // Today's published values, then their changes from the baseline averages
  const eLive = liveValue(emissions, emissions.basis_time) / 1e12;   // tonnes -> TtCO₂
  const fLive = liveValue(forcing, forcing.basis_time);
  const sumLive = liveValue(summed, forcing.basis_time);
  const e = eLive - baseline.E;
  const f = fLive - (baseline.F_warm + baseline.F_cool);
  const sum = sumLive - (baseline.sum_F_warm + baseline.sum_F_cool);
  const rho = Number(box.dataset.rho);

  const set = (name, text) => {
    for (const element of box.querySelectorAll(`[data-try="${name}"]`)) element.textContent = text;
  };
  set("e-live", fixed(eLive, 2));
  set("f-live", fixed(fLive, 2));
  set("sum-live", fixed(sumLive, 1));
  set("e", fixed(e, 2));
  set("f", fixed(f, 2));
  set("sum", fixed(sum, 1));
  set("sum-term", sum < 0 ? `(${fixed(sum, 1)})` : fixed(sum, 1));   // as in "ρ × (−20.3)"
  set("total", fixed(kappaE * e + kappaF * (f + rho * sum), 2));
  set("gwi", fixed(liveValue(warming.Ant["50"], warming.basis_time), 2));
}

loadSiteData().then((data) => {
  drawStepThrough(document.getElementById("stepper"), data);
  drawEnvelope(document.querySelector(".envelope"), data);
  updateTryIt(document.querySelector(".try-it"), data);
});
