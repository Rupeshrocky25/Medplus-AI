# MEDPULSE AI — Data Dictionary & Schema Specification

> **Synthetic Dataset Disclosure:** Source: Hackathon synthetic health-system scenario dataset. Operational performance, workforce, and expenditure values are simulated.

## 1. Star-Schema Relational Model

| Table | Role | Expected Rows (Baseline) | Primary Key | Foreign Keys |
| :--- | :--- | :---: | :--- | :--- |
| `country` | Dimension — national health system attributes | 32 | `country_id` | — |
| `date` | Dimension — quarterly calendar & pandemic phases | 28 | `date_id` | — |
| `health_system` | Dimension — sub-national regional health systems | 212 | `system_id` | `country_id → country.country_id` |
| `health_performance` | Fact — quarterly operational, clinical & expenditure indicators | 5,936 | `perf_id` (unique `(system_id, date_id)`) | `system_id → health_system.system_id`, `country_id → country.country_id`, `date_id → date.date_id` |
| `workforce` | Fact — annual Q4 staffing, vacancy, burnout & international recruitment | 1,484 | `workforce_id` (unique `(system_id, date_id)`) | `system_id → health_system.system_id`, `country_id → country.country_id`, `date_id → date.date_id` |

### Cross-Table Consistency Rule
Every row in `health_performance` and `workforce` must satisfy `row.country_id === health_system[row.system_id].country_id`. Uploads violating primary keys, composite uniqueness, foreign keys, country-system consistency, or valid numeric ranges are rejected during staging without modifying the active dataset.

## 2. Pandemic Phase Definitions (`date` table)

- **Pre-Pandemic:** `2018 Q1 – 2020 Q1` (9 quarters)
- **Acute Pandemic:** `2020 Q2 – 2021 Q3` (6 quarters, `is_acute_pandemic = 1`)
- **Recovery:** `2021 Q4 – 2022 Q4` (5 quarters)
- **Post-Pandemic:** `2023 Q1 – 2024 Q4` (8 quarters)

## 3. Table Field Specifications

### 3.1 `country` (`country_b8d0a646.csv`)
- `country_id` (int, PK), `iso3` (3-letter ISO code), `country_name` (string), `who_region` (string), `income_group` (string), `is_oecd_member` (0/1), `is_eu_member` (0/1), `healthcare_model` (string), `population_millions` (float > 0).

### 3.2 `date` (`date_d96c5d6a.csv`)
- `date_id` (int, PK), `quarter_start_date` (YYYY-MM-DD), `quarter_end_date` (YYYY-MM-DD), `year` (int), `quarter` (1–4), `year_quarter` (e.g. `2020 Q2`), `uk_fiscal_year` (string), `pandemic_phase` (string), `is_acute_pandemic` (0/1).

### 3.3 `health_system` (`health_system_32053d23.csv`)
- `system_id` (int, PK), `country_id` (int, FK), `system_code` (string), `system_name` (string), `area_type` (string), `population_thousands` (float > 0), `hospitals_count` (int >= 0).

### 3.4 `health_performance` (`fact_health_performance_81708649.csv` — Quarterly)
- `perf_id` (int, PK), `system_id` (int, FK), `country_id` (int, FK), `date_id` (int, FK)
- `beds_per_1000` (physical hospital beds per 1,000 population — NOT automatically equivalent to staffed operational beds)
- `icu_occupancy_pct` (0–100% ICU bed utilization)
- `ed_4hr_pct` (0–100% emergency department encounters seen/admitted/discharged within 4 hours; higher is better)
- `elective_wait_weeks` (median/mean elective waiting time in weeks; lower is better)
- `excess_mortality_per_100k` (excess deaths per 100,000; can be negative, zero, or positive; relative % change is suppressed when baseline <= 0)
- `mortality_per_1000` (crude all-cause mortality per 1,000 population — not age-standardized)
- `readmission_30d_pct` (0–100% 30-day hospital readmission rate)
- `avg_length_of_stay_days` (average hospital length of stay in days)
- `cardiovascular_prevalence_pct` (0–100% cardiovascular disease prevalence)
- `diabetes_prevalence_pct` (0–100% diabetes prevalence)
- `cancer_incidence_per_100k` (recorded/diagnosed cancer incidence per 100,000 — reflects diagnostic screening & registry capacity as well as true disease incidence)
- `respiratory_illness_pct` (0–100% primary/acute respiratory illness presentation rate)
- `health_spend_per_capita_usd` (health expenditure in USD per capita; quarterly panel column in `health_performance`)

### 3.5 `workforce` (`workforce_6fed8883.csv` — Annual Q4 Observations Only)
- `workforce_id` (int, PK), `system_id` (int, FK), `country_id` (int, FK), `date_id` (int, FK — always corresponds to `quarter = 4`: 2018 Q4 through 2024 Q4; 7 annual points × 212 systems = 1,484 rows), `survey_year` (int)
- `doctors_per_1000` (physicians per 1,000 population)
- `nurses_per_1000` (nurses per 1,000 population)
- `vacancy_rate_pct` (0–100% unfilled clinical posts)
- `burnout_index` (0–100 composite workforce stress indicator)
- `international_recruit_pct` (0–100% share of clinical workforce recruited internationally)

## 4. Aggregation & Epistemic Rules

- **Population-Weighted Mean (Default):** Weights each regional health-system row by `health_system.population_thousands`. Note that India and China represent 57.8% of total 32-country population.
- **Simple Mean (Optional Toggle):** Unweighted arithmetic mean across included observations or countries.
- **Quarterly vs Annual Alignment:** Workforce observations are strictly annual (Q4) and are never linearly interpolated across Q1–Q3. When a user filters to a window containing no Q4 dates, workforce KPIs explicitly return `null` (`N/A`) rather than `0`.
- **Missing Operational Domains:** The dataset does **not** contain medicine inventories, expiry lots, procurement orders, supplier lead times, hospital electricity/water meters, clinical waste tonnages, or greenhouse gas emissions. SupplyGuard and GreenCare therefore operate strictly on transparent user-entered scenario assumptions.
