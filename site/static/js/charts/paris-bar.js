/*
 * paris-bar.js (charts) — the Home hero's Paris bar: the warming so far,
 * in its parts from CO₂ and from other human influences, its 5–95% range,
 * and the highlights.
 *
 * Hovering (or tabbing to) one of the KPI cards, or hovering a phrase under
 * the headline number, highlights part of the bar (DESIGN_SPEC §10):
 *   rate   replays human-induced warming from the first year to today, then
 *          the 5–95% range pops back in
 *   co2    the part of human-induced warming from CO₂, thicker (same shape),
 *          while the rest of the warming thins away
 *   other  the same for the part from other human influences
 *          (human-induced − CO₂)
 *   gap    an arrow from today's level to the lower Paris goal, repeating
 *   base   the "0 °C" label grows ("above 1850–1900")
 *   range  the 5–95% range grows and darkens ("5–95% range")
 * The first four also show a note above the bar and turn the ticker ink.
 *
 * The page marks each trigger with data-highlight="…" (site/index.html).
 * While one is on, the hero carries data-highlighted="…", and the CSS
 * (components.css) does the thickening, fades and animations. This file
 * sets the positions along the bar and the note's text on every frame
 * (draw(), called by pages/home.js with the live values). With reduced
 * motion the CSS stops the animations, and the replay goes straight to today.
 */

import { fixed, signed } from "../lib/format.js";
import { SECONDS_PER_YEAR } from "../lib/live.js";

const REPLAY_TIME = 5000;       // ms from the first year to today, at an even pace
const NOTE_RANGE = [10, 88];    // % along the bar: the note's centre stays within this, so it stays on screen

/**
 * Bind the highlights to the hero and return {draw, setHistory}.
 *   barMax       the bar's right-hand end (°C; it starts at 0 °C)
 *   parisLower   the lower Paris goal (°C)
 * draw(now, {level, low, high, co2, yearsLeft}) positions everything for
 * this moment: human-induced warming with its 5–95% range and the part of it
 * from CO₂ (°C), and the years until the lower goal. setHistory(years,
 * values) gives the replay its annual human-induced warming (until then it
 * shows today straight away).
 */
export function parisBar(hero, { barMax, parisLower }) {
  const part = (name) => hero.querySelector(`.paris-${name}`);
  const fill = part("fill");     // from 0 to the end of the CO₂ part (or to the replay's value)
  const rest = part("rest");     // from there on: the part from other human influences
  const range = part("range");
  const arrow = part("arrow");
  const note = part("note");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let highlight = null;   // the highlight on (null: none)
  let replayStart = 0;    // when the replay started (ms)
  let history = [];       // [year, value] for each year, placed at mid-year

  // ---------------------------------------------------------------------------
  // Turning highlights on and off
  // ---------------------------------------------------------------------------

  function show(name) {
    highlight = name;
    replayStart = Date.now();
    delete hero.dataset.replayed;
    if (name) hero.dataset.highlighted = name;
    else delete hero.dataset.highlighted;
  }

  // On with a mouse or the keyboard, not a tap: a tap on a card follows its link
  for (const trigger of document.querySelectorAll("[data-highlight]")) {
    const name = trigger.dataset.highlight;
    trigger.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") show(name); });
    trigger.addEventListener("pointerleave", () => { if (highlight === name) show(null); });
    trigger.addEventListener("focus", () => { if (trigger.matches(":focus-visible")) show(name); });
    trigger.addEventListener("blur", () => { if (highlight === name) show(null); });
  }

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------

  // Position along the bar, in %, kept on the bar
  const at = (value) => (Math.min(Math.max(value, 0), barMax) / barMax) * 100;
  // Set a style only when it changes, to save the browser work
  const setStyle = (element, property, value) => {
    if (element.style[property] !== value) element.style[property] = value;
  };
  // Stretch an element along the bar from one value to another
  const span = (element, from, to) => {
    setStyle(element, "left", `${at(from)}%`);
    setStyle(element, "width", `${Math.max(0, at(to) - at(from))}%`);
  };
  // The note's text, centred at a value along the bar
  const showNote = (text, value) => {
    if (note.textContent !== text) note.textContent = text;
    setStyle(note, "left", `${Math.min(Math.max(at(value), NOTE_RANGE[0]), NOTE_RANGE[1])}%`);
  };

  /** Human-induced warming in the replay at this moment: {year, value, done}. */
  function replay(now, level) {
    const elapsed = reduceMotion.matches ? Infinity : now - replayStart;
    const progress = Math.min(1, elapsed / REPLAY_TIME);
    if (progress >= 1 || history.length === 0) return { done: true, value: level };
    // From the first year's middle to now, through each year's value and then
    // the live value (straight lines between them)
    const today = 1970 + now / 1000 / SECONDS_PER_YEAR;
    const points = [...history, [today, level]];
    const year = points[0][0] + progress * (today - points[0][0]);
    const i = Math.max(1, points.findIndex(([y]) => y >= year));
    const [[y0, v0], [y1, v1]] = [points[i - 1], points[i]];
    return { done: false, year: Math.floor(year), value: v0 + ((v1 - v0) * (year - y0)) / (y1 - y0) };
  }

  function draw(now, { level, low, high, co2, yearsLeft }) {
    let fillTo = co2;   // where the fill ends; the rest runs on from there to restTo
    let restTo = level;
    switch (highlight) {
      case "rate": {
        const { done, year, value } = replay(now, level);
        fillTo = restTo = value;
        showNote(done ? `Today: ${signed(level, 2)} °C` : `${year}: ${signed(value, 2)} °C`, value);
        if (done && !("replayed" in hero.dataset)) hero.dataset.replayed = "";
        break;
      }
      case "co2":
        showNote(`From CO₂ ≈ ${signed(co2, 2)} °C`, co2 / 2);
        break;
      case "other":
        showNote(`From other human influences ≈ ${signed(level - co2, 2)} °C`, (co2 + level) / 2);
        break;
      case "gap":
        showNote(`${fixed(yearsLeft, 1)} years to ${parisLower} °C at the current rate`, (level + parisLower) / 2);
        break;
    }
    span(fill, 0, fillTo);
    span(rest, fillTo, restTo);
    span(range, low, high);
    span(arrow, level, parisLower);
  }

  return {
    draw,
    setHistory(years, values) {
      history = years.map((year, i) => [year + 0.5, values[i]]);
    },
  };
}
