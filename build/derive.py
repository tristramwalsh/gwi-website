"""The few quantities the website calculates from the data.

Everything else on the site is read straight from the input files. Each
function here is one of the derived quantities approved in the redesign
plan, and says what it computes and why. They take the tables from
load.py and return plain numbers, dicts or pandas Series; outputs.py
turns those into site_data.json and the page text.

Percentile columns are integers: df["Ant", 50] is the median.

A note on medians: the input files hold percentiles of the ensemble, not
the ensemble members. Where this module adds or subtracts components
(for example "Ant minus co2", or a group of components), it does so with
the medians. The sum of medians is a close approximation to the median of
the sum, but not identical; these places are marked "(sum of medians)".
"""

from datetime import datetime, timezone

import numpy as np
import pandas as pd

# Seconds in a mean (Julian) year, used to turn rates per year into rates per
# second for the live counters.
SECONDS_PER_YEAR = 365.25 * 24 * 3600

# Component groups, as summed for Home section 03 (sum of medians).
GROUPS = {
    # "Over time" stacked areas
    "ghg_other": ["ch4", "n2o", "halogen"],                     # methane, N2O, halogenated gases
    "warming_other": ["o3", "h2o_strat", "contrails", "bc_snow"],  # ozone and other warming agents
    "aerosols_land_use": ["aerosol-radiation_interactions",
                          "aerosol-cloud_interactions", "land_use"],
    # "Aggregates" bar chart: the small warming agents shown as one bar, and
    # the two aerosol effects as another
    "minor_warming": ["contrails", "bc_snow", "h2o_strat"],
    "aerosols": ["aerosol-radiation_interactions", "aerosol-cloud_interactions"],
}


# -----------------------------------------------------------------------------
# Small helpers
# -----------------------------------------------------------------------------

def mid_year(year):
    """The middle of a calendar year, in UTC (2 July at 12:00 in a non-leap year).

    An annual value is the mean over its year, so it is placed at the middle
    of that year when the live counters extrapolate from it.
    """
    start = datetime(year, 1, 1, tzinfo=timezone.utc)
    end = datetime(year + 1, 1, 1, tzinfo=timezone.utc)
    return start + (end - start) / 2


def latest_decade(year):
    """Label of the decade ending in year, as the headline files write it: 2025 -> "2016-2025"."""
    return f"{year - 9}-{year}"


def headline_row(headlines, label):
    """One row of a headlines table, by its exact label.

    The labels follow a fixed pattern, e.g. "2025", "2025 (SR15 definition)",
    "2016-2025" and "2016-2025 (AR6 rate definition)". A file may hold other
    periods too (an older decade, or a 20-year period), so rows are always
    picked by building the label from the latest year, never by position.
    """
    if label not in headlines.index:
        raise ValueError(f"No '{label}' row in the headlines table; it has {list(headlines.index)}")
    return headlines.loc[label]


def linear_fit(series, n_years):
    """Least-squares straight line through the last n_years of an annual series.

    Returns (level, rate): the fitted value at the last year, and the slope
    per year. The fitted value (rather than the last data point) is used so
    that the live counters continue smoothly along the recent trend.
    """
    recent = series.dropna().iloc[-n_years:]
    years = recent.index.to_numpy(dtype=float)
    slope, intercept = np.polyfit(years, recent.to_numpy(dtype=float), 1)
    return intercept + slope * years[-1], slope


# -----------------------------------------------------------------------------
# Live counters (Home hero and KPI row)
# -----------------------------------------------------------------------------

def live_warming(gwi_annual, gwi_rates):
    """Basis for the live warming numbers: latest level plus latest decadal rate.

    The browser computes  T(t) = level + rate * (t - basis_time)  every frame.
    level is the latest annual value, rate the latest decadal rate (AR6
    definition), and basis_time the middle of the latest year.

    Returns a dict with basis_time (UTC datetime), the year it comes from, and
    for each series a dict of {percentile: (level in °C, rate in °C per year)}:
      "Ant"    human-induced warming, 5th, 50th and 95th percentiles (the hero
               number and its live 5-95% range);
      "co2"    warming from CO2, median (Phase 8 hero hover);
      "non_co2"  human-induced minus CO2, median (sum of medians; Phase 8).
    """
    year = int(gwi_annual.index[-1])
    rate_year = int(gwi_rates.index[-1])
    if rate_year != year:
        raise ValueError(f"Latest level ({year}) and latest rate ({rate_year}) years differ")

    def level_rate(variable, p):
        return float(gwi_annual.loc[year, (variable, p)]), float(gwi_rates.loc[year, (variable, p)])

    co2_level, co2_rate = level_rate("co2", 50)
    ant_level, ant_rate = level_rate("Ant", 50)
    return {
        "year": year,
        "basis_time": mid_year(year),
        "Ant": {p: level_rate("Ant", p) for p in (5, 50, 95)},
        "co2": {50: (co2_level, co2_rate)},
        "non_co2": {50: (ant_level - co2_level, ant_rate - co2_rate)},
    }


