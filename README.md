# EV Powertrain Simulation and Energy Autopsy

This repository contains the MATLAB EV powertrain simulation and the Next.js dashboard in one project folder. Model outputs are simulation estimates, not measured vehicle data.

## Project layout

- `ev_powertrain_simulation.m`: primary parameterized MATLAB simulation function.
- `ev_powertrain_parameters.m`: parameter structure template. Replace required `NaN` assumption placeholders before running.
- `Kiyakli_Solmaz_EV_Model.m`: reference model script retained for literature comparison.
- `src/`, `public/`, `package.json`: website source and configuration.

## Run the website

1. Install Node.js LTS.
2. Open a terminal in this repository folder.
3. Run `npm install` once, then `npm run dev` for development.
4. Run `npm run build` to generate the static website and `npm run preview` to preview it locally.

## Run the MATLAB model

1. Open MATLAB and set the Current Folder to this repository folder.
2. Open `ev_powertrain_parameters.m`; replace required `NaN` values with justified parameters and source tags.
3. Load the parameter template into the MATLAB workspace, then provide a cycle CSV with time and speed columns.
4. Run `R = ev_powertrain_simulation(P, 'path/to/drive_cycle.csv', 'runs/baseline');` using your actual cycle path and desired output folder.
5. Upload `EV_model_output.csv` to the website. Upload the metadata, energy ledger, event samples, and motor map when available.

The cycle CSV columns are time (s), target speed (km/h), optional grade (deg), auxiliary power (W), external lateral-loss input (W), and optional curvature (1/m) as column 6. Curvature enables a quasi-steady bicycle estimate; set axle distances and front/rear cornering stiffness from justified data. The model estimates yaw rate, lateral acceleration, axle forces, and tire-slip power loss. This is not a validated full handling model.

## Interpretation

The website loads and visualizes MATLAB outputs; it does not rerun the powertrain equations in the browser. Parameter edits must be simulated again in MATLAB. Curvature-based lateral outputs are available only when the cycle and required tire/geometry parameters are provided. An external lateral-loss signal is distinct from those calculated estimates. The MATLAB event file contains selected top samples; website-detected windows are a separate analysis.
