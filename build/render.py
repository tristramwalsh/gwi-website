"""Render the website's pages from Jinja templates.

site/ mirrors the built site: every site/<name>.html becomes public/<name>.html
with its {{ ... }} gaps filled in. Files whose names start with "_" (such as
site/_base.html, the frame every page shares) are building blocks used by the
pages, not pages themselves, so they are not written out.

Templates see these variables (passed in by build.py):
  site       site.toml
  datasets   data/datasets.toml
  site_data  the contents of public/data/site_data.json (see outputs.site_data)
  source     the template's own path, e.g. "site/methods.html"
  page       the page's name, e.g. "methods"
and anything else build.py adds (e.g. website_updated), plus:
  build_date        the date the site was built, e.g. "2026-12-01"
  live_value(...)   a live counter's value when the site was built (see below)

Filters: {{ "2026-12-01" | long_date }} gives "1 December 2026";
         {{ -0.384 | fixed(2) }} gives "−0.38" (as fixed() in format.js);
         {{ 5.27 | countdown }} gives "5y 98d 14h 31m 12s" (as countdown() in format.js).

A misspelt or missing variable stops the build with an error (StrictUndefined)
instead of quietly leaving a blank on the page.
"""

from datetime import date, datetime, timezone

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


# Live counters: the page's JavaScript (static/js/lib/live.js) updates them
# every frame. The HTML carries their value at the time of the build, so the
# numbers are there for search engines and before (or without) JavaScript.
BUILD_TIME = datetime.now(timezone.utc)
SECONDS_PER_YEAR = 365.25 * 24 * 3600   # as in live.js


def live_value(series, basis_time):
    """level + rate_per_year × years from basis_time to the build (as liveValue() in live.js)."""
    years = (BUILD_TIME - datetime.fromisoformat(basis_time)).total_seconds() / SECONDS_PER_YEAR
    return series["level"] + series["rate_per_year"] * years


def countdown(years):
    """ A number of years as "5y 98d 14h 31m 12s" (years of 365.25 days, as in format.js)."""
    left = max(0, int(years * SECONDS_PER_YEAR))
    whole_years = int(left // SECONDS_PER_YEAR)
    left -= int(whole_years * SECONDS_PER_YEAR)
    days, left = divmod(left, 86400)
    hours, left = divmod(left, 3600)
    minutes, seconds = divmod(left, 60)
    return f"{whole_years}y {days}d {hours:02}h {minutes:02}m {seconds:02}s"


def render_pages(site_dir, out_dir, context):
    """Render every page in site_dir (site/*.html, except _*.html) into out_dir."""
    env = Environment(
        loader=FileSystemLoader(site_dir),
        autoescape=select_autoescape(),   # escape <, & etc. in values, as HTML needs
        undefined=StrictUndefined,
        trim_blocks=True,                 # keep the generated HTML tidy
        lstrip_blocks=True,
    )
    env.filters["long_date"] = long_date
    env.filters["fixed"] = fixed
    env.filters["countdown"] = countdown
    env.globals["live_value"] = live_value
    env.globals["build_date"] = BUILD_TIME.date().isoformat()
    for page in sorted(site_dir.glob("*.html")):
        if page.name.startswith("_"):
            continue
        source = f"{site_dir.name}/{page.name}"
        html = env.get_template(page.name).render(context, source=source, page=page.stem)
        (out_dir / page.name).write_text(html, encoding="utf-8")
