"""Download IRA Uganda quarterly industry workbooks that are not yet in data/raw.

IRA publishes each quarter on a WordPress Download Manager page under
https://ira.go.ug/download/<slug>/ ; the page holds a `?wpdmdl=` link to the file.
Add the new quarter's page to reference/sources.csv (period, download_page) and run:

    python scripts/fetch_latest.py
"""
import csv
import os
import re
import sys
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
UA = {"User-Agent": "Mozilla/5.0 (uganda-insurance data refresh)"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def main():
    rows = list(csv.DictReader(open(os.path.join(ROOT, "reference", "sources.csv"))))
    got = 0
    for r in rows:
        if r["status"] == "downloaded" or not r["download_page"]:
            continue
        page = get(r["download_page"]).decode("utf-8", "ignore")
        m = re.search(r'href="([^"]*wpdmdl=[^"]*)"', page)
        if not m:
            print(f"{r['period']}: no download link on {r['download_page']}", file=sys.stderr)
            continue
        link = m.group(1).replace("&amp;", "&")
        ext = ".xls" if re.search(r"\.xls(?!x)", link) else ".xlsx"
        rel = f"data/raw/quarterly/{r['period'][:4]}/UGA_{r['period']}_industry{ext}"
        os.makedirs(os.path.dirname(os.path.join(ROOT, rel)), exist_ok=True)
        data = get(link)
        if len(data) < 1000:
            print(f"{r['period']}: file too small ({len(data)} bytes), skipped", file=sys.stderr)
            continue
        open(os.path.join(ROOT, rel), "wb").write(data)
        r["raw_file"], r["status"] = rel, "downloaded"
        got += 1
        print(f"{r['period']}: {rel} ({len(data):,} bytes)")
    with open(os.path.join(ROOT, "reference", "sources.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["period", "download_page", "raw_file", "status"])
        w.writeheader()
        w.writerows(rows)
    print(f"{got} new file(s)")


if __name__ == "__main__":
    main()
