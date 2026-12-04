"""Read the website's input files into Python objects.

Everything the build needs is read here, and nothing else in the build opens
files in data/ directly:

- the GWI pipeline summary CSVs in data/gwi, data/obs, data/erf and
  data/priors (all in one shared two-row-header format);
- the Our World in Data cumulative CO2 emissions file in data/emissions;
- data/datasets.toml and site.toml (hand-written settings);
- citations.bib (references).

These functions only read and tidy. They don't check the data (see
checks.py) or calculate anything from it (see derive.py).
"""

import tomllib
from dataclasses import dataclass
from pathlib import Path

import bibtexparser
import pandas as pd
from bibtexparser.middlewares import SeparateCoAuthors

# The repository root (this file is in <root>/build/).
ROOT = Path(__file__).resolve().parent.parent

# Every GWI pipeline summary file the website reads, by short name.
# The paths are the stable names listed in data/README.md.
SUMMARY_FILES = {
    "gwi_annual": "gwi/timeseries_annual.csv",
    "gwi_rates": "gwi/rates.csv",
    "gwi_headlines": "gwi/headlines.csv",
    "obs_annual": "obs/timeseries_annual.csv",
    "obs_rates": "obs/rates.csv",
    "obs_headlines": "obs/headlines.csv",
    "erf": "erf/timeseries.csv",
    "priors": "priors/timeseries.csv",
}
EMISSIONS_FILE = "emissions/cumulative-co2-including-land.csv"

# Bibliography fields kept from citations.bib. Anything else a reference
# manager exports (abstracts, ISSNs, local file paths, ...) is dropped.
CITATION_FIELDS = ("title", "journal", "booktitle", "year", "volume", "number", "pages", "doi", "url")


# -----------------------------------------------------------------------------
# GWI pipeline summary files
# -----------------------------------------------------------------------------

def read_summary_csv(path):
    """Read one GWI pipeline summary CSV.

    The files have a two-row header: row 1 names the variable (e.g. "Ant"),
    row 2 the ensemble percentile (5, 17, 50, 83, 95). Row 3 is a "Year"
    label row, and each row after that is a year (timeseries and rates) or a
    headline period such as "2016-2025" (headlines).

    Returns a DataFrame whose columns are (variable, percentile) pairs, with
    integer percentiles, so a column is picked out by label, never by
    position: df["Ant", 50] is the median human-induced warming. The index is
    the year (int) for timeseries and rates, or the period label (str) for
    headlines.
    """
    df = pd.read_csv(path, header=[0, 1], index_col=0)
    df.columns = pd.MultiIndex.from_tuples(
        [(variable, int(percentile)) for variable, percentile in df.columns],
        names=["variable", "percentile"],
    )
    df.index.name = "year"
    return df


# -----------------------------------------------------------------------------
# External datasets
# -----------------------------------------------------------------------------

def read_owid_emissions(path):
    """Read the Our World in Data cumulative CO2 emissions file.

    OWID data packages have the columns Entity, Code, Year, then one data
    column (here, cumulative emissions in tonnes of CO2). Only the World row
    (code OWID_WRL) is used.

    Returns a Series of cumulative emissions (tonnes CO2) indexed by year.
    """
    df = pd.read_csv(path)
    world = df[df["Code"] == "OWID_WRL"]
    # The data column's title can change between downloads, so take it by
    # position: it's the only column after the three standard ones.
    value_column = df.columns[3]
    series = world.set_index("Year")[value_column].astype(float)
    series.index.name = "year"
    series.name = "cumulative_co2_t"
    return series


# -----------------------------------------------------------------------------
# Settings and references
# -----------------------------------------------------------------------------

def read_toml(path):
    """Read a TOML settings file (site.toml or data/datasets.toml) into a dict."""
    with open(path, "rb") as f:
        return tomllib.load(f)


def read_citations(path):
    """Read citations.bib into a dict of references, keyed by BibTeX key.

    Each reference is a dict with "type" (e.g. "article"), "authors" (a list
    of names as written in the .bib, "Family, Given") and the fields in
    CITATION_FIELDS that the entry has. Protective braces, as in
    title = {{A real-time Global Warming Index}}, are removed. "link" is
    where to read it: its DOI as a web address, else its url, else None.
    """
    library = bibtexparser.parse_file(str(path), append_middleware=[SeparateCoAuthors()])
    if library.failed_blocks:
        lines = ", ".join(str(block.start_line + 1) for block in library.failed_blocks)
        raise ValueError(f"{path}: could not parse the BibTeX starting at line(s) {lines}")

    citations = {}
    for entry in library.entries:
        authors = entry.fields_dict["author"].value if "author" in entry.fields_dict else []
        reference = {
            "type": entry.entry_type,
            "authors": [_strip_braces(name) for name in authors],
        }
        for field in CITATION_FIELDS:
            if field in entry.fields_dict:
                reference[field] = _strip_braces(entry.fields_dict[field].value)
        reference["link"] = f"https://doi.org/{reference['doi']}" if "doi" in reference else reference.get("url")
        citations[entry.key] = reference
    return citations


def _strip_braces(text):
    """Remove BibTeX's protective braces: "{Global Warming Index}" -> "Global Warming Index"."""
    return text.replace("{", "").replace("}", "").strip()


# -----------------------------------------------------------------------------
# Everything at once
# -----------------------------------------------------------------------------

@dataclass
class Inputs:
    """All the website's inputs, as read from disk.

    summaries:  short name (see SUMMARY_FILES) -> DataFrame
    emissions:  cumulative CO2 emissions (tonnes) by year
    datasets:   data/datasets.toml
    site:       site.toml
    citations:  citations.bib, BibTeX key -> reference
    """
    summaries: dict
    emissions: pd.Series
    datasets: dict
    site: dict
    citations: dict


def load_inputs(root=ROOT):
    """Read every input file. root is the repository root (tests pass another)."""
    root = Path(root)
    data = root / "data"
    return Inputs(
        summaries={name: read_summary_csv(data / rel) for name, rel in SUMMARY_FILES.items()},
        emissions=read_owid_emissions(data / EMISSIONS_FILE),
        datasets=read_toml(data / "datasets.toml"),
        site=read_toml(root / "site.toml"),
        citations=read_citations(root / "citations.bib"),
    )
