# EV Powertrain Simulation and Energy Autopsy

This repository contains the MATLAB EV powertrain simulation and the Next.js dashboard in one project folder. Model outputs are simulation estimates, not measured vehicle data.

## Project layout

- `ev_run.m`: primary parameterized MATLAB simulation function.
- `ev_parameters_template.m`: parameter structure template. Replace all `NaN` assumption placeholders before running.
- `Kiyakli_Solmaz_EV_Model.m`: reference model script retained for literature comparison.
- `src/`, `public/`, `package.json`: website source and configuration.

## Run the website

1. Install Node.js LTS.
2. Open a terminal in this repository folder.
3. Run `npm install` once, then `npm run dev` for development.
4. Run `npm run build` to generate the static website and `npm run preview` to preview it locally.

## Run the MATLAB model

1. Open MATLAB and set the Current Folder to this repository folder.
2. Open `ev_parameters_template.m`; replace all required `NaN` values with justified parameters and source tags.
3. Load the parameter template into the MATLAB workspace, then provide a cycle CSV with time and speed columns.
4. Run `R = ev_run(P, 'path/to/drive_cycle.csv', 'runs/baseline');` using your actual cycle path and desired output folder.
5. Upload `EV_model_output.csv` to the website. Upload the metadata, energy ledger, event samples, and motor map when available.

The cycle CSV should contain time in seconds and target speed in km/h, with optional grade, auxiliary-load, and lateral-loss input columns as documented in `ev_run.m`.

## Interpretation

The website loads and visualizes MATLAB outputs; it does not rerun the powertrain equations in the browser. Parameter edits must be simulated again in MATLAB. The longitudinal model does not calculate steering, yaw, tyre lateral forces, or cornering energy. A lateral-loss signal is external input only. The MATLAB event file contains selected top samples; website-detected windows are a separate analysis.
