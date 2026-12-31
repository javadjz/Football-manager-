# Calibration checklist (owner preview)

## Runs

From the repository root with dependencies installed:

```sh
npm test
npm run build
npm run sim:all -- --help
# Fast edge-case smoke (not a 20-season calibration)
npm run sim:all -- --mode=stress --seed=2026
# Full parity: 500 games per OVR gap, 2,000 games per tier
npm run sim:all -- --mode=parity --seed=2026
# All six styles, seeded equal-strength matchups
npm run sim:all -- --mode=tactics --seed=2026
# Small macro smoke: one seed, one full season, 2,945 matches
npm run sim:all -- --mode=macro --runs=1 --seasons=1 --seed=2026
# Release calibration: 10 independent seeds × 20 seasons = 589,000 matches
npm run sim:all -- --mode=macro --runs=10 --seasons=20 --seed=2026
# All scenarios (default 10×20 macro)
npm run sim:all -- --mode=all --runs=10 --seasons=20 --seed=2026
```

The npm script prepends `--mode=all`; the last specified mode wins. Preserve the seed when comparing a change. Save the previous report outside `reports/` before rerunning, because each run replaces both output files. The full macro is expensive; run it on a machine with sufficient time and RAM, not on the Android phone.

## Read the report

Open `reports/summary.json` and `reports/seasons.csv` (the console prints the same summaries).

- [ ] `passed` is true, `errors` is empty, the requested scenarios exist, and process exit code is zero.
- [ ] `parity[]`: every gap 0/5/10/15 shows zero `skipMismatches`; goal difference ≤0.08, xG ≤0.10, YC ≤0.25, win rate ≤3 percentage points.
- [ ] `baseline`: goals 2.45–2.85, shots ~25, SoT ~8.6, big chances ~4, xG ~2.65, possession ~50/50, passes ~910, crosses ~34, saves ~6, fouls ~23.5, YC ~4, RC ~0.20, pens ~0.26, corners ~10, offsides ~3.4, injuries ~0.11. Use the existing green/warn/fail bands in `calibrationTargets.ts`; do not move the targets to hide a failure. The owner's existing decision to leave red-card frequency unchanged remains in force unless explicitly revisited.
- [ ] `tactics`: inspect `styleRates`, `rows`, `checks` and `gegenpress`. No style should exceed 56% wins (58% warning ceiling); counter swing 6–9 percentage points; late pressing bonus depends on stamina above 50%.
- [ ] `macro[]`: every run has requested = completed seasons, expected = actual matches, no invariant error. In 20-season runs, drift −1.5…+1.5 OVR, GK 12.5–15%, chronic debt <5% preferred (<8% warning), inflation ≤2.5×, 5-star club L11 around seasons 12–22. Review each seed and the CSV trend, not just averages. L11 may be null if unobserved (short runs cannot judge the long-term KPI).
- [ ] `stress[]`: every case passes (low-reputation and top-league starts, debt/GK crisis, scouting beyond the former country quota, staff downgrade, rollover crash).
- [ ] Hard invariants are not tunable: no invalid squad, duplicate ID, orphan origin, age change in scout pool, persistent temporary player, NaN/Inf, invalid skill/weak foot, calendar overlap or duplicate award. A hard failure is a defect; stop calibration and investigate separately.

## Config-only tuning

For ordinary numeric drift, change **only existing configuration under `src/engine/config/`**. Keep the approved rules, data, tests and target bands unchanged.

| Symptom | First config to inspect |
|---|---|
| OVR drift, too many elite players | `ageCurve.ts` (growth/decline), then `staff.ts` (academy/fitness). Preserve the drift guard. |
| GK percentage outside band | `ovrWeights.ts` and `ageCurve.ts` (GK scoring/growth effects). Do not alter keeper minimums or roster data; if selection/regeneration is the cause and no config exists, escalate rather than edit engine logic. |
| Chronic debt, weak club cashflow | `opex.ts` (costs), `competitions.ts` (sponsors/prizes); preserve the agreed 1.0 economy and restricted grant. |
| Market inflation | `ageCurve.ts`, `staff.ts`, `competitions.ts`, `opex.ts` (supply/growth and cash pressure). Valuation formulas are fixed; escalate if a required lever does not exist in config. |
| L11 too early/late | `opex.ts` (upgrade costs), `competitions.ts` (surplus policy); preserve stadium caps. |
| Unbeatable style / weak counter | `tactics.ts` (zero-sum counters, tempo and modifiers), then `roles.ts` or `perks.ts`. Preserve the exact stamina gate. |
| Fatigue/injury or event outliers | `staff.ts`, `roles.ts`, `tactics.ts` as applicable. If the only lever is hardcoded in match logic, report it as a separate proposed change rather than editing outside config. |

Change one parameter family at a time; log old/new values and the reason in the commit. Re-run the affected mode with the same seed, then the full suite and macro gate. Do not claim a green release based on a short smoke run or adjust a target to make a chart green.