def live_trend(series, n_years):
    """Basis for a live counter that follows a recent linear trend.

    Used for cumulative CO2 emissions (tonnes) and net non-CO2 forcing
    (W m-2). A straight line is fitted to the last n_years of the annual
    series (n_years is live_fit_years in site.toml); the counter starts from
    the fitted value at the middle of the last year and grows at the slope.

    Returns a dict: year, basis_time (UTC), level, rate (per year), and
    since (the series' first year, e.g. "Since 1850" for emissions).
    """
    level, rate = linear_fit(series, n_years)
    years = series.dropna().index
    return {"year": int(years[-1]), "basis_time": mid_year(int(years[-1])),
            "level": float(level), "rate": float(rate), "since": int(years[0])}


def non_co2_forcing(erf):
    """Net non-CO2 human forcing (W m-2): human-induced minus CO2 (sum of medians)."""
    return erf["Ant", 50] - erf["co2", 50]


# -----------------------------------------------------------------------------
# Emissions: extending a lagging record
# -----------------------------------------------------------------------------

def extend_emissions(emissions, end_year, n_years):
    """Extend cumulative CO2 emissions to end_year along the recent trend.

    Emissions data are often published a year or more after the warming data.
    Missing years are filled from a straight line fitted to the last n_years.
    Once newer emissions data arrives, nothing is filled.

    Returns the series up to end_year.
    """
    last = int(emissions.index[-1])
    filled_years = list(range(last + 1, end_year + 1))
    if not filled_years:
        return emissions.loc[:end_year]
    level, rate = linear_fit(emissions, n_years)
    filled = pd.Series([level + rate * (y - last) for y in filled_years], index=filled_years)
    return pd.concat([emissions, filled])


# -----------------------------------------------------------------------------
# Home page values
# -----------------------------------------------------------------------------

def annual_emissions(emissions):
    """The latest and highest yearly CO2 emissions (tonnes), for the Home
    page's net zero FAQ ("have emissions peaked yet?").

    emissions is cumulative CO2 emissions by year, as published (not
    extended). Returns a dict: latest_year, latest, peak_year, peak.
    """
    annual = emissions.diff().dropna()
    return {"latest_year": int(annual.index[-1]), "latest": float(annual.iloc[-1]),
            "peak_year": int(annual.idxmax()), "peak": float(annual.max())}


def share_of_observed(gwi_headlines, obs_headlines, year):
    """Share of observed warming that is human-induced, over the decade ending in year (§01).

    year is the latest year of the GWI record. Human-induced decade mean
    divided by observed decade mean, both medians from the headline files.
    Returns (share as a fraction, decade label).
    """
    decade = latest_decade(year)
    share = headline_row(gwi_headlines, decade)["Ant", 50] / headline_row(obs_headlines, decade)["Obs", 50]
    return float(share), decade


def grouped_components(gwi_annual):
    """Warming from each component group in GROUPS, every year (sum of medians).

    Used by Home §03: the "over time" stacked areas and the combined bar in
    "aggregates". Returns a DataFrame with one column per group (°C).
    Interim: to be replaced by group aggregates from the GWI pipeline (T3).
    """
    return pd.DataFrame({
        name: sum(gwi_annual[component, 50] for component in components)
        for name, components in GROUPS.items()
    })


# -----------------------------------------------------------------------------
# Methods page values
# -----------------------------------------------------------------------------

