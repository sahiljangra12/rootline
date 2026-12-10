# Rootline

**Climate risk and aid finder for American farms.** A Sahil Lab project.

Pick any farm in the United States and a crop. Rootline downloads 45 years of that point's daily weather and, entirely in the browser:

1. **Risk report:** how often spring frost, drought, heat and downpours would have hurt this crop, the 1-in-10-year extremes, and whether each hazard is trending worse (OLS slope per decade with a t-test).
2. **Policy designer:** prices a weather-index (parametric) policy by burn analysis. It replays every past season, uses an optional trend adjustment (applied only when the trend is statistically clear), adds a risk load, and gives a 4,000-draw bootstrap interval for the expected payout.
3. **Aid finder:** screens 11 USDA insurance and disaster programs (crop insurance, Micro Farm, WFRP, NAP, TAP, LIP, ELAP, LFP, PRF, emergency loans, ECP) and runs a deadline clock after a loss.
4. **Loss evidence:** a weather record for any recent date, ranked against the same week in every other year, ready to attach to a claim.

## Models

| Hazard | Index | Notes |
|---|---|---|
| Spring frost (tree fruit) | % blossom buds killed | Bloom from growing degree-days (base 43 °F) or the grower's date. Bud stage per day is matched to the MSU/WSU 10%/90% kill temperatures, with a logistic kill curve between them. Survival multiplies over the season. |
| Late frost (field crops) | nights ≤ 32 °F in the 45 days after planting | |
| Drought | Σ(rain − FAO-56 ET₀) over the crop's sensitive months | |
| Heat | days with Tmax ≥ crop threshold | e.g. corn 95 °F in July |
| Downpours | wettest 3-day total in the planting/harvest window | |

Extremes are Gumbel fits by L-moments. All code is in `js/engine.js` (pure functions, with no DOM, so it also runs in Node).

## Data

- Weather: ERA5 / ERA5-Land reanalysis via the [Open-Meteo historical weather API](https://open-meteo.com/en/docs/historical-weather-api) (CC BY 4.0). Open-Meteo's free API is for **non-commercial use**; a commercial launch needs their paid API plan or another source such as NOAA nClimGrid or PRISM.
- Frost thresholds: MSU Extension compilation of WSU/MSU bulletins.
- Program rules: fsa.usda.gov, rma.usda.gov and farmers.gov, checked December 2026.

## Limits

- Weather hazard is not crop loss: no yield data is used yet, so basis risk is untested. The next step is USDA NASS county yields and RMA cause-of-loss data.
- Reanalysis grid cells (~9–25 km) miss frost pockets.
- Not insurance, legal or financial advice.

## Run locally

Any static server works, for example `python3 -m http.server`, then open `http://localhost:8000`.
