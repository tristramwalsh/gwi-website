"""Check the website's inputs before anything is calculated from them.

Only the mistakes that would otherwise slip through quietly are checked
here. A missing file, column or setting already stops the build with an
error when the build tries to read it, so those need no separate check.

- errors stop the build: run_checks raises DataCheckError, listing them all;
- warnings are returned for the build to print, and don't stop it.
"""

import re

from build.outputs import DOWNLOADS, PERCENTILES, VARIABLES

# Lines that must never be published in citations.bib: reference managers
# export local file paths (BibDesk's local-url and bdsk-file, the file field
# of Zotero and JabRef), which would reveal details of someone's computer.
LOCAL_PATH = re.compile(r"local-url|bdsk-file|file://|^\s*file\s*=", re.IGNORECASE)


class DataCheckError(Exception):
    """The inputs failed one or more checks. The message lists every problem."""


def check_same_end_year(summaries, errors):
    """Every GWI pipeline file ends in the same year.

    A file left over from an older run would otherwise mix two releases on
    the site without any error.
    """
    end_years = {name: int(df.index[-1]) for name, df in summaries.items()
                 if not name.endswith("headlines")}
    if len(set(end_years.values())) > 1:
        errors.append(f"The data files end in different years: {end_years}")


def check_citations_file(path, errors):
    """citations.bib has no local file paths."""
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if LOCAL_PATH.search(line):
            errors.append(f"citations.bib line {number} is a local file path; delete it")


# The input datasets in datasets.toml, each with a name and a reference
INPUT_DATASETS = ("observations", "forcing", "climate_responses", "internal_variability",
                  "emissions")


def check_cited_keys(citations, datasets, site, errors):
    """Every BibTeX key named in site.toml and datasets.toml is in citations.bib.

    An input dataset's reference may be left "" until its paper is added.
    """
    cited = {f"site.toml [cite] {name}": ref["key"] for name, ref in site["cite"].items()}
    cited["site.toml [code] zenodo"] = site["code"]["zenodo"]
    for part in ("release", "assessment_data"):
        if datasets["gwi"][part]["cite"]["key"]:
            cited[f"datasets.toml [gwi.{part}] cite"] = datasets["gwi"][part]["cite"]["key"]
    for name in INPUT_DATASETS:
        if datasets[name]["reference"]:
            cited[f"datasets.toml [{name}] reference"] = datasets[name]["reference"]
    for where, key in cited.items():
        if key not in citations:
            errors.append(f"{where} is '{key}', but citations.bib has no entry with that key")


def check_variables(summaries, errors):
    """The README's variable tree (outputs.VARIABLES) lists exactly the
    variables in the downloads, so a new or dropped component isn't missed."""
    in_files = {v for short_name in DOWNLOADS.values()
                for v in summaries[short_name].columns.get_level_values("variable")}
    in_tree = {name for _, names, _ in VARIABLES for name in names}
    if in_files - in_tree:
        errors.append("The downloads have variables missing from VARIABLES in build/outputs.py: "
                      + ", ".join(sorted(in_files - in_tree)))
    if in_tree - in_files:
        errors.append("VARIABLES in build/outputs.py lists variables no download has: "
                      + ", ".join(sorted(in_tree - in_files)))


def check_percentiles(summaries, errors):
    """Every download has the expected percentiles (outputs.PERCENTILES),
    so a missing or extra percentile column in a data update is caught."""
    expected = set(PERCENTILES)
    for short_name in DOWNLOADS.values():
        df = summaries[short_name]
        by_var = {v: set(df[v].columns) for v in dict.fromkeys(df.columns.get_level_values("variable"))}
        wrong = {v: sorted(ps) for v, ps in by_var.items() if ps != expected}
        if not wrong:
            continue
        if len(wrong) == len(by_var) and len({tuple(ps) for ps in wrong.values()}) == 1:
            errors.append(f"{short_name} has percentiles {next(iter(wrong.values()))}, "
                          f"expected {PERCENTILES}")
        else:
            for v, ps in wrong.items():
                errors.append(f"{short_name} ({v}) has percentiles {ps}, expected {PERCENTILES}")


def check_component_names(site, summaries, errors):
    """Every component has a name in site.toml [components], and every name
    there is a component, so the pages never show a raw variable name."""
    in_files = {v for short_name in DOWNLOADS.values()
                for v in summaries[short_name].columns.get_level_values("variable")} | {"Obs"}
    named = set(site["components"])
    if in_files - named:
        errors.append("site.toml [components] has no name for: " + ", ".join(sorted(in_files - named)))
    if named - in_files:
        errors.append("site.toml [components] names variables no data file has: "
                      + ", ".join(sorted(named - in_files)))


def check_release(datasets, production, errors, warnings):
    """The release and its assessment data are described fully (datasets.toml [gwi]).

    The release always needs a name, as the site shows it as the source of
    its numbers. Its tag, date and Zenodo record may be left "" until the
    release is published (the concept record is cited meanwhile), but not in
    a production build. The assessment data has both a name and a citation,
    or neither (for data not from an assessment).
    """
    release, assessment_data = datasets["gwi"]["release"], datasets["gwi"]["assessment_data"]
    if not release["name"]:
        errors.append("datasets.toml [gwi.release] name is empty")
    unpublished = [field for field, value in (("tag", release["tag"]), ("date", release["date"]),
                                              ("cite key", release["cite"]["key"])) if not value]
    if unpublished:
        message = f"datasets.toml [gwi.release] is missing its {' and '.join(unpublished)}"
        if production:
            errors.append(message + " (needed for the live site)")
        else:
            warnings.append(message + ": the downloads cite the Zenodo concept record instead")
    if bool(assessment_data["name"]) != bool(assessment_data["cite"]["key"]):
        errors.append("datasets.toml [gwi.assessment_data] needs both a name and a cite key, or neither")


def check_emissions_lag(emissions, gwi_end, max_lag, warnings):
    """Warn when the emissions record ends long before the warming record.

    The missing years are extrapolated (derive.extend_emissions), which is
    fine for a year or two; a longer lag usually means a newer Global Carbon
    Budget is out.
    """
    lag = gwi_end - int(emissions.index[-1])
    if lag > max_lag:
        warnings.append(f"Emissions end {lag} years before the warming data; "
                        "is a newer Global Carbon Budget out?")


def run_checks(inputs, citations_path, production):
    """Run every check on the loaded inputs (load.Inputs).

    citations_path is citations.bib itself: it is checked as text, because
    the reader drops the fields that must not be there. production is True
    for the live site's build, which is stricter about the release details.

    Raises DataCheckError listing every error. Returns a list of warnings.
    """
    errors, warnings = [], []
    check_same_end_year(inputs.summaries, errors)
    check_citations_file(citations_path, errors)
    check_cited_keys(inputs.citations, inputs.datasets, inputs.site, errors)
    check_release(inputs.datasets, production, errors, warnings)
    check_variables(inputs.summaries, errors)
    check_percentiles(inputs.summaries, errors)
    check_component_names(inputs.site, inputs.summaries, errors)
    check_emissions_lag(inputs.emissions, int(inputs.summaries["gwi_annual"].index[-1]),
                        inputs.site["method"]["emissions_lag_warn_years"], warnings)
    if errors:
        raise DataCheckError("Problems with the input data:\n" + "\n".join(f"  - {e}" for e in errors))
    return warnings
