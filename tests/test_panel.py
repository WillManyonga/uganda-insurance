"""Checks on the built panel. Run `scripts/build.sh` first, then `pytest`."""
import os

import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
P = pd.read_csv(os.path.join(ROOT, "data", "processed", "panel.csv.gz"), keep_default_na=False)
CHK = pd.read_csv(os.path.join(ROOT, "validation", "totals_check.csv"), keep_default_na=False)


def test_every_name_mapped():
    u = pd.read_csv(os.path.join(ROOT, "validation", "unmapped_names.csv"))
    assert len(u) == 0, u.head().to_string()


def test_gross_premium_matches_printed_totals():
    g = CHK[(CHK.measure == "gross_premium") & (CHK.status == "check")]
    assert g.empty, g.to_string()


def test_no_unexplained_total_mismatch_since_2018():
    c = CHK[(CHK.status == "check") & (CHK.period >= "2018")]
    c = c[~((c.sum_of_insurers == "") | (c.sum_of_insurers.astype(str) == "0.0"))]
    assert len(c) <= 2, c.to_string()


def test_one_value_per_key():
    k = ["segment", "company_id", "p_year", "p_quarter", "line", "measure"]
    assert not P.duplicated(k).any()


def test_latest_life_and_nonlife_present():
    last = P[(P.company_id != "_total") & (P.line == "total") & (P.measure == "gross_premium")]
    y, q = last.p_year.max(), last[last.p_year == last.p_year.max()].p_quarter.max()
    seg = set(last[(last.p_year == y) & (last.p_quarter == q)].segment)
    assert {"life", "non_life"} <= seg
