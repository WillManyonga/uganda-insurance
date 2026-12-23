"""Read every IRA Uganda quarterly workbook into one long table of values as printed.

IRA publishes one workbook a quarter ("Industry Performance - Life and Non-life"). Two layouts occur:
  * class tables: one table per measure (gross premium, premium ceded, net premium, net earned premium,
    incurred claims, gross claims, commission, management expenses, ...), insurers down the rows and
    classes of business across;
  * summary tables (Q1 2019, Q1-Q2 2024): insurers down the rows and measures across, totals only.
Every table is found by its header row (a cell reading "Company"); its title is the text just above.
The segment (life, non-life, HMO, micro-insurer) comes from the sheet name or title, and for summary
tables from the insurers listed in it (reference/companies.csv).

Output: data/processed/long.csv.gz with one row per file, table, insurer and column, plus
validation/table_inventory.csv listing every table seen and how it was read.
"""
import csv
import glob
import gzip
import os
import re
import sys

from .common import PROCESSED, RAW, VALIDATION, classify_column, classify_measure, num, segment_of_sheet

HDR = re.compile(r"^\s*(company|companies|insurer|name of (the )?(insurer|company)|insurance company)\s*$", re.I)
STOP = re.compile(r"^\s*(total|grand total|av\.?\s|av\.|average|industry total|sub[- ]?total)", re.I)
FIELDS = ["year", "quarter", "source_file", "sheet", "table_row", "row", "table_title", "table_layout", "segment_hint",
          "measure", "raw_name", "is_total", "column_label", "line", "col_year", "col_quarter", "value"]


def rows_of(path):
    if path.endswith(".xls"):
        import xlrd
        wb = xlrd.open_workbook(path)
        for sh in wb.sheets():
            yield sh.name, [sh.row_values(i) for i in range(sh.nrows)]
    else:
        import openpyxl
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        for ws in wb.worksheets:
            yield ws.title, [list(r) for r in ws.iter_rows(values_only=True)]
        wb.close()


def text(c):
    if c is None:
        return ""
    if isinstance(c, float) and c.is_integer():
        return str(int(c))
    return re.sub(r"\s+", " ", str(c)).strip()


def title_above(rows, i):
    for k in range(i - 1, max(-1, i - 6), -1):
        t = [text(c) for c in rows[k] if isinstance(c, str) and len(text(c)) >= 3
             and not re.search(r"amount|ushs|'000|000'|^total$|^no$|^column\d*$", text(c), re.I)]
        if t:
            return max(t, key=len)
    return ""


def col_period(label, year, quarter):
    """Which period a column holds: 'Q2 2025', 'Q4, 2017 Total', '2018', ... Default: the file's own."""
    m = re.search(r"Q\s*([1-4])\W*(20\d\d)", label, re.I)
    if m:
        return int(m.group(2)), int(m.group(1))
    m = re.search(r"(20\d\d)", label)
    if m:
        return int(m.group(1)), quarter
    return year, quarter


def read_file(path, year, quarter, out, inv):
    src = os.path.relpath(path, RAW)
    for sheet, rows in rows_of(path):
        seg_sheet = segment_of_sheet(sheet)
        for i, r in enumerate(rows):
            js = [j for j, c in enumerate(r[:5]) if isinstance(c, str) and HDR.match(c)]
            if not js:
                continue
            j = js[0]
            title = title_above(rows, i)
            labels = [text(c) for c in r]
            # a second header line directly below (old expense tables) is folded in
            if seg_sheet in ("skip", "reinsurer"):
                continue
            measure_t = None if seg_sheet == "expenses" else classify_measure(title)
            seg = segment_of_sheet(title)
            seg = seg if seg not in (None, "expenses", "skip") else (seg_sheet if seg_sheet != "expenses" else None)
            if measure_t == "skip":
                inv.append(dict(source_file=src, sheet=sheet, row=i + 1, title=title, layout="ratio_table_skipped",
                                measure="", segment=seg or "", rows=0, columns=""))
                continue
            cols = []
            for k in range(j + 1, len(labels)):
                lab = labels[k]
                if not lab:
                    continue
                col_measure = classify_measure(lab) if not measure_t else None
                line = classify_column(lab, seg) if measure_t else ("total" if col_measure and col_measure != "skip" else "skip")
                cols.append((k, lab, line, col_measure))
            layout = "class_table" if measure_t else ("summary_table" if any(c[3] for c in cols) else "unknown")
            # IRA sometimes mislabels the current-period total column (Q2 2021 says "Q1, 2021 Total"):
            # the first total column of a class table is always the file's own quarter.
            first_total = next((c[0] for c in cols if c[2] == "total"), None)
            n = 0
            for k in range(i + 1, len(rows)):
                rr = rows[k]
                name = text(rr[j]) if j < len(rr) else ""
                if not name:
                    if k + 1 < len(rows) and not any(text(c) for c in rows[k + 1][:j + 3]) and n:
                        break
                    continue
                if HDR.match(name):
                    break
                total = bool(STOP.match(name))
                if not total and re.fullmatch(r"[\d.]+", name):
                    continue
                for kk, lab, line, cm in cols:
                    v = num(rr[kk]) if kk < len(rr) else None
                    if v is None:
                        continue
                    meas = measure_t or cm
                    if not meas or meas == "skip" or line == "skip":
                        continue
                    if layout != "class_table" or kk == first_total:
                        cy, cq = year, quarter
                    else:
                        cy, cq = col_period(lab, year, quarter)
                    out.append(dict(year=year, quarter=quarter, source_file=src, sheet=sheet, table_row=i + 1, row=k + 1,
                                    table_title=title, table_layout=layout, segment_hint=seg or "",
                                    measure=meas, raw_name=name, is_total=int(total), column_label=lab,
                                    line=line or "", col_year=cy, col_quarter=cq, value=v))
                n += 1
                if total:
                    break
            inv.append(dict(source_file=src, sheet=sheet, row=i + 1, title=title, layout=layout,
                            measure=measure_t or "per column", segment=seg or "", rows=n,
                            columns=" | ".join(c[1] for c in cols)[:300]))


def main():
    files = sorted(glob.glob(os.path.join(RAW, "quarterly", "*", "*.xls*")))
    out, inv = [], []
    for p in files:
        m = re.search(r"(20\d\d)Q([1-4])", os.path.basename(p))
        if not m:
            continue
        read_file(p, int(m.group(1)), int(m.group(2)), out, inv)
    os.makedirs(PROCESSED, exist_ok=True)
    with gzip.open(os.path.join(PROCESSED, "long.csv.gz"), "wt", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(out)
    with open(os.path.join(VALIDATION, "table_inventory.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["source_file", "sheet", "row", "title", "layout", "measure", "segment", "rows", "columns"])
        w.writeheader()
        w.writerows(inv)
    print(f"{len(files)} workbooks, {len(inv)} tables, {len(out)} values")
    return 0


if __name__ == "__main__":
    sys.exit(main())
