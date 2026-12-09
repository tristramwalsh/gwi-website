/*
 * diy.js — shared by the "try it yourself" panels on Methods (§02,
 * diy-attribution.js; §05, envelope.js): their presets and sliders, the
 * sliders' look, and the mismatch they report. The panels' styles are
 * .diy in components.css.
 */

import { d3 } from "./chart-kit.js";

const GLIDE = 800;   // ms to glide to a preset

/**
 * Connect a panel's presets (pills marked data-preset="<name>") and its
 * sliders (marked data-<key>="<the value's name>"):
 *   - a preset presses its pill and glides the sliders to its values
 *     (presets[name], e.g. { e: 0.41, f: 0.29 });
 *   - dragging a slider takes over from any glide and un-presses the pills.
 * Either way apply(values) draws the sliders' values (on every frame while
 * gliding), and onChoose(name) hears which preset is pressed (null once a
 * slider is dragged).
 */
export function connectPresets(figure, { key, presets, apply, onChoose = () => {} }) {
  const buttons = [...figure.querySelectorAll("[data-preset]")];
  const sliders = [...figure.querySelectorAll(`[data-${key}]`)];
  const valuesNow = () => Object.fromEntries(sliders.map((slider) => [slider.dataset[key], Number(slider.value)]));

  function choose(name) {
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.preset === name));
    onChoose(name);
  }

  let gliding = null;   // the glide in progress, if any
  for (const button of buttons) {
    button.addEventListener("click", () => {
      choose(button.dataset.preset);
      gliding?.stop();
      gliding = glide(valuesNow(), presets[button.dataset.preset], (values) => {
        for (const slider of sliders) slider.value = values[slider.dataset[key]];
        apply(values);
      });
    });
  }
  for (const slider of sliders) {
    slider.addEventListener("input", () => {
      gliding?.stop();
      choose(null);
      apply(valuesNow());
    });
  }
}

/**
 * Glide from one set of values to another, eased as the step-through
 * glides, calling draw(values) on every frame; at once for readers who ask
 * for reduced motion. Returns the timer: stop() it to cancel.
 */
function glide(from, to, draw) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const timer = d3.timer((elapsed) => {
    const t = reduced ? 1 : Math.min(1, elapsed / GLIDE);
    const eased = d3.easeCubicInOut(t);
    draw(Object.fromEntries(Object.keys(to).map((key) => [key, from[key] + (to[key] - from[key]) * eased])));
    if (t === 1) timer.stop();
  });
  return timer;
}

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
