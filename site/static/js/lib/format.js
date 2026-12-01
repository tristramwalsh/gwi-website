/*
 * format.js — how numbers, dates and countdowns are written on the site.
 *
 * Shared by every page. Uses only what is built into browsers (toFixed and
 * Intl), so there is nothing to install. Negative numbers get a true minus
 * sign (−), not a hyphen (-), as in the design.
 *
 *   import { fixed, signed, grouped, longDate, countdown } from "../lib/format.js";
 */

import { SECONDS_PER_YEAR } from "./live.js";

const MINUS = "−";   // "−"

/** 1.3291 -> "1.33";  -0.384 -> "−0.38" (decimals = 2). */
export function fixed(value, decimals) {
  const text = Math.abs(value).toFixed(decimals);
  // No minus sign on a value that rounds to zero ("0.00", not "−0.00")
  const negative = value < 0 && Number(text) !== 0;
  return (negative ? MINUS : "") + text;
}

/** As fixed(), but positive values get a "+": 1.329 -> "+1.33". */
export function signed(value, decimals) {
  const text = fixed(value, decimals);
  return text.startsWith(MINUS) || Number(text) === 0 ? text : "+" + text;
}

/** A whole number with thousands separators: 2749475429090.9 -> "2,749,475,429,091". */
export function grouped(value) {
  return Math.round(value).toLocaleString("en-GB").replace("-", MINUS);
}

/**
 * A date as written on the site, in the visitor's own time zone:
 * new Date() -> "1 December 2026" (the same style as the build's long_date).
 */
export function longDate(date) {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/**
 * A number of years as a countdown: 5.77 -> "5y 281d 05h 31m 12s".
 * Years are average years of 365.25 days, as in live.js, so the days figure
 * can differ from a calendar count by up to a day. Negative values show as zero.
 */
export function countdown(years) {
  let left = Math.max(0, Math.floor(years * SECONDS_PER_YEAR));   // seconds
  const wholeYears = Math.floor(left / SECONDS_PER_YEAR);
  left -= Math.floor(wholeYears * SECONDS_PER_YEAR);
  const days = Math.floor(left / 86400);
  left -= days * 86400;
  const two = (n) => String(n).padStart(2, "0");
  const hours = Math.floor(left / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  return `${wholeYears}y ${days}d ${two(hours)}h ${two(minutes)}m ${two(left % 60)}s`;
}
