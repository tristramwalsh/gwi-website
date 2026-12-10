"""Write the files the website serves, other than the HTML pages.

Into the output folder (public/ in the real build):

  data/site_data.json   every number and series the pages' JavaScript needs
  api/current.json      the static "API": live-counter basis and formula
  data/<name>.csv       download copies of the GWI files
  data/GWI_Data.zip     all of those, with README.txt, metadata.json and citation.bib
  data/metadata.json    what each download contains, and where it came from
  data/citation.bib     the references that go with the downloads

site_data.json starts with what the derived values and the first pages
need; each later page commit adds the series it uses (PLAN §9).
"""

import json
import shutil
import textwrap
import zipfile
from datetime import datetime, timezone

from build import derive
from build.load import SUMMARY_FILES
from build.render import author_year

# Download copies, in the order the Data page lists them: download file name ->
# short name of the input (load.SUMMARY_FILES). The names are the ones the old
# site used, so they stay the same. Only the GWI files are offered (decided
# 2026-12-03); the observed files are used by the pages but not offered.
DOWNLOADS = {
    "gwi_timeseries.csv": "gwi_annual",
    "gwi_rates.csv": "gwi_rates",
    "gwi_headlines.csv": "gwi_headlines",
}
ZIP_NAME = "GWI_Data.zip"   # the old site's name for the complete download
# The ensemble percentiles every download file is expected to carry, checked
# by build/checks.py check_percentiles() and written into metadata.json.
PERCENTILES = [5, 17, 50, 83, 95]
# What each file contains is written in site.toml [downloads].

# How the variables in the downloads nest, for README.txt: each is the sum of
# the variables indented below it. Each line is (depth, names, label); a line
# with no label lists the smallest components. The build stops if a download
# has a variable missing from here, or this lists one no download has
# (checks.check_variables), so update this when the components change.
VARIABLES = [
    (0, ["Tot"], "Total forced warming (human-induced plus natural)"),
    (1, ["Ant"], "Human-induced warming: the Global Warming Index"),
    (2, ["GHG"], "Well-mixed greenhouse gases"),
    (3, ["co2", "ch4", "n2o", "halogen"], ""),
    (2, ["OHF"], "Other human forcings"),
    (3, ["o3", "h2o_strat", "aerosol-radiation_interactions",
         "aerosol-cloud_interactions", "bc_snow", "contrails", "land_use"], ""),
    (1, ["Nat"], "Natural forcings"),
    (2, ["solar", "volcanic"], ""),
    (0, ["Res"], "Internal variability: observed warming minus total forced warming"),
]


# -----------------------------------------------------------------------------
# Small helpers
# -----------------------------------------------------------------------------

def rounded(x):
    """Round to 6 significant figures, to keep the JSON small (far finer than any value shown)."""
    return float(f"{x:.6g}")


def iso(time):
    """A UTC datetime as an ISO 8601 string, e.g. "2025-07-02T12:00:00Z"."""
    return time.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# The percentiles the pages show (medians and 5–95% ranges). The download files
# carry them all (PERCENTILES); site_data.json, which every page loads, only
# these, which keeps it about 40% smaller.
SHOWN_PERCENTILES = [5, 50, 95]


def table_json(df):
    """A summary table as {"index": [...], "values": {variable: {percentile: [...]}}},
    with the percentiles the pages show (SHOWN_PERCENTILES)."""
    values = {}
    for variable, percentile in df.columns:
        if percentile not in SHOWN_PERCENTILES:
            continue
        values.setdefault(variable, {})[str(percentile)] = [rounded(v) for v in df[variable, percentile]]
    # Years become plain ints; headline labels stay strings.
    index = [i if isinstance(i, str) else int(i) for i in df.index]
    return {"index": index, "values": values}


def series_json(series):
    """A Series as {"index": [...], "values": [...]}."""
    return {"index": [int(i) for i in series.index], "values": [rounded(v) for v in series]}


def counter_json(basis, unit):
    """A live counter basis (derive.live_trend) for the browser: value = level + rate * years since basis."""
    return {"year": basis["year"], "basis_time": iso(basis["basis_time"]),
            "level": basis["level"], "rate_per_year": basis["rate"], "unit": unit,
            "since": basis["since"]}


# -----------------------------------------------------------------------------
# site_data.json
# -----------------------------------------------------------------------------

def step_through_table(df, gwi, variables):
    """The 5th, 50th and 95th percentiles of variables in df, over the GWI's years."""
    columns = [(variable, p) for variable in variables for p in (5, 50, 95)]
    return df.loc[gwi.index, columns]


