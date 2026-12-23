"""Views on the panel: checks against IRA's printed totals, ratios, an Excel workbook,
the pan-African standard file and the explorer site's data.

Run after `ugins.extract` and `ugins.panel`.
"""
import datetime as dt
import json
import os

import pandas as pd

from .common import LIFE_LINES, MEASURES, NONLIFE_LINES, PROCESSED, REF, SEGMENTS, SITE, VALIDATION

SEG_ORDER = ["life", "non_life", "hmo", "micro"]
SEG_LABEL = {"life": "Life", "non_life": "Non-life", "hmo": "HMOs", "micro": "Micro-insurers"}
# Periods with no own IRA figures: filled from the next year's comparative column (totals only) or absent.
GAPS = {
    "2018Q1": "IRA's Q1 2018 file is empty: no figures for this quarter.",
    "2020Q3": "IRA published only a narrative report for Q3 2020: life, HMO and micro come from the Q3 2021 "
              "workbook's prior-year column (totals only); non-life is missing because that sheet printed no prior year.",
}
TOTALS_ONLY = {"2019Q1": "IRA printed insurer totals only (no business-line split) for Q1 2019.",
               "2024Q1": "IRA printed insurer totals only (no business-line split) for Q1 2024.",
               "2024Q2": "IRA printed insurer totals only (no business-line split) for Q2 2024."}
STD_LINE = {  # pan-African standard line codes
    "individual_life": "LIFE_INDIVIDUAL", "group_life": "LIFE_GROUP", "credit_life": "LIFE_CREDIT",
    "health": "HEALTH", "annuities_pensions": "LIFE_ANNUITY_PENSION", "deposit_admin_investments": "LIFE_INVESTMENT",
    "funeral": "LIFE_FUNERAL", "motor": "NL_MOTOR", "fire_property": "NL_PROPERTY", "engineering": "NL_ENGINEERING",
    "marine_aviation": "NL_MARINE_AVIATION", "energy": "NL_ENERGY", "liability": "NL_LIABILITY",
    "personal_accident": "NL_PERSONAL_ACCIDENT", "workers_comp": "NL_WORKERS_COMP", "theft": "NL_THEFT",
    "agriculture": "NL_AGRICULTURE", "bonds": "NL_BONDS", "miscellaneous": "NL_MISC", "total": "TOTAL"}


def per(y, q):
    return f"{int(y)}Q{int(q)}"


def load():
    p = pd.read_csv(os.path.join(PROCESSED, "panel.csv.gz"), keep_default_na=False)
    p["period"] = [per(y, q) for y, q in zip(p.p_year, p.p_quarter)]
    return p


def totals_check(p):
    """Sum of insurers vs the Total row IRA printed, for every segment, period and measure (line total)."""
    t = p[p.line == "total"]
    s = t[t.company_id != "_total"].groupby(["segment", "period", "measure"]).value_ugx.sum().rename("sum_of_insurers")
    pr = t[t.company_id == "_total"].groupby(["segment", "period", "measure"]).value_ugx.first().rename("printed_total")
    key = lambda d: d.source_file + "|" + d.sheet + "|" + d.table_title
    comp_tabs = t[t.company_id != "_total"].assign(k=key).groupby(["segment", "period", "measure"]).k.agg(set).rename("ctabs")
    tot_tabs = t[t.company_id == "_total"].assign(k=key).groupby(["segment", "period", "measure"]).k.agg(set).rename("ttabs")
    x = pd.concat([s, pr, comp_tabs, tot_tabs], axis=1).reset_index()
    x["diff_pct"] = (x.sum_of_insurers / x.printed_total - 1) * 100
    note = []
    for r in x.itertuples():
        n = ""
        if r.segment == "non_life" and r.period in ("2021Q3", "2021Q4", "2022Q1", "2022Q2", "2022Q3", "2022Q4"):
            n = "IRA's non-life total excludes Jubilee Health (printed on its own sheet); kept in non-life here"
        elif r.period in GAPS or r.period in TOTALS_ONLY:
            n = GAPS.get(r.period) or TOTALS_ONLY.get(r.period)
        elif isinstance(r.ctabs, set) and isinstance(r.ttabs, set) and r.ctabs == r.ttabs:
            n = "IRA's printed Total row is not the sum of the insurer rows in the same table; the sum of rows is used"
        elif isinstance(r.ctabs, set) and isinstance(r.ttabs, set) and r.ttabs < r.ctabs:
            n = "Includes insurers IRA left out of this table, filled from its Summary or Expenses sheet"
        note.append(n)
    x["note"] = note
    x["status"] = ["ok" if ((r.sum_of_insurers == 0 or pd.isna(r.sum_of_insurers)) and r.printed_total == 0) else "no printed total" if pd.isna(r.printed_total) else
                   ("ok" if abs(r.diff_pct) <= 0.5 else ("explained" if r.note else "check"))
                   for r in x.itertuples()]
    x = x.drop(columns=["ctabs", "ttabs"])
    x.to_csv(os.path.join(VALIDATION, "totals_check.csv"), index=False)
    return x


