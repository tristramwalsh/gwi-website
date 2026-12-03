/*
 * explorer.js — the Explorer page.
 *
 * The component picker: a checkbox for each component (written by the
 * build in explorer.html), ready-made selections and a Clear button.
 *
 * Colours: human-induced, natural and observed keep their own colours
 * (data-color on the checkbox, as on every page). Every other picked
 * component takes the first Explorer series colour not already in use
 * (--c-series-1 to -12 in tokens.css), and keeps it while it stays picked,
 * so picking another component never recolours the ones already shown.
 * Past the twelfth, colours repeat and the line is dashed.
 *
 * The period: ready-made periods ("All", "Since 1980") and a slider with
 * two handles, for the first and last year shown. The handles stay at
 * least MIN_SPAN years apart, and a ready-made period shows as pressed
 * while the slider matches it.
 *
 * For the charts: selection() lists what is picked, in tree order;
 * period() gives the years shown; onChange(f) calls f after either changes.
 */

const SERIES_COLOURS = 12;   // --c-series-1 … --c-series-12
const MIN_SPAN = 10;         // the shortest period shown, in years

const listeners = [];
export function onChange(f) { listeners.push(f); }
function changed() { for (const f of listeners) f(); }

// -----------------------------------------------------------------------------
// Component picker
// -----------------------------------------------------------------------------

const boxes = [...document.querySelectorAll(".picker-tree input")];
const count = document.getElementById("picker-count");
const slots = new Map();     // component -> its series colour number (0, 1, …)

/** The picked components, in tree order: [{key, name, color, dashed}]. */
export function selection() {
  return boxes.filter((box) => box.checked).map((box) => {
    const slot = slots.get(box.value);
    return {
      key: box.value,
      name: box.nextElementSibling.textContent,
      color: colourOf(box),
      dashed: slot !== undefined && slot >= SERIES_COLOURS,
    };
  });
}

function colourOf(box) {
  if (box.dataset.color) return box.dataset.color;
  return `var(--c-series-${(slots.get(box.value) % SERIES_COLOURS) + 1})`;
}

/** Give a newly picked component the first free series colour. */
function takeSlot(box) {
  if (box.dataset.color || slots.has(box.value)) return;
  const used = new Set(slots.values());
  let slot = 0;
  while (used.has(slot)) slot += 1;
  slots.set(box.value, slot);
}

/** Show the current selection: box colours and the count. */
function update() {
  for (const box of boxes) {
    if (!box.checked) slots.delete(box.value);
    else takeSlot(box);
    box.style.setProperty("--series", box.checked ? colourOf(box) : "");
  }
  count.textContent = boxes.filter((box) => box.checked).length;
  changed();
}

/** Pick exactly these components, colouring them in the order given. */
function pick(keys) {
  slots.clear();
  for (const box of boxes) box.checked = false;
  for (const key of keys) {
    const box = boxes.find((b) => b.value === key);
    box.checked = true;
    takeSlot(box);
  }
  update();
}

for (const box of boxes) box.addEventListener("change", update);
for (const button of document.querySelectorAll(".picker-presets .preset")) {
  button.addEventListener("click", () => pick(button.dataset.components.split(" ")));
}
document.getElementById("picker-clear").addEventListener("click", () => pick([]));

// The default selection, in tree order
pick(boxes.filter((box) => box.checked).map((box) => box.value));

// -----------------------------------------------------------------------------
// Period
// -----------------------------------------------------------------------------

const from = document.getElementById("period-from");
const to = document.getElementById("period-to");
const track = from.parentElement;
const periods = [...document.querySelectorAll(".period-presets .preset")];
const first = Number(from.min);
const last = Number(from.max);

/** The years shown: {start, end}. */
export function period() {
  return { start: Number(from.value), end: Number(to.value) };
}

/** Show the period: the years, the highlighted stretch of the track, and
 *  which ready-made period (if any) it is. */
function showPeriod() {
  const { start, end } = period();
  document.getElementById("period-start").textContent = start;
  document.getElementById("period-end").textContent = end;
  track.style.setProperty("--from", (start - first) / (last - first));
  track.style.setProperty("--to", (end - first) / (last - first));
  for (const button of periods) {
    const pressed = Number(button.dataset.start) === start && end === last;
    button.setAttribute("aria-pressed", pressed);
  }
  changed();
}

/** Set the period to these years. */
function setPeriod(start, end) {
  from.value = start;
  to.value = end;
  showPeriod();
}

// Each handle stops MIN_SPAN years short of the other
from.addEventListener("input", () => setPeriod(Math.min(Number(from.value), Number(to.value) - MIN_SPAN), to.value));
to.addEventListener("input", () => setPeriod(from.value, Math.max(Number(to.value), Number(from.value) + MIN_SPAN)));
for (const button of periods) {
  button.addEventListener("click", () => setPeriod(button.dataset.start, last));
}
