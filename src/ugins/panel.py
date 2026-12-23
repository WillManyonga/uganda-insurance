"""Turn the extracted values into a clean panel: company ids, segments, units, one value per cell.

Rules
  * Names are matched per segment (reference/name_map.csv): "Jubilee" in a life table is Jubilee Life,
    in a non-life table Jubilee Allianz General.
  * Class tables are the source. The summary sheets are used only for quarters that have no class
    tables (Q1 2019, Q1 and Q2 2024), and give totals only.
  * Each workbook also prints last year's same-quarter total. Those comparatives are kept only to fill
    a quarter IRA did not publish (Q1 2018, Q3 2020), and are flagged.
  * Amounts are printed in UGX thousands; value_ugx is in UGX.
  * Figures are year to date; q_value is the single quarter (Qn YTD less Q(n-1) YTD).
"""
import csv
import os
import re
import sys

import pandas as pd

from .common import PROCESSED, REF, VALIDATION

SUMMARY_ONLY = {(2019, 1), (2024, 1), (2024, 2)}


def norm(s):
    s = re.sub(r"[*]+", "", str(s)).upper()
    s = re.sub(r"\((U|UG|UGANDA)\)|\bLIMITED\b|\bLTD\b|\(U\)LTD", " ", s)
    s = re.sub(r"[^A-Z0-9 .]", " ", s).replace(".", " ")
    return re.sub(r"\s+", " ", s).strip()


def load_map():
    rows = sorted(csv.DictReader(open(os.path.join(REF, "name_map.csv"))), key=lambda r: int(r["order"]))
    return [(r["scope"], re.compile(r["pattern"]), r["company_id"]) for r in rows]


def match(name, scope, rules):
    n = norm(name)
    n = re.sub(r"^ST CATHERINE S", "ST CATHERINE", n)
    for sc, rx, cid in rules:
        if sc in (scope, "any") and rx.search(n):
            return cid
    return ""


