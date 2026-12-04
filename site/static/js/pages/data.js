/*
 * data.js — the Data page.
 *
 * Contents menu: marks the section being read (lib/contents.js).
 * "Copy citations (text)": copies the references, written into the button's
 * data-text by the build, and says "Copied" for a moment.
 * Citing the website: writes today's date as its "accessed" date, e.g.
 * "3 December 2026". Everything else on the page is written by the build.
 */

import { markContents } from "../lib/contents.js";
import { longDate } from "../lib/format.js";

markContents();

const copyButton = document.getElementById("copy-citations");
const copyLabel = copyButton.querySelector("span");
const label = copyLabel.textContent;
let resetTimer = null;
copyButton.addEventListener("click", async () => {
  clearTimeout(resetTimer);
  let delay = 2000;
  try {
    await navigator.clipboard.writeText(copyButton.dataset.text);
    copyLabel.textContent = "Copied";
  } catch {
    copyLabel.textContent = "Couldn't copy: please use the BibTeX file";
    delay = 5000;
  }
  resetTimer = setTimeout(() => { copyLabel.textContent = label; }, delay);
});

document.getElementById("access-date").textContent = longDate(new Date());
