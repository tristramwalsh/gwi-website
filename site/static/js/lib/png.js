/*
 * png.js — the "PNG" button above a chart: saves the chart as an image.
 *
 * The image is the chart as shown (the series switched on, the period
 * picked), framed for use on its own, in slides or papers:
 *
 *   Title units                             (as the Explorer's chart titles)
 *   [the chart]
 *   ■ legend  ■ entries                     (the series shown)
 *   ──────────────────────────────────┐
 *   Source: …              [ECI logo] │     (all ending where the plot ends)
 *   website · organisation            │
 *
 * It is the same on every screen: the chart is drawn at WIDTH for it,
 * whatever its width on the page, and always in the light colours,
 * whatever the visitor's device setting, so it suits a white page or slide.
 *
 * The page marks each button (site/_chart_tools.html):
 *   <button data-png="level"                 the file name: global-warming-index-level.png
 *           data-png-title="Level of warming" data-png-units="°C relative to 1850–1900"
 *           data-png-legend="#level-legend"   where to find the legend (optional)
 *           data-png-source="Source: …" data-png-credit="globalwarmingindex.org · …"
 *           data-png-logo="static/img/eci-oxford-mark.png">
 * inside the chart's <figure>, which holds the chart (.chart-scroll).
 *
 * How the image is made: the chart's SVG is copied with every colour and
 * line style written onto it (an SVG drawn as an image can't see the
 * page's CSS), and drawn onto a canvas at SCALE times the size, for sharpness.
 * Its text is drawn separately, by the canvas, because an SVG drawn as an
 * image can't use the page's web fonts either. The canvas then becomes
 * the PNG.
 */

import { drawnAt } from "./chart-kit.js";

const WIDTH = 960;        // px: the chart's width in the image, on every screen (about its width on a laptop)
const SCALE = 3;          // image pixels per px: 3 × (960 + margins) ≈ 3000 pixels wide
const PAD = 28;           // px: the margin around everything
const LOGO_HEIGHT = 32;   // px
const SVG_NS = "http://www.w3.org/2000/svg";

const svgUrl = (markup) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;

// The styles copied onto each element of the chart's SVG
const PAINT = [
  "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity",
  "stroke-dasharray", "stroke-dashoffset", "stroke-linecap", "stroke-linejoin",
  "opacity", "shape-rendering",
];

/** Make every [data-png] button on the page save its chart. */
export function bindPngButtons() {
  for (const button of document.querySelectorAll("[data-png]")) {
    button.addEventListener("click", () => {
      savePng(button).catch((error) => console.error("Couldn't save the chart as a PNG:", error));
    });
  }
}

// ---------------------------------------------------------------------------
// Reading the chart (in the light colours)
// ---------------------------------------------------------------------------

/** The light-mode colour tokens: the custom properties set on :root outside any @media. */
function lightTokens() {
  const tokens = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }   // another site's sheet (the fonts): not ours
    for (const rule of rules) {
      if (rule.selectorText !== ":root") continue;     // (dark mode's are inside @media, so skipped)
      for (const name of rule.style) {
        if (name.startsWith("--")) tokens.push([name, rule.style.getPropertyValue(name)]);
      }
    }
  }
  return tokens;
}

/**
 * Run read() with the page briefly in its light colours, and return what
 * it returns. It all happens before the screen next updates, so nothing
 * shows. Transitions are off meanwhile (.png-capture, components.css), so
 * colours read are the light ones, not part-way there.
 */
function inLightColours(read) {
  const root = document.documentElement;
  const style = root.getAttribute("style");
  root.classList.add("png-capture");
  for (const [name, value] of lightTokens()) root.style.setProperty(name, value);
  root.style.colorScheme = "light";
  try {
    return read();
  } finally {
    if (style === null) root.removeAttribute("style");
    else root.setAttribute("style", style);
    document.body.getBoundingClientRect();   // apply the page's own colours, still without transitions
    root.classList.remove("png-capture");
  }
}

/** An image (data URL) of an SVG element as drawn now, without its text, at SCALE. */
function svgImage(svg) {
  const width = Number(svg.getAttribute("width"));
  const height = Number(svg.getAttribute("height"));
  const copy = svg.cloneNode(true);
  const originals = [svg, ...svg.querySelectorAll("*")];
  const copies = [copy, ...copy.querySelectorAll("*")];
  originals.forEach((element, i) => {
    const style = getComputedStyle(element);
    const scaledAway = style.transform.startsWith("matrix(0, 0, 0, 0");   // e.g. the hover dots, at scale(0)
    const hidden = !element.closest("defs") &&   // (patterns are never drawn themselves, but are used)
      (style.display === "none" || scaledAway);
    if (element.tagName === "text" || hidden) {
      copies[i].remove();   // text: drawn by the canvas (see drawText)
      return;
    }
    copies[i].removeAttribute("class");
    copies[i].setAttribute("style", PAINT.map((name) => `${name}:${style.getPropertyValue(name)}`).join(";"));
  });
  copy.setAttribute("xmlns", SVG_NS);
  copy.setAttribute("viewBox", `0 0 ${width} ${height}`);
  copy.setAttribute("width", width * SCALE);
  copy.setAttribute("height", height * SCALE);
  return { url: svgUrl(new XMLSerializer().serializeToString(copy)), width, height };
}

