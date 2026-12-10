# Global Warming Index website

The source of [globalwarmingindex.org](https://globalwarmingindex.org): the
level and rate of human-induced global warming, updated each year from the
Global Warming Index (GWI) data, run at the Environmental Change Institute,
University of Oxford.

This file is an overview for maintainers: how the site is built, how to update it each year, and how to change its text, appearance, and charts.

## How the site is built

The site works somewhat like a LaTeX document; `site/` holds the source (like a `.tex` file), and `public/` holds the result (like the compiled PDF):

```
site/methods.html   ──  python build.py  ──►   public/methods.html
   (template)            (fills the gaps)         (finished page)
```

- **Pages in `site/` are the source templates.** They are ordinary HTML with gaps, written `{{ … }}`, which are filled in from the data in `data/` and the settings in `site.toml`. These values are filled in when the website is built, using the Python package Jinja2. For example, `{{ site_data.year }}` becomes the latest year in the data. Files whose names start with `_` (`_base.html`, `_header.html`, `_footer.html`, …) are shared parts that all pages include; this file structure is used so that the website's header and footer are written only once.
- **Pages in `public/` are generated, by `build.py`, and should never be directly edited.** The build deletes `public/` and rebuilds it from scratch on every build, and git ignores it. Every page in it starts with a comment naming the file in `site/` it came from.
- **After making any change** to `site/`, `data/`, or `site.toml`, run `python build.py` before previewing the site changes.

### Why template HTML is used rather than plain HTML

- **The build automatically writes real data values directly into the HTML.** This means that search engines, AI tools, link previews and visitors all see the real values, without needing JavaScript.
- **Updating all the values and charts only requires new data files.** Every number and date on the site is pulled from the files in `data/`, so swapping the data files updates the whole site. No data values are typed into the pages by hand, which is massively less tedious to maintain!
- **The header and footer are written once.** This limits duplicate code and maintenance.
- **A build step is needed anyway:** the build writes the data file the charts read (`site_data.json`), the downloads and the live-counter API, so it is efficient to piggyback on this step to fill in the page templates.

### What the build does

`build.py` runs these steps, each in its own file under `build/`:

1. **`load.py`** reads every input: the data files, `data/datasets.toml`, `site.toml`, and `citations.bib`.
2. **`checks.py`** checks them, and stops with a clear message if, for example, the files end in different years, or a citation is missing.
3. **`derive.py`** works out the few quantities the site calculates itself (for example the live counters' starting values, and the simple equation fit on the Methods page).
4. **`outputs.py`** writes `public/data/` (the downloads, `site_data.json`, `citation.bib`, `metadata.json`) and `public/api/current.json`.
5. **`render.py`** fills in the page templates.
6. The CSS, JavaScript and images in `site/static/` are copied across unchanged.

## Getting started

You need Python 3.12, the version both hosting services build with (any version from 3.11 should work, but 3.12 is the one that is tested). The packages, with every version pinned, are listed in `requirements.txt`. Set up an environment once, in either of these two ways.

**With conda or mamba** (common in science; use `mamba` in place of `conda` if you have it):

```bash
conda create -n gwi-website python=3.12 pip
conda activate gwi-website
pip install -r requirements.txt
```

The packages are installed with pip, not conda, so that you get exactly the versions in `requirements.txt`, the same as the hosting services.

**With Python's built-in virtual environments:**

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Activate the environment (`conda activate gwi-website` or `source .venv/bin/activate`) each time you open a new terminal.

Then, each time you change something:

```bash
python build.py
```

To preview the site, serve `public/` locally, for example with VS Code's Live Preview extension pointed at `public/`, or with:

```bash
python -m http.server --directory public 8000
```

and open <http://localhost:8000>. The preview reloads changed files but doesn't run the build, so rebuild after each change.

The hosting services run the build themselves when a branch is pushed (see [Deployment](#deployment)), so `public/` is never uploaded by hand; running `build.py` locally is only for previewing changes before pushing.

## Where things are

| Path | What it is |
|---|---|
| `site/*.html` | The pages: Home (`index.html`), `explorer.html`, `methods.html` and `data.html`, plus the embeddable counters (`embed-*.html`) and `404.html` |
| `site/_*.html` | Shared parts: page frame, header, footer, legends, citations, chart buttons, and the release wording (`_release.html`) |
| `site/static/css/` | `tokens.css` (the "brand" aesthetic), `base.css` (text and layout), `components.css` (everything else) |
| `site/static/js/charts/` | One file per chart |
| `site/static/js/lib/` | Shared JavaScript: the chart toolkit, data loading, number formatting, live counters |
| `site/static/js/pages/` | One file per page, which starts its charts and interactions |
| `site/static/img/` | Logo, favicons and the image (link preview) shown when the site is shared |
| `site/static/vendor/` | Third-party code, pinned: the charting library d3 and its licence |
| `data/` | Every dataset the site uses, and `datasets.toml`, which describes them. See [`data/README.md`](data/README.md) |
| `site.toml` | Long-lived settings: site name and address, contact page, component names, scientific constants, and which papers to cite with the downloads |
| `citations.bib` | Every reference the site cites, exported from a reference manager |
| `build.py`, `build/` | The build |
| `requirements.txt` | The Python packages, every version pinned |
| `.github/workflows/deploy.yml`, `vercel.json` | Deployment (see below) |

## How to update the website data each year

Follow the step-by-step procedure in
[`data/README.md`](data/README.md#updating-the-data). In short:
1. copy the new GWI release's files into `data/` under their short names,
2. update the emissions if a new Global Carbon Budget is out (if not, the website automatically extrapolates to fill missing data years, to account for the fact that the GCB is only released in November a year after their last data year),
3. update `data/datasets.toml` (the release's name, tag and date, and its assessment data) and `citations.bib` by hand,
4. rebuild and check,
5. push the changes to the `development` branch and double check the hosted dev site works as expected, and
6. merge into `live` and push to GitHub, which rebuilds and deploys the live production site.

No page, CSS or JavaScript should need changing: if the build passes, every number on the site has updated.

## How to change the text

The text of each page is in its template in `site/`. Edit the words freely,
but keep the `{{ … }}` gaps: never replace one with the number it currently
shows, or that number will stop updating. A value the text needs that isn't
available yet belongs in `data/datasets.toml` (if it changes with each data
release) or `site.toml` (if it doesn't), and never typed into the page.

In-text citations are written `{{ cite("Key") }}`, where `Key` is the entry's
key in `citations.bib`. The citation and its full reference are generated
from the BibTeX entry.

## How to change the "brand" aesthetic

Everything about the look is set in one file,
**`site/static/css/tokens.css`**: every colour, font, and size, for both light
and dark mode. The rest of the CSS and the chart code refer to these names
(`var(--ink)`, `var(--c-human)`, …), never to raw colours, so a change there
applies everywhere.

- **Colours of the data:** each component has one colour
  (`--c-component-…`), used on Home and in the Explorer alike. Groups
  (greenhouse gases, other human forcings, natural) have darker group
  colours (`--c-…-group`). The comments in `tokens.css` explain the
  scheme.
- **Highlight tints:** one number, `--highlight-hue`, sets the hue of every
  highlight (the "GWI" tag, the highlighted row, link hover).
- **Dark mode** follows the visitor's device setting. Its colours are in the
  `prefers-color-scheme: dark` block near the end of `tokens.css`.
- **Fonts:** Inter, Inter Tight and IBM Plex Mono, self-hosted in `site/static/fonts/` and declared in `site/static/css/fonts.css`. Their roles are `--font-body`, `--font-display` and `--font-mono` in `tokens.css`.
- **Logo and images:** `site/static/img/` (the organisation's logo, the
  favicons, and `share.png`, the preview image for social media).
- **Site name, address and organisation:** `[site]` and `[organisation]` in
  `site.toml`.

## How to edit a chart

Each chart is one file in `site/static/js/charts/` (for example `level.js`
for Home's level-of-warming chart). Each is built from the shared helpers in
`site/static/js/lib/chart-kit.js` (axes, lines, uncertainty bands, the
crosshair), whose opening comment shows how a chart is put together.

- **Data:** charts read `public/data/site_data.json`, which the build writes
  (`build/outputs.py`) from the files in `data/`. If a chart needs a new
  series, add it there.
- **Colours:** charts take their colours from `tokens.css` (for example
  `"var(--c-human)"`), so they follow the brand and dark mode.
- **Legends** are in the page templates, built with the macros in
  `site/_legend.html`. Their checkboxes show and hide the matching series.
- **Text around a chart** (title, caption, source line) is in the page
  template, next to the chart's container.

## Settings and references

- **`data/datasets.toml`** changes with every data release: the release (name,
  tag and date), the assessment its data comes from, dataset names and
  versions, ensemble sizes.
- **`site.toml`** rarely changes: the site's address, contact page,
  component names, scientific constants (for example the IPCC values in the
  Methods back-of-the-envelope and carbon budget sections), and which
  references go with the downloads. Its comments explain each setting.
- **`citations.bib`** is exported from a reference manager. Delete any
  `local-url` or `file` lines (local paths on your computer) before
  committing; the build stops if it finds one.

No personal details (email addresses, phone numbers, logins) go in any
committed file. The contact link points to a web page instead.

## Deployment

| Branch | Deploys to | How |
|---|---|---|
| `live` | [globalwarmingindex.org](https://globalwarmingindex.org) | GitHub Pages, built by `.github/workflows/deploy.yml` |
| `development` | dev.globalwarmingindex.org | Vercel, built as set in `vercel.json` |

Pushing to a branch deploys it. Both build with `python build.py` on Python
3.12. Only the live site's build sets `GWI_ENV=production`, which turns on
analytics and lets search engines index the pages. Every other build (the
dev site, previews, your computer) is a dev build: hidden from search
engines, with analytics off.

## Analytics

Visits and downloads are counted with [GoatCounter](https://www.goatcounter.com),
which uses no cookies and collects no personal data. It runs only on the
live site (`site/static/js/analytics.js`, site code in `site.toml`
`[analytics]`). Clicks are counted with a `data-goatcounter-click` attribute,
such as `download-gwi-zip` or `copy-citation-…`. **Never rename these events
or add a year or version to them**, or the counts stop running on from year
to year.

## Design principles

The site is meant to keep working for years with essentially no maintenance
needed beyond the annual data update, while still making it easy for the
website to be extended and improved in line with the continuing evolution of
the GWI methodology, code, and data.
It is designed to be robust, and easy for scientists and coding agents to read
and change. To that end, the site uses only a few stable, well-supported tools,
with every version pinned.

The site uses plain JavaScript, CSS and HTML, with no front-end framework,
and is written in relatively simple, commented code that fellow scientists can
read and understand without being web developers! Please try to keep it that way!