def site_data(inputs):
    """Everything the pages' JavaScript needs, as one dict (written as site_data.json)."""
    s = inputs.summaries
    gwi = s["gwi_annual"]
    year = int(gwi.index[-1])
    fit_years = inputs.site["method"]["live_fit_years"]

    warming = derive.live_warming(gwi, s["gwi_rates"])
    emissions = derive.extend_emissions(inputs.emissions, year, fit_years)
    share, decade = derive.share_of_observed(s["gwi_headlines"], s["obs_headlines"], year)
    baseline = inputs.datasets["gwi"]["preindustrial"]   # the years warming is measured from
    estimate = derive.back_of_envelope_estimate(gwi, s["erf"], emissions,
                                                inputs.site["envelope"]["rho"], baseline)

    return {
        "year": year,
        "decade": decade,
        "live": {
            "warming": {
                "year": warming["year"],
                "basis_time": iso(warming["basis_time"]),
                "unit": "°C",
                # series -> percentile -> level and rate, e.g. live.warming.Ant["50"]
                **{name: {str(p): {"level": level, "rate_per_year": rate}
                          for p, (level, rate) in by_percentile.items()}
                   for name, by_percentile in warming.items()
                   if name in ("Ant", "co2", "non_co2")},
            },
            "co2_emissions": counter_json(
                derive.live_trend(inputs.emissions, fit_years), "t CO2"),
            "non_co2_forcing": counter_json(
                derive.live_trend(derive.non_co2_forcing(s["erf"]), fit_years), "W m-2"),
        },
        "share_of_observed": share,
        # Yearly CO2 emissions (tonnes): the latest year's and the highest so far
        "co2_emissions_annual": derive.annual_emissions(inputs.emissions),
        "series": {
            "gwi_annual": table_json(gwi),
            "gwi_rates": table_json(s["gwi_rates"]),
            "obs_annual": table_json(s["obs_annual"]),
            "obs_rates": table_json(s["obs_rates"]),
            # Methods 02 step-through: the forcing (W m-2) and the model-only
            # (prior) warming of each group, over the GWI's years
            "erf": table_json(step_through_table(s["erf"], gwi, ["GHG", "OHF", "Nat"])),
            "priors": table_json(step_through_table(s["priors"], gwi,
                                                    ["GHG", "OHF", "Nat", "Ant", "Tot"])),
        },
        "headlines": {
            "gwi": table_json(s["gwi_headlines"]),
            "obs": table_json(s["obs_headlines"]),
        },
        "groups": {name: series_json(values)
                   for name, values in derive.grouped_components(gwi).items()},
        "back_of_envelope": {
            "kappa_e": estimate["kappa_e"],
            "kappa_f": estimate["kappa_f"],
            "rms": estimate["rms"],
            # the published values; each term is used as its change from its
            # average over the baseline years (see derive.py)
            "terms": {name: series_json(values) for name, values in estimate["terms"].items()},
            "baseline": estimate["baseline"],
            "baseline_years": baseline,
            "forcing_since": int(s["erf"].index[0]),   # ΣF is summed from here
        },
        "step_through_rms": derive.step_through_mismatch(s["priors"], gwi, s["obs_annual"]),
        "scaling_fit": derive.scaling_fit(s["priors"], s["obs_annual"]),
        "natural_fit": derive.scaling_fit(s["priors"], s["obs_annual"], groups=("Nat",)),
    }


# -----------------------------------------------------------------------------
# api/current.json
# -----------------------------------------------------------------------------

def api_current(data, inputs):
    """The static API: enough for anyone to compute today's values themselves.

    Its address (api/current.json) and field names stay fixed, so scripts
    that read it keep working across data updates (fields may be added, but
    never removed). It holds only the index's own figures, human-induced
    warming and its parts, not the Home page's emissions and forcing
    counters, which extend other people's data and could be mistaken for
    their own figures in an embed. It is for showing the figures on other
    websites and apps, so it carries a web-style credit line rather than
    academic references (those are on the Data page).
    """
    gwi = inputs.datasets["gwi"]
    site = inputs.site["site"]
    return {
        "formula": "value = level + rate_per_year * (now - basis_time) in years of 365.25 days",
        "human_induced_warming": data["live"]["warming"],
        "credit": f"{site['name']} ({site['url']})",
        "release": gwi["release"]["name"],
        "assessment_data": gwi["assessment_data"]["name"],
        "website": site["url"],
    }


# -----------------------------------------------------------------------------
# metadata.json and citation.bib
# -----------------------------------------------------------------------------

def cited(inputs, key):
    """Short citation for a BibTeX key: {"key", "title", "year", "doi"} (fields it has)."""
    ref = inputs.citations[key]
    return {"key": key, **{f: ref[f] for f in ("title", "year", "doi") if f in ref}}


