/*
 * data.js — the Data page.
 *
 * Contents menu: marks the section being read (lib/contents.js).
 * "Copy …" buttons (the citations, and each embeddable counter's code): copy
 * the text the build wrote into the button's data-text, and say "Copied" for
 * a moment.
 * Citing the website: writes today's date as its "accessed" date, e.g.
 * "3 December 2026". Everything else on the page is written by the build.
 */

import { markContents } from "../lib/contents.js";
import { longDate } from "../lib/format.js";

markContents();

for (const button of document.querySelectorAll(".copy-button")) {
  const copyLabel = button.querySelector("span");
  const label = copyLabel.textContent;
  // If the browser won't copy: the BibTeX file for citations, or select the code by hand
  const fallback = button.id === "copy-citations"
    ? "Couldn't copy: please use the BibTeX file"
    : "Couldn't copy: please select the code above";
  let resetTimer = null;
  button.addEventListener("click", async () => {
    clearTimeout(resetTimer);
    let delay = 2000;
    try {
      await navigator.clipboard.writeText(button.dataset.text);
      copyLabel.textContent = "Copied";
    } catch {
      copyLabel.textContent = fallback;
      delay = 5000;
    }
    resetTimer = setTimeout(() => { copyLabel.textContent = label; }, delay);
  });
}

document.getElementById("access-date").textContent = longDate(new Date());
