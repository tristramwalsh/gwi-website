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

A misspelt or missing variable stops the build with an error (StrictUndefined)
instead of quietly leaving a blank on the page.
"""

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape


def render_pages(site_dir, out_dir, context):
    """Render every page in site_dir (site/*.html, except _*.html) into out_dir."""
    env = Environment(
        loader=FileSystemLoader(site_dir),
        autoescape=select_autoescape(),   # escape <, & etc. in values, as HTML needs
        undefined=StrictUndefined,
        trim_blocks=True,                 # keep the generated HTML tidy
        lstrip_blocks=True,
    )
    for page in sorted(site_dir.glob("*.html")):
        if page.name.startswith("_"):
            continue
        source = f"{site_dir.name}/{page.name}"
        html = env.get_template(page.name).render(context, source=source)
        (out_dir / page.name).write_text(html, encoding="utf-8")