def back_of_envelope_estimate(gwi_annual, erf, emissions, rho, baseline):
    """Back-of-the-envelope estimate of human-induced warming (Methods 05).

        T ≈ κ_E ΣE + κ_F (F + ρ ΣF)       (Allen et al., 2022, Equation 1)

    Terms, for each year of the GWI record:
      E   cumulative CO2 emissions, TtCO2 (already extended to the GWI years);
      F   non-CO2 human forcing (W m-2), split into
            F_warm  warming agents: human-induced minus CO2 minus F_cool;
            F_cool  aerosols and land use (negative);
      ΣF  the same forcings summed over every year since the start of the ERF
          record (W m-2 yr), for the slow adjustment ρ ΣF (Seshadri, 2017).
    All forcing components are medians (sum of medians).

    Baseline: the GWI measures warming from its average over the baseline
    period (1850-1900, from datasets.toml), so the estimate is measured the
    same way. Every term is used as its change from its own baseline-period
    average. Because the equation is linear, this is exactly the same as
    measuring the estimate from its own baseline average, and it is Allen et
    al.'s Equation 1 applied to the interval from the baseline to each year:
    the CO2 emitted over the interval, the change in F, and F summed over the
    interval. The published values (emissions since 1850, forcing relative to
    1750) are kept in "terms"; their baseline averages are in "baseline", and
    the page subtracts one from the other.

    Calibration: κ_E and κ_F are fitted together, by least squares through
    zero, to the human-induced warming over the whole GWI record, using the
    changes from the baseline (a two-predictor regression, like the GWI's own
    regression onto forcing responses). With no free intercept, the
    baseline sets where zero is, so it affects the fitted values slightly.
    The two predictors have distinct shapes, because aerosols hold non-CO2
    forcing flat in the mid-20th century while emissions keep rising, so the
    fit is well determined. Its RMS difference from the index is reported.

    Returns a dict: the annual series as published (DataFrame "terms"), the
    baseline average of each (dict "baseline"), kappa_e, kappa_f and rms (°C).
    """
    f_cool = (erf["aerosol-radiation_interactions", 50]
              + erf["aerosol-cloud_interactions", 50]
              + erf["land_use", 50])
    f_warm = non_co2_forcing(erf) - f_cool

    years = gwi_annual.index
    terms = pd.DataFrame({
        "E": emissions.reindex(years) / 1e12,   # tonnes -> TtCO2
        "F_warm": f_warm.reindex(years),
        "F_cool": f_cool.reindex(years),
        # Summed from the first ERF year, then picked out for the GWI years.
        "sum_F_warm": f_warm.cumsum().reindex(years),
        "sum_F_cool": f_cool.cumsum().reindex(years),
    })
    start, end = baseline
    base = terms.loc[start:end].mean()
    change = terms - base   # each term's change from its baseline average

    # The two predictors: CO2 (ΣE) and non-CO2 (F + ρ ΣF).
    co2_term = change["E"]
    non_co2_term = (change["F_warm"] + change["F_cool"]
                    + rho * (change["sum_F_warm"] + change["sum_F_cool"]))
    ant = gwi_annual["Ant", 50]

    predictors = np.column_stack([co2_term, non_co2_term])
    (kappa_e, kappa_f), *_ = np.linalg.lstsq(predictors, ant.to_numpy(), rcond=None)
    estimate = kappa_e * co2_term + kappa_f * non_co2_term
    rms = rms_difference(estimate, ant)
    return {"terms": terms, "baseline": {name: float(value) for name, value in base.items()},
            "kappa_e": float(kappa_e), "kappa_f": float(kappa_f), "rms": rms}


def rms_difference(a, b):
    """Root-mean-square difference between two annual series, over their common years."""
    a, b = a.align(b, join="inner")
    return float(np.sqrt(((a - b) ** 2).mean()))


def step_through_mismatch(priors, gwi_annual, obs_annual):
    """RMS mismatch with observations shown in the Methods 02 step-through.

    "compare":   the prior (model-only) total forced warming vs observed;
    "constrain": the attributed total forced warming vs observed.
    "years":     the first and last of the years they share.
    Both medians, over every year the series share.
    """
    observed = obs_annual["Obs", 50]
    years = observed.index.intersection(priors.index).intersection(gwi_annual.index)
    return {
        "compare": rms_difference(priors["Tot", 50], observed),
        "constrain": rms_difference(gwi_annual["Tot", 50], observed),
        "years": [int(years[0]), int(years[-1])],
    }


def scaling_fit(priors, obs_annual, groups=("GHG", "OHF", "Nat")):
    """Best fit for "try it yourself" under the Methods §02 step-through.

    The model-only warming of each group of drivers (medians), each scaled
    by its own factor, fitted together by least squares to the observed
    warming (median) over every year: the idea of the attribution, on
    medians only. Returns {"scale": {group: factor}, "rms": °C, "years":
    [first, last] of the years fitted}. With groups=("Nat",): the closest
    natural factors alone can get.
    """
    observed = obs_annual["Obs", 50]
    responses = pd.concat([priors[group, 50] for group in groups], axis=1, keys=groups)
    responses, observed = responses.align(observed, join="inner", axis=0)
    scale, *_ = np.linalg.lstsq(responses.to_numpy(), observed.to_numpy(), rcond=None)
    return {"scale": dict(zip(groups, map(float, scale))),
            "rms": rms_difference(responses @ scale, observed),
            "years": [int(observed.index[0]), int(observed.index[-1])]}
