# College basketball research scripts

Python used to build, tune and backtest the CBB model (the production version
is TypeScript in `server/utils/cbb/`). Needs `pandas`, `numpy`, `pyarrow`.
Paths assume data in `~/cbb` and these scripts in `~/cbbwork`; adjust as needed.

1. Download `team_box_<season>.csv` and `mbb_schedule_<season>.parquet|csv`
   from the sportsdataverse-data releases into `~/cbb` (tb22.csv ... tb27.csv,
   sch22.parquet ... sch27.csv).
2. `fetch_lines.py 26` (etc.): DraftKings lines from ESPN game files.
3. `build.py`: one row per game with possessions, neutral flag, overtime.
4. `backtest.py <seasons>`: walk-forward backtest; `evalsim.py`: simulation
   calibration and comparison with the market.
5. `priors.py`: the next season's preseason prior file
   (`server/utils/cbb/priors-<season>.json`).
6. `parity.ts`: checks the TypeScript model against `ref_20261207.json`.

Tuned parameters: `final_p.json` (mirrored in `server/utils/cbb/params.ts`).