def streams(p):
    comp = pd.read_csv(os.path.join(REF, "companies.csv"), keep_default_na=False)
    c = p[p.company_id != "_total"]
    g = c.groupby(["segment", "stream_id", "period", "p_year", "p_quarter", "line", "measure"], as_index=False).agg(
        value_ugx=("value_ugx", "sum"), comparative=("comparative", "max"))
    return g, comp


def ratios(g):
    w = g[g.line == "total"].pivot_table(index=["segment", "stream_id", "period", "p_year", "p_quarter"],
                                          columns="measure", values="value_ugx", aggfunc="sum").reset_index()
    for m in MEASURES:
        if m not in w:
            w[m] = float("nan")
    nep, gwp, nwp = w.net_earned_premium, w.gross_premium, w.net_premium
    w["loss_ratio"] = w.net_incurred_claims / nep.where(nep > 0)
    w["risk_loss_ratio"] = w.net_incurred_claims / nwp.where(nwp > 0)
    w["commission_ratio"] = w.commission / nep.where(nep > 0)
    w["expense_ratio"] = w.management_expenses / nep.where(nep > 0)
    w["combined_ratio"] = w.loss_ratio + w.commission_ratio + w.expense_ratio
    w["retention"] = nwp / gwp.where(gwp > 0)
    seg_tot = w.groupby(["segment", "period"]).gross_premium.transform("sum")
    w["market_share"] = w.gross_premium / seg_tot.where(seg_tot > 0)
    w["rank"] = w.groupby(["segment", "period"]).gross_premium.rank(ascending=False, method="min")
    return w