def references(inputs):
    """The references that go with the downloads, in order, each with what it is.

    This release's own first (datasets.toml [gwi.release] cite, its Zenodo
    record, then [gwi.assessment_data] cite, the assessment whose data it
    uses, if any), then the long-lived ones in site.toml [cite]. Each is
    {"key", "label", "about"}, and each key comes once. Until this release's
    Zenodo record exists (its key is ""), the concept record (all versions,
    site.toml [code] zenodo) stands in for it.
    """
    gwi = inputs.datasets["gwi"]
    release = {**gwi["release"]["cite"], "key": gwi["release"]["cite"]["key"] or inputs.site["code"]["zenodo"]}
    assessment_data = [gwi["assessment_data"]["cite"]] if gwi["assessment_data"]["cite"]["key"] else []
    refs = {}   # key -> reference, in order
    for ref in [release, *assessment_data, *inputs.site["cite"].values()]:
        refs.setdefault(ref["key"], {"key": ref["key"], "label": ref["label"], "about": ref["about"]})
    return list(refs.values())


def metadata(inputs, generated, served_data):
    """metadata.json: what the downloads contain and where they came from.

    served_data is the folder the download copies have been written to, so
    each file's size can be given (the Data page shows it).
    """
    gwi = inputs.datasets["gwi"]
    start, end = gwi["preindustrial"]
    units = {
        "warming": f"°C relative to {start}-{end}",
        "rates": "°C per year",
    }
    files = []
    for file_name, short_name in DOWNLOADS.items():
        df = inputs.summaries[short_name]
        files.append({
            "file": file_name,
            "description": inputs.site["downloads"][file_name].format(first=df.index[0], last=df.index[-1]),
            "bytes": (served_data / file_name).stat().st_size,
            "source_file": inputs.datasets["source_files"][SUMMARY_FILES[short_name]],
            "variables": list(dict.fromkeys(df.columns.get_level_values("variable"))),
            "rows": [str(i) for i in (df.index[0], df.index[-1])] if "headlines" not in short_name
                    else [str(i) for i in df.index],
        })
    return {
        "dataset": inputs.site["site"]["name"],
        "release": {field: gwi["release"][field] for field in ("name", "tag", "date")},
        "assessment_data": gwi["assessment_data"]["name"],
        "percentiles": PERCENTILES,
        "units": units,
        "files": files,
        "licence": inputs.site["licence"]["data"],
        "references": [{**cited(inputs, ref["key"]), "label": ref["label"], "about": ref["about"]}
                       for ref in references(inputs)],
        "website": inputs.site["site"]["url"],
        "generated": iso(generated),
    }


def variable_tree():
    """The lines of README.txt's variable tree (VARIABLES), indented by depth."""
    lines = []
    for depth, names, label in VARIABLES:
        indent = "  " * (depth + 1)
        if label:
            lines.append(f"{indent}{names[0]:<6}{label}")
        else:   # a list of the smallest components, wrapped to fit
            lines += textwrap.wrap(", ".join(names), 76, initial_indent=indent,
                                   subsequent_indent=indent, break_on_hyphens=False)
    return lines


def readme(inputs, meta):
    """README.txt for the ZIP: the dataset, its files and how to cite it, in plain text."""
    # The assessment data, if any, then the release, with its tag and date
    # where datasets.toml gives them
    release, assessment_data = meta["release"], meta["assessment_data"]
    details = ", ".join(text for text in (release["tag"] and f"tag {release['tag']}",
                                          release["date"] and f"released {release['date']}") if text)
    lines = [
        meta["dataset"],
        *([f"Assessment data: {assessment_data}"] if assessment_data else []),
        f"Release: {release['name']}" + (f" ({details})" if details else ""),
        meta["website"],
        "",
        "Files",
        *[f"  {f['file']}: {f['description']}" for f in meta["files"]],
        "  metadata.json: what each file contains and where it came from",
        "  citation.bib: the references to cite, in BibTeX",
        "",
        "Format",
        "  Each CSV's columns are labelled by its first two rows: the variable (each",
        f"  component of warming) and the percentile ({', '.join(map(str, meta['percentiles']))}). The third row",
        "  is a label row; each row after that is one year, or one headline value.",
        f"  Warming is in {meta['units']['warming']}; rates are in {meta['units']['rates']}.",
        "",
        "Variables",
        "  The variables are nested: each one is the sum of the variables indented",
        "  below it. Most people only need Ant, the Global Warming Index itself.",
        "",
        *variable_tree(),
        "",
        "  The sums hold for each member of the ensemble, so the percentiles of the",
        "  parts don't add up exactly to the percentiles of the whole.",
        "",
        "  For more on each component, see the Methods page, or get in touch:",
        f"  {meta['website']}/methods.html",
        f"  {inputs.site['contact']['url']}",
        "",
        "How to cite",
        "  Please cite the references below, as appropriate. Each says what it is in",
        "  relation to the data; all of them are in citation.bib.",
    ]
    for ref in references(inputs):
        entry = inputs.citations[ref["key"]]
        venue = entry.get("journal") or entry.get("booktitle")
        source = ". ".join(part for part in (entry.get("title"), venue) if part)
        doi = f" doi:{entry['doi']}" if "doi" in entry else ""
        about = ref["about"].rstrip(".") + "."   # one full stop, whether or not it has one
        lines += ["", f"  {author_year(entry)}. {source}.{doi}", f"    {about}"]
    if meta["licence"]:
        lines += ["", f"Licence: {meta['licence']}"]
    return "\n".join(lines) + "\n"


