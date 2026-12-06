# Input data

This folder holds every dataset the website uses. It is the single source of
truth: the build reads these files (and `datasets.toml`) and fills every
number, chart and download on the site from them. Nothing in the page
templates, CSS or JavaScript repeats a data value.

Files have short, stable names so that the website code never depends on the
GWI pipeline's long file names. `datasets.toml` records which original file
each one came from.

## Files

`datasets.toml` describes the datasets below: their names, versions,
references, DOIs and ensemble sizes, written by hand at each update.

### GWI outputs

`gwi/`, `obs/`, `erf/` and `priors/` are all outputs of one run of the
[global-warming-index](https://github.com/tristramwalsh/global-warming-index)
code, which homogenises its inputs onto a common format. They are all
**summary** files: they report only percentiles of the ensemble (the
central estimate, the likely range and the very likely range), not the
individual ensemble members.

| File | What it is | Original file in the run's `results/` tree |
|---|---|---|
| `gwi/timeseries_annual.csv` | Attributed warming for each year, every component | `aggregated/…/GWI_timeseries-summary-ANNUAL_…_AVERAGE.csv` |
| `gwi/rates.csv` | Rate of attributed warming (AR6 definition) for each decade, plotted at its final year | `aggregated/…/GWI_timeseries-summary-RATES_…_AVERAGE.csv` |
| `gwi/headlines.csv` | Headline values: latest year, latest decade and latest decadal rate | `aggregated/…/GWI_headlines-summary_…_AVERAGE.csv` |
| `obs/timeseries_annual.csv` | Observed warming for each year | `observations/…/Obs_timeseries-summary-ANNUAL_….csv` |
| `obs/rates.csv` | Observed rate of warming for each decade | `observations/…/Obs_timeseries-summary-RATES_….csv` |
| `obs/headlines.csv` | Observed headline values (same rows as `gwi/headlines.csv`) | `observations/…/Obs_headlines-summary_….csv` |
| `erf/timeseries.csv` | Effective radiative forcing for each year, every component | `erfs/…/ERF_timeseries-summary_….csv` |
| `priors/timeseries.csv` | Prior (model-only, before attribution) warming, used in the Methods step-through | `priors/…/PRIOR_timeseries-summary_….csv` |

The GWI files come from the run's `aggregated/` folder (the `_AVERAGE`
files). Level charts read the `ANNUAL` files and rate charts read the `RATES`
files. The run also writes `AR6`, `SR15` and `CGWL` summaries and
ensemble-member files; the website doesn't use them.

### External datasets

Downloaded from elsewhere and kept in their original format.