/** How each piece of text in the chart is drawn: [{text, x, y, font, fill, halo, alpha}]. */
function chartText(container) {
  const texts = [];
  // (svg.chart: the chart, and the layer holding its y labels when it is too wide to fit)
  for (const text of container.querySelectorAll("svg.chart text")) {
    if (!text.textContent || !text.checkVisibility()) continue;
    const style = getComputedStyle(text);
    let alpha = Number(style.fillOpacity);
    for (let e = text; e instanceof SVGElement; e = e.parentElement) alpha *= Number(getComputedStyle(e).opacity);
    if (alpha === 0) continue;
    // Where its first letter sits on the baseline, in the coordinates of its SVG
    const start = text.getStartPositionOfChar(0).matrixTransform(text.getCTM());
    texts.push({
      text: text.textContent,
      x: start.x,
      y: start.y,
      font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
      fill: style.fill,
      halo: style.stroke !== "none" ? { color: style.stroke, width: parseFloat(style.strokeWidth) } : null,
      alpha,
    });
  }
  return texts;
}

/** The legend's entries for the series shown: [{label, symbol}]. */
function legendEntries(legend) {
  const entries = [];
  for (const name of legend.querySelectorAll(".legend-name, .picker-name, .chip-name")) {
    const row = name.closest(".legend-row, .picker-row, .chip");
    const box = row.querySelector('input[type="checkbox"]');
    if (box && !box.checked) continue;   // switched off: not on the chart
    const symbol = row.querySelector(".legend-symbol");
    entries.push({ label: name.textContent.trim(), symbol: symbol ? svgImage(symbol) : swatchImage(row.querySelector(".chip-swatch")) });
  }
  return entries;
}

/** An image of a chip's swatch (an HTML box), as an SVG rectangle. */
function swatchImage(swatch) {
  const style = getComputedStyle(swatch);
  const { width, height } = swatch.getBoundingClientRect();
  const markup = `<svg xmlns="${SVG_NS}" width="${width * SCALE}" height="${height * SCALE}" viewBox="0 0 ${width} ${height}">`
    + `<rect width="${width}" height="${height}" rx="${parseFloat(style.borderRadius) || 0}" style="fill:${style.backgroundColor};opacity:${style.opacity}"/></svg>`;
  return { url: svgUrl(markup), width, height };
}

// ---------------------------------------------------------------------------
// Drawing the image
// ---------------------------------------------------------------------------

const loadImage = (url) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`Couldn't load ${url.slice(0, 80)}`));
  image.src = url;
});