def site_json(g, comp, chk):
    periods = sorted(g.period.unique(), key=lambda s: (int(s[:4]), int(s[-1])))
    labels = {"life": {k: v for k, v in LIFE_LINES.items()}, "non_life": NONLIFE_LINES,
              "hmo": {"health": "Health / medical", "total": "Total"},
              "micro": {k: LIFE_LINES[k] for k in ("individual_life", "group_life", "health", "funeral", "total")}}
    lines = sorted({l for d in labels.values() for l in d})
    meas = list(MEASURES)
    sid = sorted(g.stream_id.unique())
    st = {}
    for s in sid:
        cs = comp[comp.stream_id == s]
        cur = cs[cs.status.isin(["active"])]
        name = (cur if len(cur) else cs).iloc[-1].display_name if len(cs) else s
        seen = g[g.stream_id == s]
        st[s] = {"name": name, "group": (cs.group.iloc[0] if len(cs) else ""),
                 "segments": sorted(seen.segment.unique(), key=SEG_ORDER.index),
                 "first": min(seen.period, key=lambda x: (int(x[:4]), int(x[-1]))),
                 "last": max(seen.period, key=lambda x: (int(x[:4]), int(x[-1]))),
                 "companies": [{"id": r.company_id, "name": r.display_name, "segment": r.segment,
                                "status": r.status, "notes": r.notes} for r in cs.itertuples()]}
    pi = {p: i for i, p in enumerate(periods)}
    li = {l: i for i, l in enumerate(lines)}
    mi = {m: i for i, m in enumerate(meas)}
    si = {s: i for i, s in enumerate(sid)}
    gi = {s: i for i, s in enumerate(SEG_ORDER)}
    rows = [[gi[r.segment], si[r.stream_id], pi[r.period], li[r.line], mi[r.measure], round(r.value_ugx / 1e6, 1)]
            for r in g.itertuples() if r.value_ugx == r.value_ugx]
    comp_periods = sorted({(r.segment, r.period) for r in g[g.comparative == 1].itertuples()})
    out = {"built": dt.date.today().isoformat(), "units": "UGX million, year to date", "source":
           "Insurance Regulatory Authority of Uganda (IRA), quarterly industry performance workbooks",
           "periods": periods, "segments": SEG_ORDER, "segment_labels": SEG_LABEL, "lines": lines,
           "line_labels": labels, "measures": meas, "measure_labels": MEASURES, "stream_ids": sid, "streams": st,
           "rows": rows, "gaps": GAPS, "totals_only": TOTALS_ONLY,
           "comparative_fill": [f"{SEG_LABEL[s]} {p}" for s, p in comp_periods],
           "check": {"ok": int((chk.status == "ok").sum()), "explained": int((chk.status == "explained").sum()),
                     "check": int((chk.status == "check").sum())}}
    os.makedirs(os.path.join(SITE, "data"), exist_ok=True)
    with open(os.path.join(SITE, "data", "uganda.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    return out


def standard(p, comp):
    c = p[p.company_id != "_total"].copy()
    grp = comp.set_index("company_id").group
    s = pd.DataFrame({
        "country_iso3": "UGA", "regulator": "IRA Uganda", "segment": c.segment, "company_id": c.company_id,
        "company_name": c.display_name, "stream_id": c.stream_id, "group": c.company_id.map(grp).fillna(""),
        "period": c.period, "year": c.p_year, "quarter": c.p_quarter, "basis": "YTD",
        "line_code": c.line.map(STD_LINE).fillna(c.line.str.upper()), "line_local": c.line, "measure": c.measure,
        "value_lcu": c.value_ugx, "value_q_lcu": c.q_value_ugx, "currency": "UGX",
        "from_comparative": c.comparative, "source_file": c.source_file})
    os.makedirs(os.path.join(PROCESSED, "..", "standard"), exist_ok=True)
    s.to_csv(os.path.join(PROCESSED, "..", "standard", "UGA_insurance_standard.csv.gz"), index=False)
    return s


def workbook(g, w, comp, chk):
    path = os.path.join(PROCESSED, "uganda_insurance.xlsx")
    names = {r.stream_id: r.display_name for r in comp.itertuples()}
    with pd.ExcelWriter(path, engine="openpyxl") as x:
        readme = pd.DataFrame({"Uganda insurance panel": [
            "Source: IRA Uganda quarterly industry performance workbooks (life and non-life), 2017 Q2 to latest.",
            "Amounts in UGX, year to date (Q4 = full year). Unaudited regulatory returns.",
            "Companies are joined into continuous 'streams' across renames and mergers (see companies sheet).",
            "Loss ratio = net incurred claims / net earned premium. Risk loss ratio = net incurred claims / net written premium.",
            "Combined ratio = loss ratio + commission / NEP + management expenses / NEP.",
            *[f"Gap {k}: {v}" for k, v in GAPS.items()], *[f"{k}: {v}" for k, v in TOTALS_ONLY.items()],
            f"Built {dt.date.today().isoformat()}."]})
        readme.to_excel(x, sheet_name="README", index=False)
        m = g[g.line == "total"].pivot_table(index=["segment", "stream_id", "period"], columns="measure",
                                               values="value_ugx", aggfunc="sum").reset_index()
        m.insert(2, "name", m.stream_id.map(names))
        m.to_excel(x, sheet_name="insurer_totals", index=False)
        w2 = w.copy()
        w2.insert(2, "name", w2.stream_id.map(names))
        w2.to_excel(x, sheet_name="ratios", index=False)
        mk = g[g.line == "total"].groupby(["segment", "period", "measure"]).value_ugx.sum().unstack().reset_index()
        mk.to_excel(x, sheet_name="market_totals", index=False)
        ln = g[g.line != "total"].groupby(["segment", "period", "line", "measure"]).value_ugx.sum().unstack().reset_index()
        ln.to_excel(x, sheet_name="market_by_line", index=False)
        comp.to_excel(x, sheet_name="companies", index=False)
        chk.to_excel(x, sheet_name="totals_check", index=False)
    return path


def main():
    p = load()
    chk = totals_check(p)
    g, comp = streams(p)
    w = ratios(g)
    w.to_csv(os.path.join(PROCESSED, "ratios.csv.gz"), index=False)
    out = site_json(g, comp, chk)
    standard(p, comp)
    workbook(g, w, comp, chk)
    print(f"views: {len(out['rows'])} site rows, {len(out['periods'])} periods, {len(out['streams'])} streams; "
          f"totals check {chk.status.value_counts().to_dict()}")


if __name__ == "__main__":
    main()
