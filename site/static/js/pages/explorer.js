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
 * selection() lists what is picked, in tree order, for the charts.
 */

const SERIES_COLOURS = 12;   // --c-series-1 … --c-series-12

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
for (const button of document.querySelectorAll(".preset")) {
  button.addEventListener("click", () => pick(button.dataset.components.split(" ")));
}
document.getElementById("picker-clear").addEventListener("click", () => pick([]));

// The default selection, in tree order
pick(boxes.filter((box) => box.checked).map((box) => box.value));
