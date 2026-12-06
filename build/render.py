"""Render the website's pages from Jinja templates.

site/ mirrors the built site: every site/<name>.html becomes public/<name>.html
with its {{ ... }} gaps filled in (and likewise site/sitemap.xml and
site/robots.txt). Files whose names start with "_" (such as
site/_base.html, the frame every page shares) are building blocks used by the
pages, not pages themselves, so they are not written out. Each old address in
site.toml [redirects] gets a redirect page made from site/_redirect.html.

Templates see these variables (passed in by build.py):
  site       site.toml
  datasets   data/datasets.toml
  citations  citations.bib, BibTeX key -> reference (see load.read_citations)
  site_data  the contents of public/data/site_data.json (see outputs.site_data)
  downloads  the contents of public/data/metadata.json (see outputs.metadata)
  source     the template's own path, e.g. "site/methods.html"
  page       the page's name, e.g. "methods"
  pages      the names of the pages people visit, Home first, e.g. ["index", "data", ...]
             (every page except those in NOT_LISTED; listed in sitemap.xml)
and anything else build.py adds (e.g. website_updated), plus:
  build_date          the date the site was built, e.g. "2026-12-01"
  live_value(...)     a live counter's value when the site was built (see below)
  years_until(...)    years from the build until a counter reaches a target
  year_after_build(n) the calendar year n years after the build
  bar_axis(values)    the ends of a bar chart's axis (Home §03)
  tree_rows(tree)     a tree's rows in order, with their rails (Home §03)

Filters, each matching the function of the same name in static/js/lib/format.js:
  {{ "2026-12-01" | long_date }}   "1 December 2026"
  {{ -0.384 | fixed(2) }}          "−0.38"  (a true minus sign)
  {{ 0.063 | signed(2) }}          "+0.06"  (where values of both signs sit together)
  {{ 2849976199440.4 | grouped }}  "2,849,976,199,440"
  {{ 5.27 | countdown }}           "5y 98d 14h 49m 12s"
and two used only at build time:
  {{ citations["Leach.2021"] | author_year }}   "Leach et al., 2021"  (a citations.bib entry)
  {{ 321306 | file_size }}                      "321 KB"  (a download's size)

A misspelt or missing variable stops the build with an error (StrictUndefined)
instead of quietly leaving a blank on the page.
"""

import math
from datetime import date, datetime, timedelta, timezone

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape


def long_date(iso):
    """ "2026-12-01" -> "1 December 2026" (dates are written this way on the site)."""
    d = date.fromisoformat(str(iso))
    return f"{d.day} {d:%B %Y}"


def fixed(value, decimals):
    """ 1.3291 -> "1.33"; -0.384 -> "−0.38" (a true minus sign, as on the site)."""
    text = f"{abs(value):.{decimals}f}"
    negative = value < 0 and float(text) != 0   # no "−0.00"
    return ("\u2212" if negative else "") + text


def signed(value, decimals):
    """ As fixed(), but positive values get a "+": 0.063 -> "+0.06"."""
    text = fixed(value, decimals)
    return text if text.startswith("\u2212") or float(text) == 0 else "+" + text


def grouped(value):
    """ A whole number with thousands separators: 2849976199440.4 -> "2,849,976,199,440"."""
    return f"{round(value):,}".replace("-", "\u2212")


# Live counters: the page's JavaScript (static/js/lib/live.js) updates them
# every frame. The HTML carries their value at the time of the build, so the
# numbers are there for search engines and before (or without) JavaScript.
BUILD_TIME = datetime.now(timezone.utc)
SECONDS_PER_YEAR = 365.25 * 24 * 3600   # as in live.js


def live_value(series, basis_time):
    """level + rate_per_year × years from basis_time to the build (as liveValue() in live.js)."""
    years = (BUILD_TIME - datetime.fromisoformat(basis_time)).total_seconds() / SECONDS_PER_YEAR
    return series["level"] + series["rate_per_year"] * years


def years_until(target, series, basis_time):
    """Years from the build until series reaches target at its current rate;
    zero if already reached or not rising (as yearsUntil() in live.js)."""
    remaining = target - live_value(series, basis_time)
    if remaining <= 0 or series["rate_per_year"] <= 0:
        return 0
    return remaining / series["rate_per_year"]


def year_after_build(years):
    """The calendar year `years` after the build, e.g. when 1.5 °C is reached."""
    return (BUILD_TIME + timedelta(seconds=years * SECONDS_PER_YEAR)).year


# Home §03 bar charts (HTML tables written by the build)

def bar_axis(values, step=0.5):
    """(low, high) of a bar chart's axis: zero and every value, out to whole
    multiples of step, e.g. [-0.36, 1.33] gives (-0.5, 1.5)."""
    low, high = min(0, *values), max(0, *values)
    return math.floor(low / step) * step, math.ceil(high / step) * step


