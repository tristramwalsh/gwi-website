/*
 * diy.js — shared by the "try it yourself" panels on Methods (§02,
 * diy-attribution.js; §05, envelope.js): the sliders' look and the
 * mismatch they report. The panels' styles are .diy in components.css.
 */

/** Ink a slider's track up to its thumb (--fill, used by components.css). */
export function fillTrack(slider) {
  const fill = (slider.value - slider.min) / (slider.max - slider.min);
  slider.style.setProperty("--fill", `${(100 * fill).toFixed(1)}%`);
}

/**
 * Root-mean-square difference between two series of the same length, e.g.
 * an estimate and the index, year by year (as build/derive.py works it out).
 */
export function rmsDifference(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum / a.length);
}
