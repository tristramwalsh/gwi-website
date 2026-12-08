"""Build the Global Warming Index website into public/.

    python build.py

Steps:
  1. read every input (data/, site.toml, citations.bib)       build/load.py
  2. check them, stopping on any problem                      build/checks.py
  3. write the data files the site serves and downloads       build/outputs.py
  4. render the pages from the templates in site/             build/render.py
  5. copy site/static/ (CSS, JavaScript, images) as it is

site/ is the source and public/ is the result: site/methods.html becomes
public/methods.html with its gaps filled in from the data.

Since public/ is deleted and rebuilt from scratch every time, you must never
edit files in it; instead, you should edit:
- site/ (pages)
- data/ (data)
- site.toml (settings)
and then rebuild using build.py.

To preview locally, point VS Code's Live Preview extension at public/ and
rebuild after changing templates or data.
"""

import os
import shutil
import subprocess
from datetime import date

from build.checks import run_checks
from build.load import ROOT, load_inputs
from build.outputs import write_outputs
from build.render import render_pages

DATA_DIR = ROOT / "data"     # input data
SITE_DIR = ROOT / "site"     # page templates and static files
OUT_DIR = ROOT / "public"    # the built site

# Production builds (the live site, built by GitHub Actions) set GWI_ENV=production.
# Every other build (dev site on Vercel, previews, your computer) is a dev build:
# hidden from search engines and with analytics off.
PRODUCTION = os.environ.get("GWI_ENV") == "production"


def last_commit_date(path=None):
    """Date of the latest git commit, "YYYY-MM-DD": of the whole repository
    (shown as "Website last updated"), or of one file, e.g. "site/methods.html"
    (the Methods page's "Last revised").

    Unlike the build date, it only changes when something is actually
    changed. Falls back to today if git isn't available or the file has no
    commits yet.
    """
    command = ["git", "log", "-1", "--format=%cs"] + (["--", path] if path else [])
    try:
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=True)
        return result.stdout.strip() or date.today().isoformat()
    except (OSError, subprocess.CalledProcessError):
        return date.today().isoformat()


def main():
    inputs = load_inputs()
    for warning in run_checks(inputs, ROOT / "citations.bib", PRODUCTION):
        print(f"Warning: {warning}")

    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    shutil.copytree(SITE_DIR / "static", OUT_DIR / "static")

    site_data, downloads = write_outputs(inputs, OUT_DIR, DATA_DIR)

    # The names the page templates can use (see the table in site/_base.html)
    context = {"site": inputs.site, "datasets": inputs.datasets, "citations": inputs.citations,
               "site_data": site_data, "downloads": downloads,
               "website_updated": last_commit_date(), "last_commit_date": last_commit_date,
               "production": PRODUCTION}
    render_pages(SITE_DIR, OUT_DIR, context)
    kind = "production" if PRODUCTION else "dev (noindex, no analytics)"
    print(f"Built the {kind} site in {OUT_DIR.relative_to(ROOT)}/")


if __name__ == "__main__":
    main()