def tree_rows(node, rails=(), last=True, depth=0):
    """Every row of a tree, in display order (each node, then its children).

    A node is a dict with "values" (by percentile, one value per year) and
    optionally "children" (a list of nodes). Each row is a dict:
      node        the node itself
      low, mid, high   its latest 5th, 50th and 95th percentiles
      depth       0 for the root, 1 for its children, ...
      last        true if it is the last of its parent's children
      rails       for each level between the root and its parent: true if
                  a tree line runs down past the row at that level (rows
                  follow at that level), so the page can draw ├, └ and │
    """
    values = node["values"]
    rows = [{"node": node, "low": values["5"][-1], "mid": values["50"][-1],
             "high": values["95"][-1], "depth": depth, "last": last, "rails": list(rails)}]
    children = node.get("children", [])
    # The root has no line of its own, so its children's rails start empty
    child_rails = [*rails, not last] if depth > 0 else []
    for i, child in enumerate(children):
        rows += tree_rows(child, child_rails, i == len(children) - 1, depth + 1)
    return rows


def countdown(years):
    """ A number of years as "5y 98d 14h 31m 12s" (years of 365.25 days, as in format.js)."""
    left = max(0, int(years * SECONDS_PER_YEAR))
    whole_years = int(left // SECONDS_PER_YEAR)
    left -= int(whole_years * SECONDS_PER_YEAR)
    days, left = divmod(left, 86400)
    hours, left = divmod(left, 3600)
    minutes, seconds = divmod(left, 60)
    return f"{whole_years}y {days}d {hours:02}h {minutes:02}m {seconds:02}s"


def file_size(size):
    """ 321306 -> "321 KB"; 1534000 -> "1.5 MB" (sizes in bytes, 1 KB = 1000 bytes)."""
    if size < 1e6:
        return f"{max(1, round(size / 1e3))} KB"
    return f"{size / 1e6:.1f} MB"


def author_year(reference):
    """Short in-text citation of a reference: "Leach et al., 2021".

    One author gives "Smith, 2021", two give "Smith & Jones, 2021" and three
    or more "Smith et al., 2021". Authors are written "Family, Given" in
    citations.bib, so the family name is everything before the comma. An
    entry with no year (e.g. a Zenodo concept DOI, covering every version)
    gives the names alone: "Walsh".
    """
    families = [name.split(",")[0].strip() for name in reference["authors"]]
    if len(families) > 2:
        names = families[0] + " et al."
    else:
        names = " & ".join(families)
    return f"{names}, {reference['year']}" if "year" in reference else names


# Pages left out of `pages` (and so the sitemap): not useful as search results
NOT_LISTED = {"404", "embed-level", "embed-countdown"}   # embed…: live counters other sites show in an iframe


def render_pages(site_dir, out_dir, context):
    """Render every page in site_dir (site/*.html, except _*.html), the
    sitemap and robots.txt, and the redirect pages, into out_dir."""
    env = Environment(
        loader=FileSystemLoader(site_dir),
        autoescape=select_autoescape(),   # escape <, & etc. in values, as HTML needs
        undefined=StrictUndefined,
        trim_blocks=True,                 # keep the generated HTML tidy
        lstrip_blocks=True,
    )
    env.filters["long_date"] = long_date
    env.filters["fixed"] = fixed
    env.filters["signed"] = signed
    env.filters["grouped"] = grouped
    env.filters["countdown"] = countdown
    env.filters["author_year"] = author_year
    env.filters["file_size"] = file_size
    env.globals["live_value"] = live_value
    env.globals["years_until"] = years_until
    env.globals["year_after_build"] = year_after_build
    env.globals["bar_axis"] = bar_axis
    env.globals["tree_rows"] = tree_rows
    env.globals["build_date"] = BUILD_TIME.date().isoformat()
    pages = sorted(p for p in site_dir.glob("*.html") if not p.name.startswith("_"))
    env.globals["pages"] = sorted((p.stem for p in pages if p.stem not in NOT_LISTED),
                                  key=lambda name: name != "index")   # Home first
    for page in [*pages, site_dir / "sitemap.xml", site_dir / "robots.txt"]:
        source = f"{site_dir.name}/{page.name}"
        html = env.get_template(page.name).render(context, source=source, page=page.stem)
        (out_dir / page.name).write_text(html, encoding="utf-8")
    # Old addresses: a page at each that sends visitors on to its new home
    # (not in the sitemap, which lists only the pages themselves)
    redirect = env.get_template("_redirect.html")
    for old, target in context["site"]["redirects"].items():
        html = redirect.render(context, source=f"{site_dir.name}/_redirect.html",
                               page=old.removesuffix(".html"), target=target)
        (out_dir / old).write_text(html, encoding="utf-8")
