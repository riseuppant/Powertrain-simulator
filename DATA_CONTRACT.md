# Data contract (MATLAB schema v1 and v2)

The app accepts MATLAB CSV exports. It never treats these as measured vehicle data.

## Required time-series fields

- `time_s`: seconds, increasing time samples
- `batteryPower_W`: battery power, positive for discharge and negative for regeneration

`vehicleSpeed_kmh` is needed for distance and consumption calculations. If absent, trip distance-dependent metrics are unavailable.

## Optional time-series fields

`targetSpeed_kmh`, `grade_deg`, `acceleration_mps2`, `rollingForce_N`, `aeroForce_N`, `gradeForce_N`, `motorSpeed_rpm`, `motorTorque_Nm`, `motorEfficiency`, `wheelPower_W`, `motorPower_W`, `tractionBatteryPower_W`, `auxPower_W`, `lateralLossInput_W`, `curvature_1pm`, `yawRate_radps`, `lateralAccel_mps2`, `frontLateralForce_N`, `rearLateralForce_N`, `lateralTireLoss_W`, `totalLateralLoss_W`, `driveForce_N`, `brakeForce_N`, `regenForceApplied_N`, `frictionBrakeForce_N`, `regenWheelPower_W`, `frictionWheelPower_W`, `torqueLimit_Nm`, and `SOC_fraction`.

## Schema v1

A v1 run may omit the v2 force split and metadata. The app keeps core charts available when the necessary columns exist and disables unsupported views rather than filling in missing data.

## Schema v2

The v2 time series should include the schema-v2 signals produced by `ev_powertrain_simulation.m`. Run metadata should be in `EV_run_meta.json` with `schemaVersion: 2`. The event file contains the top 10 demand samples and top 10 regen samples, not detected or merged events.

## Companion files

- `EV_energy_ledger.csv`: gross component terms. They do not sum to net battery energy.
- `EV_energy_events.csv`: high-demand and regen samples.
- `EV_run_meta.json`: cycle, timestep, parameters, source tags, summary metrics, clipping flags, and model limitations.

Missing optional data is shown as unavailable. A curvature input in column 6 enables a quasi-steady bicycle estimate of yaw rate and lateral acceleration, front/rear axle lateral forces, and an estimated tire-slip power loss. It requires positive CG-to-axle distances and front/rear cornering stiffness parameters. The estimate is simplified and is not a full validated handling model. `lateralLossInput_W` remains an independent external input and is not the calculated lateral model.