/** Split text into lines no wider than width (px), at spaces. */
function wrap(context, text, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (line && context.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Draw the chart's text, at its place in the chart (drawn at left, top). */
function drawText(context, texts, left, top) {
  for (const { text, x, y, font, fill, halo, alpha } of texts) {
    context.font = font;
    context.globalAlpha = alpha;
    if (halo) {
      context.strokeStyle = halo.color;
      context.lineWidth = halo.width;
      context.lineJoin = "round";
      context.strokeText(text, left + x, top + y);
    }
    context.fillStyle = fill;
    context.fillText(text, left + x, top + y);
  }
  context.globalAlpha = 1;
}

/** The title, then the units after it on the same line (or below, if too long). Returns the y below. */
function drawTitle(context, { title, units }, { font, color, width }, y) {
  context.fillStyle = color.ink;
  context.font = font.title;
  y += 22;
  context.fillText(title, PAD, y);
  let x = PAD + context.measureText(`${title} `).width;
  context.fillStyle = color.muted;
  context.font = font.units;
  if (x + context.measureText(units).width > PAD + width) {
    x = PAD;
    y += 20;
  }
  context.fillText(units, x, y);
  return y + 16;
}

/** The legend: each entry's symbol and name, in rows as wide as fit. Returns the y below. */
function drawLegend(context, entries, symbols, { font, color, width }, y) {
  if (!entries.length) return y;
  context.font = font.legend;
  context.fillStyle = color.ink;
  let x = PAD;
  entries.forEach(({ label, symbol }, i) => {
    const entryWidth = symbol.width + 8 + context.measureText(label).width;
    if (x > PAD && x + entryWidth > PAD + width) {   // a new row
      x = PAD;
      y += 24;
    }
    context.drawImage(symbols[i], x, y + 9 - symbol.height / 2, symbol.width, symbol.height);
    context.fillText(label, x + symbol.width + 8, y + 14);
    x += entryWidth + 24;
  });
  return y + 26;
}

/** A rule, the source and credit lines, and the logo at the right. Returns the y below. */
function drawFooter(context, { source, credit }, logo, { font, color, width }, y) {
  y += 8;
  context.fillStyle = color.rule;
  context.fillRect(PAD, y, width, 1);
  y += 14;
  const logoWidth = (logo.naturalWidth / logo.naturalHeight) * LOGO_HEIGHT;
  context.drawImage(logo, PAD + width - logoWidth, y, logoWidth, LOGO_HEIGHT);
  context.font = font.footer;
  context.fillStyle = color.muted;
  const textWidth = width - logoWidth - 24;
  // (a line too long to fit breaks first at its " · ")
  const lines = [source, credit]
    .flatMap((text) => (context.measureText(text).width > textWidth ? text.split(" · ") : [text]))
    .flatMap((text) => wrap(context, text, textWidth));
  lines.forEach((line, i) => context.fillText(line, PAD, y + 12 + i * 16));
  return y + Math.max(lines.length * 16, LOGO_HEIGHT);
}

/** Save the chart of a [data-png] button as a PNG file (see the top of this file). */
async function savePng(button) {
  const container = button.closest("figure").querySelector(".chart-scroll");
  const svg = container.querySelector(":scope > svg.chart");
  if (!svg || !svg.hasChildNodes()) return;   // not drawn yet (its data is still loading)
  const { png, pngTitle, pngUnits, pngLegend, pngSource, pngCredit, pngLogo } = button.dataset;

  // Everything read from the page, in the light colours, with the chart
  // drawn at WIDTH
  const page = inLightColours(() => drawnAt(container, WIDTH, ({ margin }) => {
    const root = getComputedStyle(document.documentElement);
    const token = (name) => root.getPropertyValue(name).trim();
    return {
      chart: svgImage(svg),
      texts: chartText(container),
      plotRight: WIDTH - margin.right,   // where the plot ends, in the chart
      legend: pngLegend ? legendEntries(document.querySelector(pngLegend)) : [],
      color: { bg: token("--bg"), ink: token("--ink"), muted: token("--muted"), rule: token("--rule") },
      font: { display: token("--font-display"), body: token("--font-body"), mono: token("--font-mono") },
    };
  }));
  const { chart } = page;
  const style = {
    color: page.color,
    font: {   // title and units as .explorer-chart-title (components.css), the title a little larger
      title: `500 22px ${page.font.display}`,
      units: `400 14px ${page.font.body}`,
      legend: `400 13px ${page.font.body}`,
      footer: `400 12px ${page.font.mono}`,
    },
    // Everything but the chart itself (whose labels at the right reach
    // beyond its plot) ends where the plot does: this far from PAD
    width: page.plotRight,
  };
  const [chartImage, logo, symbols] = await Promise.all([
    loadImage(chart.url),
    loadImage(pngLogo),
    Promise.all(page.legend.map(({ symbol }) => loadImage(symbol.url))),
    ...[...Object.values(style.font), ...page.texts.map(({ font }) => font)].map((font) => document.fonts.load(font)),
  ]);

  // Draw onto a canvas taller than needed (the legend's rows aren't known
  // until drawn), then keep just the part used
  const canvas = document.createElement("canvas");
  canvas.width = (chart.width + 2 * PAD) * SCALE;
  canvas.height = (chart.height + 1000) * SCALE;
  const context = canvas.getContext("2d");
  context.scale(SCALE, SCALE);
  context.fillStyle = style.color.bg;
  context.fillRect(0, 0, canvas.width, canvas.height);

  let y = drawTitle(context, { title: pngTitle, units: pngUnits }, style, PAD);
  context.drawImage(chartImage, PAD, y, chart.width, chart.height);
  drawText(context, page.texts, PAD, y);
  y = drawLegend(context, page.legend, symbols, style, y + chart.height + 12);
  y = drawFooter(context, { source: pngSource, credit: pngCredit }, logo, style, y) + PAD;

  const image = document.createElement("canvas");
  image.width = canvas.width;
  image.height = y * SCALE;
  image.getContext("2d").drawImage(canvas, 0, 0);
  image.toBlob((blob) => {
    if (!blob) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `global-warming-index-${png}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);   // once the download has started
  }, "image/png");
}
