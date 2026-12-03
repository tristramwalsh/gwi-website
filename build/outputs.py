"""Write the files the website serves, other than the HTML pages.

Into the output folder (public/ in the real build):

  data/site_data.json   every number and series the pages' JavaScript needs
  api/current.json      the static "API": live-counter basis and formula
  data/<name>.csv       download copies of the GWI and observed files
  data/GWI_Data.zip     all of those, with metadata.json and citation.bib
  data/metadata.json    what each download contains, and where it came from
  data/citation.bib     the references in the "How to cite" cards

site_data.json starts with what the derived values and the first pages
need; each later page commit adds the series it uses (PLAN §9).
"""

import json
import shutil
import zipfile
from datetime import datetime, timezone

from build import derive
from build.load import SUMMARY_FILES

# Download copies: download file name -> short name of the input (load.SUMMARY_FILES).
# The gwi_* names are the ones the old site used, so they stay the same.
DOWNLOADS = {
    "gwi_timeseries.csv": "gwi_annual",
    "gwi_rates.csv": "gwi_rates",
    "gwi_headlines.csv": "gwi_headlines",
    "obs_timeseries.csv": "obs_annual",
    "obs_rates.csv": "obs_rates",
    "obs_headlines.csv": "obs_headlines",
}
ZIP_NAME = "GWI_Data.zip"   # the old site's name for the complete download

# One-line descriptions for metadata.json.
DESCRIPTIONS = {
    "gwi_annual": "Attributed warming for each year, every component",
    "gwi_rates": "Rate of attributed warming for the decade ending in each year (AR6 definition)",
    "gwi_headlines": "Attributed warming in the latest year and decade, and the latest decadal rate",
    "obs_annual": "Observed warming for each year",
    "obs_rates": "Observed rate of warming for the decade ending in each year",
    "obs_headlines": "Observed warming in the latest year and decade, and the latest decadal rate",
}


# -----------------------------------------------------------------------------
# Small helpers
# -----------------------------------------------------------------------------

def rounded(x):
    """Round to 6 significant figures, to keep the JSON small (far finer than any value shown)."""
    return float(f"{x:.6g}")


def iso(time):
    """A UTC datetime as an ISO 8601 string, e.g. "2025-07-02T12:00:00Z"."""
    return time.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def table_json(df):
    """A summary table as {"index": [...], "values": {variable: {percentile: [...]}}}."""
    values = {}
    for variable, percentile in df.columns:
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
    }


# -----------------------------------------------------------------------------
# api/current.json
# -----------------------------------------------------------------------------

def api_current(data, inputs):
    """The static API: enough for anyone to compute today's values themselves.

    Its address (api/current.json) and field names stay fixed, so scripts
    that read it keep working across data updates.
    """
    release = inputs.datasets["gwi"]
    return {
        "formula": "value = level + rate_per_year * (now - basis_time) in years of 365.25 days",
        "human_induced_warming": data["live"]["warming"],
        "cumulative_co2_emissions": data["live"]["co2_emissions"],
        "non_co2_forcing": data["live"]["non_co2_forcing"],
        "assessment": release["assessment"],
        "version": release["version"],
        "citation": cited(inputs, release["citation"]),
        "website": inputs.site["site"]["url"],
    }


# -----------------------------------------------------------------------------
# metadata.json and citation.bib
# -----------------------------------------------------------------------------

def cited(inputs, key):
    """Short citation for a BibTeX key: {"key", "title", "year", "doi"} (fields it has)."""
    ref = inputs.citations[key]
    return {"key": key, **{f: ref[f] for f in ("title", "year", "doi") if f in ref}}


def metadata(inputs, generated):
    """metadata.json: what the downloads contain and where they came from."""
    release = inputs.datasets["gwi"]
    start, end = release["preindustrial"]
    units = {
        "warming": f"°C relative to {start}-{end}",
        "rates": "°C per year",
    }
    files = []
    for file_name, short_name in DOWNLOADS.items():
        df = inputs.summaries[short_name]
        files.append({
            "file": file_name,
            "description": DESCRIPTIONS[short_name],
            "source_file": inputs.datasets["source_files"][SUMMARY_FILES[short_name]],
            "variables": list(dict.fromkeys(df.columns.get_level_values("variable"))),
            "rows": [str(i) for i in (df.index[0], df.index[-1])] if "headlines" not in short_name
                    else [str(i) for i in df.index],
        })
    return {
        "dataset": inputs.site["site"]["name"],
        "assessment": release["assessment"],
        "version": release["version"],
        "released": release["released"],
        "code_version": release["code_version"],
        "zenodo_doi": release["zenodo_doi"],
        "percentiles": [5, 17, 50, 83, 95],
        "units": units,
        "files": files,
        "licence": inputs.site["licence"]["data"],
        "citation": cited(inputs, release["citation"]),
        "website": inputs.site["site"]["url"],
        "generated": iso(generated),
    }


def citation_keys(inputs):
    """BibTeX keys of the "How to cite" references: the release paper, then the citation cards."""
    keys = [inputs.datasets["gwi"]["citation"]] + list(inputs.site["cite"].values())
    return list(dict.fromkeys(keys))


def bibtex(inputs):
    """citation.bib: the cited references, with standard fields only."""
    entries = []
    for key in citation_keys(inputs):
        ref = inputs.citations[key]
        fields = []
        if ref["authors"]:
            fields.append(("author", " and ".join(ref["authors"])))
        fields += [(f, ref[f]) for f in ("title", "journal", "year", "volume", "number",
                                         "pages", "doi", "url") if f in ref]
        # Double braces keep the title's capitals as written.
        body = ",\n".join(f"  {name} = {{{{{value}}}}}" if name == "title"
                          else f"  {name} = {{{value}}}" for name, value in fields)
        entries.append(f"@{ref['type']}{{{key},\n{body}\n}}\n")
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

    Returns the site data (the contents of site_data.json), which the page
    templates also use.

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

    # For people to download: the CSVs, their description and references, and a ZIP of all of them
    for file_name, short_name in DOWNLOADS.items():
        shutil.copyfile(data_dir / SUMMARY_FILES[short_name], served_data / file_name)
    write_json(served_data / "metadata.json", metadata(inputs, generated))
    (served_data / "citation.bib").write_text(bibtex(inputs), encoding="utf-8")
    with zipfile.ZipFile(served_data / ZIP_NAME, "w", zipfile.ZIP_DEFLATED) as zf:
        for file_name in [*DOWNLOADS, "metadata.json", "citation.bib"]:
            zf.write(served_data / file_name, file_name)
    return data
