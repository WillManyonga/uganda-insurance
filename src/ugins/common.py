"""Paths, label classification and number parsing for the IRA Uganda workbooks."""
import os
import re

ROOT = os.environ.get("UGINS_ROOT", os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
REF = os.path.join(os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")), "reference")
RAW = os.path.join(ROOT, "data", "raw")
PROCESSED = os.path.join(ROOT, "data", "processed")
VALIDATION = os.path.join(ROOT, "validation")
SITE = os.path.join(ROOT, "site")
for _d in (RAW, PROCESSED, VALIDATION):
    os.makedirs(_d, exist_ok=True)

SEGMENTS = {"life": "Life", "non_life": "Non-life (general)", "hmo": "Health membership organisations",
            "micro": "Micro-insurers", "health_insurer": "Health insurers"}

LIFE_LINES = {"individual_life": "Individual life", "group_life": "Group life", "credit_life": "Group credit",
              "health": "Health / medical", "annuities_pensions": "Annuities & personal pensions",
              "deposit_admin_investments": "Deposit admin, unit & non-linked", "funeral": "Funeral",
              "total": "Total"}
NONLIFE_LINES = {"motor": "Motor", "health": "Health & medical", "fire_property": "Fire", "engineering": "Engineering",
                 "marine_aviation": "Marine & aviation", "energy": "Energy", "liability": "Liability",
                 "personal_accident": "Personal accident", "workers_comp": "Workers' compensation",
                 "theft": "Theft / burglary", "agriculture": "Agriculture", "bonds": "Bonds",
                 "miscellaneous": "Miscellaneous", "total": "Total"}
MEASURES = {"gross_premium": "Gross written premium", "ceded_premium": "Reinsurance premium ceded",
            "net_premium": "Net written premium", "net_earned_premium": "Net earned premium",
            "net_incurred_claims": "Net incurred claims", "gross_claims": "Gross claims",
            "claims_paid": "Claims paid", "commission": "Commission", "management_expenses": "Management expenses",
            "underwriting_result": "Underwriting profit / loss"}


def segment_of_sheet(name):
    s = (name or "").lower()
    if re.search(r"non\s*cumm", s):
        return "skip"
    if re.search(r"expen", s):
        return "expenses"
    if re.search(r"non[\s-]*life|nonlife|non life", s):
        return "non_life"
    if re.search(r"\bhmo|health membership", s):
        return "hmo"
    if re.search(r"micro", s):
        return "micro"
    if re.search(r"health insurer|jubilee health", s):
        return "health_insurer"
    if re.search(r"uganda re|kenya re|reinsurer", s):
        return "reinsurer"
    if re.search(r"\blife\b", s):
        return "life"
    return None


def classify_measure(t):
    s = (t or "").lower()
    if not s:
        return None
    if re.search(r"ratio|market share|growth|percentage|%|expense ratio|number|policies", s):
        return "skip"
    if re.search(r"gross claims", s):
        return "gross_claims"
    if re.search(r"incurred claim", s):
        return "net_incurred_claims"
    if re.search(r"claims\s*\(?\s*paid|claims paid|total claims", s):
        return "claims_paid"
    if re.search(r"net earned", s):
        return "net_earned_premium"
    if re.search(r"net (written )?premium|net written", s):
        return "net_premium"
    if re.search(r"ceded|reinsurance premium|re-insurance", s):
        return "ceded_premium"
    if re.search(r"gross (written )?prem|gross written", s):
        return "gross_premium"
    if re.search(r"commission", s):
        return "commission"
    if re.search(r"management exp", s):
        return "management_expenses"
    if re.search(r"underwriting", s):
        return "underwriting_result"
    return None


def classify_column(label, seg):
    s = (label or "").lower().strip()
    if re.search(r"growth|share|ratio|%|percent|change|^no\.?$", s):
        return "skip"
    if re.search(r"t[o0]tal", s) or re.search(r"premium\s+20\d\d$", s) or re.fullmatch(r"(q\s*[1-4]\W*)?20\d\d", s) or re.fullmatch(r"q[1-4],?\s*20\d\d", s):
        return "total"
    if seg in ("life", "micro"):
        rules = [(r"individual funeral|group funeral|funeral", "funeral"), (r"credit", "credit_life"),
                 (r"individual", "individual_life"), (r"group", "group_life"), (r"health|medical", "health"),
                 (r"annuit|pension", "annuities_pensions"), (r"other|dap|deposit|unit|link", "deposit_admin_investments")]
    else:
        rules = [(r"aviation|marine", "marine_aviation"), (r"engineer", "engineering"), (r"energy|oil|petrol", "energy"),
                 (r"liabil", "liability"), (r"motor", "motor"), (r"accident", "personal_accident"),
                 (r"work", "workers_comp"), (r"health|medical", "health"), (r"theft|burglar", "theft"),
                 (r"fire", "fire_property"), (r"agric", "agriculture"), (r"bond", "bonds"), (r"misc", "miscellaneous")]
        if re.search(r"misc\.? accident", s):
            return "miscellaneous"
    for rx, line in rules:
        if re.search(rx, s):
            return line
    return None


def num(v):
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(",", "")
    if not s or s in ("-", "—") or s.startswith("#"):
        return None
    neg = s.startswith("(") and s.endswith(")")
    s = s.strip("()")
    try:
        x = float(s)
    except ValueError:
        return None
    return -x if neg else x