| File | What it is | Source |
|---|---|---|
| `emissions/global-carbon-budget.xlsx` | The Global Carbon Budget workbook. The website reads its "Historical Budget" sheet: global fossil and land-use CO₂ emissions per year, added up from 1850 | Global Carbon Project, "Global Carbon Budget v<year> [xlsx]" on its [data hub](https://globalcarbonbudget.org/datahub/) |

### Format of the GWI pipeline files

All the GWI pipeline files share one format, so one reader handles them all:

- **Row 1 (`variable`)** names the component, repeated once per percentile.
- **Row 2 (`percentile`)** gives the percentile of the ensemble: 5, 17, 50, 83
  and 95.
- **Row 3 (`Year`)** is a label row with no values.
- **Each row after that** is one year (timeseries and rates) or one headline
  period (headlines, e.g. a single year, a decade, or a decade's rate).

Columns are found by their (`variable`, `percentile`) labels, never by
position, so the column order may change between releases.

Units:

- Warming (`gwi/`, `obs/`, `priors/`): °C relative to 1850–1900.
- Rates (`rates.csv`, and the "AR6 rate definition" headline row): °C per
  year. The website shows them per decade.
- Forcing (`erf/`): W m⁻² relative to 1750.

Variable names:

| Variable | Meaning |
|---|---|
| `Ant` | Human-induced (anthropogenic) warming: the Global Warming Index |
| `GHG` | Well-mixed greenhouse gases |
| `OHF` | Other human forcings |
| `Nat` | Natural (solar and volcanic) |
| `Tot` | Total forced (human-induced plus natural) |
| `Res` | Residual: internal variability (observed minus total forced) |
| `Obs` | Observed warming (`obs/` files only) |
| `co2`, `ch4`, `n2o`, `halogen` | CO₂, methane, nitrous oxide, halogenated gases |
| `o3`, `h2o_strat` | Ozone, stratospheric water vapour |
| `aerosol-radiation_interactions`, `aerosol-cloud_interactions` | Aerosol effects |
| `bc_snow`, `contrails`, `land_use` | Black carbon on snow, contrails, land-use change |
| `solar`, `volcanic` | Natural forcings |

## Updating the data

Do this once a year, when the new assessment is released, or whenever a new
attribution dataset is used.

1. **Copy the new GWI pipeline files** over the files above, renaming each to
   its short name (see the table). Take the GWI files from `aggregated/`.
   Don't add or remove files: the website expects exactly these names.
   If the components (variables) change, update the variable tree for the
   download's README (`VARIABLES` in `build/outputs.py`) and the component
   names (`site.toml` `[components]`): the build stops and names any
   variable that is missing from either or no longer in the data. A new
   component also needs a place in the Home breakdown and the Explorer.
2. **Update the emissions** if a new Global Carbon Budget is out (each
   November): download "Global Carbon Budget v<year> [xlsx]" from the Global
   Carbon Project's [data hub](https://globalcarbonbudget.org/datahub/) and
   save it over `emissions/global-carbon-budget.xlsx`. Then set `[emissions]`
   `version` in `datasets.toml` to the release year: the workbook's row for
   that year is a projection, which the website leaves out. If the sheet or
   column names have changed, the build stops; update them at the top of
   `build/load.py`. If the emissions data ends before the warming data, the
   website extends it with a 10-year linear fit until the new release arrives.
3. **Update `datasets.toml`** by hand:
   - `[source_files]`: the original name of every file you copied in.
   - `[gwi]`: run name, assessment, pre-industrial baseline, release version
     and date, and code version.
   - `[gwi.cite]`: what the downloads tell people to cite for this release.
     Each line is a BibTeX key in `citations.bib` and an `about` line saying
     what it is in relation to the data.
     - `release`: this release's **own Zenodo version record**: the exact
       GWI code and data that the website shows, whether that is the release
       made for the assessment or a later interim update. Use its version
       DOI, never the concept DOI, and never a release made for another
       project, even if that one is newer. Until the release is on Zenodo,
       leave its key `""`: the concept record is cited instead.
     - `assessment`: the peer-reviewed assessment the release is from or,
       for an interim release, the latest assessment it updates. For an
       interim release, change its `about` line to say so.
   - `[observations]`, `[forcing]`, `[climate_responses]` and
     `[internal_variability]`: the pipeline `id` (never shown), the `name`
     shown on the site, and `reference`, the BibTeX key in `citations.bib` of
     the paper that describes the dataset. Check these carefully if any input
     dataset has changed.
   - `[emissions]`: release year (`version`), the release's data record
     (`url`, https://doi.org/10.18160/GCP-<year>) and download date.
   - `[ensemble]`: **check every ensemble size by hand.** They are shown in
     Methods ("Uncertainty") and are not read from the data files.
4. **Update `citations.bib`** (in the repository root): export it from your
   reference manager with the release's Zenodo record (Zenodo gives a BibTeX
   export on the record's page), the assessment paper, and the paper of any
   new input dataset. Overwriting the whole file is fine: the `about` lines
   live in `datasets.toml` and `site.toml`, not here. The build refuses to
   run if the file has a `local-url` or other file-path line, or if a key
   named in `datasets.toml` or `site.toml` is missing. `site.toml` doesn't
   usually change at an update.
5. **Rebuild and check:** run `python build.py`. The build stops with a clear
   message if a file is missing, a column is missing, or the years don't line
   up. Then preview the site and look over the headline numbers, the charts
   and the Methods page.
6. **Commit** the new data files and `datasets.toml` together.
7. **After it goes live**, visitors may see the previous version for up to
   10 minutes: GitHub Pages lets browsers keep each file that long before
   checking for a new one. Nothing needs doing; a page loaded after that
   shows the new data. (When previewing locally, if the browser shows an old
   copy after a rebuild, do a hard reload: Cmd+Shift+R, or Ctrl+Shift+R.)
