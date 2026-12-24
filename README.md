# uganda-insurance

Company-level quarterly panel of Uganda's insurance industry: **life, non-life (general), HMOs and micro-insurers**. It is rebuilt from the Insurance Regulatory Authority of Uganda's (IRA) quarterly *Industry Performance – Life and Non-life* workbooks, Q3 2017 to the latest quarter. It is the Uganda instance of the pan-African insurance dataset and follows the approach of the Kenya repo.

**Country profile:** [COUNTRY_PROFILE.md](COUNTRY_PROFILE.md) has the main indicators, premium by class and every insurer's premium for the latest two years, in local currency and US dollars. The [explorer](https://claude.ai/artifact/1dkiubCXwvxZquTdBNuR85)'s Country profile page shows the same for every year, and `data/processed/country_profile.csv` holds the table. Rebuild with `python tools/country_profile.py`.

**Registered companies:** the explorer lists insurers and reinsurers by year on one page, and brokers and other licensed firms on another, one type at a time. `reference/register.csv` holds the names as printed, with the source; `reference/register_counts.csv` holds the numbers the regulator (or insurers' federation) published; `data/processed/register.csv` is the joined table. `reference/register_aliases.csv` holds the names joined by hand (renames and spellings); correct it there if a link is wrong. The `basis` column says where a name comes from: `register` is a printed list for that year, `filings` or `returns` means the insurer reported figures for the year (used when no list is available, so a licensed company that did not report is missing), and `licence_date` means the year was worked out from the licence date on a later list (so companies that have since closed are missing). Individual agents are counted, not named. Rebuild with `python tools/register.py`.

**Filled gaps (asterisk):** for a year with no published list of a type of company, a company is added when it is on both the last list before the gap and the first list after it. These rows have the basis `filled` and carry an asterisk in the explorer. Gaps longer than two years are left empty; the limit is in `reference/register_options.csv`. A firm that joined or left inside the gap is missing, so the filled number is a minimum. An insurer left off a published list is also added if it reported figures for that year and is in the data before and after. Filled rows are never used to work out who joined or left. Used for 2021, and for Liberty General in 2020.

## What is in it

| Path | What |
|---|---|
| `data/raw/quarterly/YYYY/UGA_YYYYQn_industry.xlsx` | IRA's workbooks as downloaded (35 quarters) |
| `data/processed/long.csv.gz` | Every number read from every class table, with its sheet, table title, row and column label |
| `data/processed/panel.csv.gz` | One value per segment × company × quarter × business line × measure, in UGX, year to date, plus the single quarter (`q_value_ugx`) |
| `data/processed/ratios.csv.gz` | Per insurer and quarter: loss, risk loss, commission, expense and combined ratios, retention, market share, rank |
| `data/processed/uganda_insurance.xlsx` | The same in one workbook: insurer totals, ratios, market totals, market by line, companies, totals check |
| `data/standard/UGA_insurance_standard.csv.gz` | Pan-African standard layout: country, regulator, segment, company, group, period, basis, standard line code, measure, local-currency value |
| `site/` | The explorer page (index.html, app.js, data/uganda.json) |
| `reference/companies.csv` | Every reporting entity, its continuous "stream" across renames and mergers, group, status and history notes |
| `reference/name_map.csv` | Ordered patterns that map the names IRA prints to company ids, scoped by segment |
| `reference/exclusions.csv` | Sheets in IRA's files that are known to be wrong, with the reason |
| `reference/sources.csv` | Each quarter's IRA download page, file and status |
| `validation/` | Table inventory, unmapped names (none), duplicates, and the check of every total against IRA's printed Total row |

**Segments.** `life`, `non_life`, `hmo`, `micro`.

**Lines.**
- Life: individual life, group life, group credit, health/medical, annuities & personal pensions, deposit admin / unit & non-linked.
- Non-life: motor, health & medical, fire, engineering, marine & aviation, energy, liability, personal accident, workers' compensation, theft, agriculture, bonds, miscellaneous.

**Measures.** Gross written premium, premium ceded, net written premium, net earned premium, net incurred claims, gross claims, commission, management expenses, underwriting result.

## Definitions

- Amounts are **year to date** in UGX (IRA prints UGX '000); Q4 is the full year. Unaudited.
- **Loss ratio** = net incurred claims ÷ net earned premium (IRA's basis).
- **Risk loss ratio** = net incurred claims ÷ net written premium (the Kenya-style measure).
- **Combined ratio** = (net incurred claims + commission + management expenses) ÷ net earned premium.

## Coverage and known gaps

- **2018 Q1:** IRA's file is empty.
- **2020 Q3:** IRA published only a narrative PDF.
  - Life, HMO and micro totals come from the Q3 2021 workbook's prior-year column.
  - Non-life is missing.
- **2019 Q1, 2024 Q1, 2024 Q2:** IRA printed insurer totals only, with no business-line split.
- **2017 Q2 and 2018 Q2:** totals come from the following year's comparative columns.
- **Commission and management expenses:** taken from IRA's Summary and Expenses sheets wherever the class tables leave them out. Life is incomplete for 2018–2020.
- **Jubilee Health:** counted in non-life throughout. In 2021–2022 IRA showed it on its own sheet, so IRA's non-life totals for those quarters are lower by its premium.
- **AAR:** an HMO until 2024, then a non-life insurer from 2025. It is one stream across both segments.
- **Renames:**
  - UAP → Old Mutual: approved 15 Jul 2025, rebranded 8 Oct 2025.
  - Sanlam → SanlamAllianz: brand from 28 Oct 2025.
- **SanlamAllianz General:** Sanlam General and Jubilee Allianz General merged into SanlamAllianz General in 2025. All three form one stream.
- **IRA's own errors:** IRA's printed Total rows sometimes do not add up. Examples are the life net premium totals from Q3 2024 and life management expenses in Q2–Q3 2025. The sum of insurer rows is used, and every case is listed in `validation/totals_check.csv`.
- **Gross premium:** every quarter agrees with IRA's printed total to within 0.5%, apart from the Jubilee Health cases above.

## Rebuild

```bash
pip install -r requirements.txt
python scripts/fetch_latest.py   # downloads quarters listed in reference/sources.csv that are not yet in data/raw
scripts/build.sh                 # extract -> panel -> views
pytest -q
```

To add a quarter, put IRA's download page for it in `reference/sources.csv` with status `not downloaded`, then run the three commands. `.github/workflows/refresh.yml` does this on the 1st and 15th of each month and commits any change.

If IRA prints a new company name, `validation/unmapped_names.csv` lists it. Add a pattern to `reference/name_map.csv`, and the company to `reference/companies.csv` if it is new.

Source: Insurance Regulatory Authority of Uganda, https://ira.go.ug (statistics → quarterly industry performance).
