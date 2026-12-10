/*
 * citations.js — the card with the full reference under an in-text citation.
 *
 * cite() (site/_sources.html) writes each citation as
 *   <span class="citation"><a href="https://doi.org/…">Leach et al., 2021</a>
 *     <span class="citation-reference" hidden>Leach et al., 2021. Title. Journal. doi:…</span></span>
 * Hovering over the citation with a mouse, or tabbing to it, shows the
 * card (the second span) just under it, kept on screen. The card stays open
 * while the pointer or focus is on the citation or the card, so its DOI
 * link can be clicked, and closes on scrolling. On a touch screen the
 * citation is just its link.
 *
 * The card is placed with position: fixed (components.css), so the edge of
 * a scrolling box (a table, a chart legend) can't cut it off. Every page
 * loads this file (site/_base.html); it does nothing where nothing is cited.
 */

const GAP = 6;            // px between the citation and its card
const EDGE = 12;          // px: the least space between the card and the window's edge
const CLOSE_DELAY = 200;  // ms: time to move the pointer from the citation to its card

let open = null;          // the citation whose card is showing
let closing = 0;          // the timer that will close it

function show(citation) {
  clearTimeout(closing);
  if (open === citation) return;
  if (open) hide();
  open = citation;
  const card = citation.querySelector(".citation-reference");
  card.hidden = false;
  // Under the citation (its last line, if it wraps), or over it if there is
  // no room below, and kept inside the window. Fall back to the citation span
  // itself if the entry has no DOI or URL (no <a> element).
  const anchor = citation.querySelector("a") || citation;
  const line = [...anchor.getClientRects()].pop();
  const left = Math.min(line.left, window.innerWidth - EDGE - card.offsetWidth);
  const below = line.bottom + GAP + card.offsetHeight <= window.innerHeight - EDGE;
  card.style.left = `${Math.max(EDGE, left)}px`;
  card.style.top = `${below ? line.bottom + GAP : line.top - GAP - card.offsetHeight}px`;
}

function hide() {
  clearTimeout(closing);
  if (open) open.querySelector(".citation-reference").hidden = true;
  open = null;
}

const hideSoon = () => {
  clearTimeout(closing);
  closing = setTimeout(hide, CLOSE_DELAY);
};

for (const citation of document.querySelectorAll(".citation")) {
  citation.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") show(citation); });
  citation.addEventListener("pointerleave", hideSoon);
  citation.addEventListener("focusin", (event) => { if (event.target.matches(":focus-visible")) show(citation); });
  citation.addEventListener("focusout", (event) => { if (!citation.contains(event.relatedTarget)) hide(); });
}
// The card stays where it was put, so close it once the page moves under it
window.addEventListener("scroll", hide, { passive: true, capture: true });
document.addEventListener("keydown", (event) => { if (event.key === "Escape") hide(); });