def main():
    d = pd.read_csv(os.path.join(PROCESSED, "long.csv.gz"), keep_default_na=False)
    comp = pd.read_csv(os.path.join(REF, "companies.csv"), keep_default_na=False).set_index("company_id")
    rules = load_map()
    # Known errors in IRA's files (reference/exclusions.csv): dropped, with the reason recorded there.
    for ex in csv.DictReader(open(os.path.join(REF, "exclusions.csv"))):
        bad = d.source_file.str.contains(ex["source_contains"], regex=False) & (d.sheet == ex["sheet"])
        d = d[~bad]
    # which rows to use
    own = d.apply(lambda r: (r.year, r.quarter) in SUMMARY_ONLY, axis=1)
    # The Expenses sheet's per-insurer commission and management expenses fill those two measures
    # where the class tables leave them out (life 2020-2023, for example); class tables win otherwise.
    exp = ((d.table_layout == "summary_table") & d.sheet.str.contains("xpens|ummary", case=False)
           & ~d.table_title.str.contains("grand|industry", case=False) & ~own
           & d.measure.isin(["commission", "management_expenses"]))
    d = d[((d.table_layout == "class_table") & ~own) | ((d.table_layout == "summary_table") & own) | exp].copy()
    d["fill"] = exp[d.index].astype(int)
    t = d.table_title.str.lower()
    for pat, sg in [(r"non[- ]?life|general", "non_life"), (r"hmo", "hmo"), (r"micro", "micro"), (r"\blife\b", "life")]:
        hit = (d.fill == 1) & (d.segment_hint == "") & t.str.contains(pat)
        d.loc[hit, "segment_hint"] = sg
    # summary tables: segment comes from the company
    d["scope"] = d["segment_hint"].replace({"health_insurer": "non_life", "": "any"})
    # A summary table with no segment in its title: the segment is the one most of its insurers belong to.
    blank = d["scope"] == "any"
    for (f, sh, tr), names in d[blank & (d.is_total == 0)].groupby(["source_file", "sheet", "table_row"]).raw_name:
        votes = {}
        for n in names.unique():
            hits = {sc for sc in ("life", "non_life", "hmo", "micro") if match(n, sc, rules)}
            if {"life", "micro"} <= hits:  # a life insurer's own name: its micro rules are secondary
                hits.discard("micro")
            only = {sc for sc in hits if not any(r[0] == "any" and r[1].search(norm(n)) for r in rules)}
            for sc in (only or (hits if len(hits) == 1 else set())):
                votes[sc] = votes.get(sc, 0) + 1
            if len(hits) == 1:
                votes[next(iter(hits))] = votes.get(next(iter(hits)), 0) + 1
        if votes:
            sel = blank & (d.source_file == f) & (d.sheet == sh) & (d.table_row == tr)
            d.loc[sel, "scope"] = max(votes, key=votes.get)
            d.loc[sel, "segment_hint"] = max(votes, key=votes.get)
    cache = {}
    ids = []
    for n, sc, tot in zip(d.raw_name, d.scope, d.is_total):
        if tot:
            ids.append("_total")
            continue
        k = (n, sc)
        if k not in cache:
            cache[k] = match(n, sc, rules)
        ids.append(cache[k])
    d["company_id"] = ids
    unmapped = d[(d.company_id == "")].groupby(["raw_name", "segment_hint"]).agg(
        first=("year", "min"), last=("year", "max"), values=("value", "size")).reset_index()
    unmapped.to_csv(os.path.join(VALIDATION, "unmapped_names.csv"), index=False)
    d = d[(d.company_id != "") & (d.company_id != "_life_in_nonlife_sheet")]
    home = d.company_id.map(lambda c: comp.loc[c, "segment"] if c in comp.index else "")
    seg = d.segment_hint.replace({"health_insurer": "non_life"})
    # HMO and micro-insurers keep their own segment wherever they are printed; a summary row takes the company's.
    seg = seg.where(~home.isin(["hmo", "micro"]), home)
    seg = seg.where(seg != "", home)
    d["segment"] = seg
    d = d[d.segment.isin(["life", "non_life", "hmo", "micro"]) & (d.line != "")]
    d["value_ugx"] = d["value"] * 1000.0
    d["comparative"] = ((d.col_year != d.year) | (d.col_quarter != d.quarter)).astype(int)
    d["period_year"], d["period_quarter"] = d.col_year, d.col_quarter
    # comparatives only where no own-period figure exists for that segment and period
    have = set(zip(d.loc[d.comparative == 0, "segment"], d.loc[d.comparative == 0, "period_year"],
                   d.loc[d.comparative == 0, "period_quarter"]))
    keep = (d.comparative == 0) | pd.Series([(s, y, q) not in have for s, y, q in zip(d.segment, d.period_year, d.period_quarter)], index=d.index)
    d = d[keep]
    # one value per company, segment, period, line and measure: own period first, latest file first
    d = d.sort_values(["comparative", "fill", "year", "quarter"], ascending=[True, True, False, False])
    key = ["segment", "company_id", "period_year", "period_quarter", "line", "measure"]
    dups = d[d.duplicated(key, keep=False)]
    d = d.drop_duplicates(key, keep="first")
    # same company printed twice in one table (e.g. two Jubilee Health rows): summed above via the first? report it
    dups.to_csv(os.path.join(VALIDATION, "duplicate_values.csv.gz"), index=False)
    d = d.rename(columns={"period_year": "p_year", "period_quarter": "p_quarter"})
    d["stream_id"] = d.company_id.map(lambda c: comp.loc[c, "stream_id"] if c in comp.index else c)
    d["display_name"] = d.company_id.map(lambda c: comp.loc[c, "display_name"] if c in comp.index else "Industry total (printed)")
    # single quarter from year to date
    d = d.sort_values(["segment", "company_id", "line", "measure", "p_year", "p_quarter"])
    g = d.groupby(["segment", "company_id", "line", "measure", "p_year"], sort=False)
    prev_v, prev_q = g["value_ugx"].shift(1), g["p_quarter"].shift(1)
    d["q_value_ugx"] = None
    d.loc[d.p_quarter == 1, "q_value_ugx"] = d.loc[d.p_quarter == 1, "value_ugx"]
    ok = (d.p_quarter > 1) & (prev_q == d.p_quarter - 1)
    d.loc[ok, "q_value_ugx"] = (d.value_ugx - prev_v)[ok]
    cols = ["segment", "company_id", "stream_id", "display_name", "p_year", "p_quarter", "line", "measure",
            "value_ugx", "q_value_ugx", "comparative", "raw_name", "source_file", "sheet", "row", "table_title", "column_label"]
    d[cols].to_csv(os.path.join(PROCESSED, "panel.csv.gz"), index=False)
    print(f"panel {len(d)} values; {d.company_id.nunique() - 1} companies; unmapped names {len(unmapped)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
