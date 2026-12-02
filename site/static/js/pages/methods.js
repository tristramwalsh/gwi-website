/*
 * methods.js — the Methods page.
 *
 * Contents menu: marks the section being read (the last one whose heading
 * has scrolled past the top third of the screen), with aria-current so
 * screen readers announce it too.
 *
 * §02 step-through and §05 back-of-the-envelope chart: drawn once
 * site_data.json has loaded.
 */

import { loadSiteData } from "../lib/data.js";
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

loadSiteData().then((data) => {
  drawStepThrough(document.getElementById("stepper"), data);
  drawEnvelope(document.querySelector(".envelope"), data);
});