def bibtex(inputs):
    """citation.bib: the references that go with the downloads, with standard fields only.

    Each entry follows a comment line saying what it is in relation to the
    data (BibTeX ignores text outside entries).
    """
    entries = []
    for item in references(inputs):
        key, ref = item["key"], inputs.citations[item["key"]]
        fields = []
        if ref["authors"]:
            fields.append(("author", " and ".join(ref["authors"])))
        fields += [(f, ref[f]) for f in ("title", "journal", "booktitle", "year", "volume", "number",
                                         "pages", "doi", "url") if f in ref]
        # Double braces keep the title's capitals as written.
        body = ",\n".join(f"  {name} = {{{{{value}}}}}" if name == "title"
                          else f"  {name} = {{{value}}}" for name, value in fields)
        entries.append(f"% {item['about']}\n@{ref['type']}{{{key},\n{body}\n}}\n")
    return "\n".join(entries)


# -----------------------------------------------------------------------------
# Everything at once
# -----------------------------------------------------------------------------

def readable_json(value, indent=""):
    """JSON text laid out for people to read.

    Objects are indented, one key per line, but a list of plain values (such
    as a series of numbers) stays on one line, e.g.  "50": [0.01, 0.02, ...].
    Python's json module can't do this, as it puts every item on its own line.
    """
    inner = indent + "  "
    if isinstance(value, dict) and value:
        items = [f"{inner}{json.dumps(key)}: {readable_json(item, inner)}"
                 for key, item in value.items()]
        return "{\n" + ",\n".join(items) + "\n" + indent + "}"
    if isinstance(value, list) and any(isinstance(item, (dict, list)) for item in value):
        items = [inner + readable_json(item, inner) for item in value]
        return "[\n" + ",\n".join(items) + "\n" + indent + "]"
    # A number, text, or a list of plain values: one line
    return json.dumps(value, ensure_ascii=False)


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(readable_json(data) + "\n", encoding="utf-8")


def write_outputs(inputs, out_dir, data_dir):
    """Write every output file (listed at the top of this module) into out_dir.

    Returns the site data (the contents of site_data.json) and the contents
    of metadata.json, which the page templates also use.

    out_dir is the built site's folder (public/); data_dir is the input data/
    folder, which the download copies are taken from.

    Two folders are written inside out_dir:
      data/  every data file the site serves: both the files people download
             (CSVs, ZIP, metadata.json, citation.bib) and site_data.json,
             which the pages' JavaScript loads. Not to be confused with the
             input data/ folder in the repository root.
      api/   the static API (current.json).
    """
    generated = datetime.now(timezone.utc)
    served_data = out_dir / "data"   # the built site's data/ folder (see docstring)
    served_data.mkdir(parents=True, exist_ok=True)

    # For the pages and the API
    data = site_data(inputs)
    write_json(served_data / "site_data.json", data)
    write_json(out_dir / "api" / "current.json", api_current(data, inputs))

    # For people to download: the CSVs, their description and references, and a
    # ZIP of all of them with a README (which is only in the ZIP)
    for file_name, short_name in DOWNLOADS.items():
        shutil.copyfile(data_dir / SUMMARY_FILES[short_name], served_data / file_name)
    meta = metadata(inputs, generated, served_data)
    write_json(served_data / "metadata.json", meta)
    (served_data / "citation.bib").write_text(bibtex(inputs), encoding="utf-8")
    with zipfile.ZipFile(served_data / ZIP_NAME, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("README.txt", readme(inputs, meta))
        for file_name in [*DOWNLOADS, "metadata.json", "citation.bib"]:
            zf.write(served_data / file_name, file_name)
    return data, meta
