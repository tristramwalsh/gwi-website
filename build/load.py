"""Read the website's input files into Python objects.

Everything the build needs is read here, and nothing else in the build opens
files in data/ directly:

- the GWI pipeline summary CSVs in data/gwi, data/obs, data/erf and
  data/priors (all in one shared two-row-header format);
- the Global Carbon Budget workbook (global CO2 emissions) in data/emissions;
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
EMISSIONS_FILE = "emissions/global-carbon-budget.xlsx"

# The Global Carbon Budget workbook: the sheet and columns read from it.
# Emissions there are in GtC per year; the CO2/C conversion factor comes from
# site.toml [method] co2_per_c so reading and display stay consistent.
GCB_SHEET = "Historical Budget"
GCB_FOSSIL = "fossil emissions excluding carbonation"
GCB_LAND_USE = "land-use change emissions"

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

def read_gcb_emissions(path, release_year, co2_per_c=3.664):
    """Read cumulative CO2 emissions from the Global Carbon Budget workbook.

    The workbook's "Historical Budget" sheet has a few rows of notes, then a
    table with one row per year and a column per part of the carbon budget,
    in GtC per year. Two columns are used: fossil fuels and industry, and
    land-use change. Land-use change starts in 1850, so the total does too.

    The last row of each release is a projection for the year it comes out
    in (release_year, the version in datasets.toml), so it is left out:
    every year kept is an estimate of what was actually emitted.

    Returns a Series of cumulative emissions (tonnes CO2) indexed by year,
    the running total of fossil plus land-use emissions since 1850.
    """
    sheet = pd.read_excel(path, sheet_name=GCB_SHEET, header=None)
    # The table starts at the row whose first cell is "Year"
    header = sheet.index[sheet[0] == "Year"][0]
    table = sheet.iloc[header + 1:].set_axis(sheet.iloc[header], axis=1).set_index("Year")
    table.index = table.index.astype(int)

    # Annual emissions in tonnes of CO2, from 1850 to the last full year
    annual = pd.DataFrame({
        "fossil": table[GCB_FOSSIL],
        "land_use": table[GCB_LAND_USE],
    }).astype(float).loc[1850:release_year - 1] * co2_per_c * 1e9
    if annual.isna().any().any():
        missing = annual.index[annual.isna().any(axis=1)].tolist()
        raise ValueError(f"{path}: no {GCB_SHEET} emissions for {missing}")

    series = (annual["fossil"] + annual["land_use"]).cumsum()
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
    datasets = read_toml(data / "datasets.toml")
    site = read_toml(root / "site.toml")
    return Inputs(
        summaries={name: read_summary_csv(data / rel) for name, rel in SUMMARY_FILES.items()},
        emissions=read_gcb_emissions(data / EMISSIONS_FILE, int(datasets["emissions"]["version"]),
                                     site["method"]["co2_per_c"]),
        datasets=datasets,
        site=site,
        citations=read_citations(root / "citations.bib"),
    )
