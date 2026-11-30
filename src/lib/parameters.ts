import type {
  CapabilityMap,
  DataIntegrityReport,
  ParameterCategory,
  ParameterValue,
  RunData,
  SourceTag,
} from "./types";

export interface ParameterSpec {
  key: string;
  label: string;
  category: ParameterCategory;
  kind: "number" | "boolean" | "string";
  unit: string;
  rangeLabel: string;
  templateDefault: ParameterValue;
  defaultSource: SourceTag;
  description: string;
  requiresNewMatlabRun: boolean;
  optionalInEvRun?: boolean;
  validate: (v: ParameterValue) => string | null;
}

const posNumber = (label: string) => (v: ParameterValue): string | null => {
  if (v === null || v === "") return `${label} is a required MATLAB input (template placeholder is NaN).`;
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return `${label} must be > 0.`;
  return null;
};

const nonNegNumber = (label: string) => (v: ParameterValue): string | null => {
  if (v === null || v === "") return `${label} is a required MATLAB input (template placeholder is NaN).`;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return `${label} must be >= 0.`;
  return null;
};

const unitInterval = (label: string, allowZero = true) => (v: ParameterValue): string | null => {
  if (v === null || v === "") return `${label} is a required MATLAB input (template placeholder is NaN).`;
  if (typeof v !== "number" || !Number.isFinite(v)) return `${label} must be finite.`;
  if (allowZero ? v < 0 || v > 1 : v <= 0 || v > 1) {
    return allowZero ? `${label} must be between 0 and 1.` : `${label} must be in (0, 1].`;
  }
  return null;
};

export const MATLAB_PARAMETERS: ParameterSpec[] = [
  // Vehicle and road
  {
    key: "cgToFrontAxle_m", label: "CG to front axle", category: "Lateral dynamics", kind: "number", unit: "m", rangeLabel: "> 0",
    templateDefault: null, defaultSource: "assumed", description: "Distance from vehicle centre of gravity to front axle; required for curvature-based lateral estimates.", requiresNewMatlabRun: true, optionalInEvRun: true, validate: posNumber("CG to front axle"),
  },
  {
    key: "cgToRearAxle_m", label: "CG to rear axle", category: "Lateral dynamics", kind: "number", unit: "m", rangeLabel: "> 0",
    templateDefault: null, defaultSource: "assumed", description: "Distance from vehicle centre of gravity to rear axle; required for curvature-based lateral estimates.", requiresNewMatlabRun: true, optionalInEvRun: true, validate: posNumber("CG to rear axle"),
  },
  {
    key: "corneringStiffnessFront_Nprad", label: "Front axle cornering stiffness", category: "Lateral dynamics", kind: "number", unit: "N/rad", rangeLabel: "> 0",
    templateDefault: null, defaultSource: "assumed", description: "Linear tire cornering stiffness for the front axle; required for tire-slip loss estimation.", requiresNewMatlabRun: true, optionalInEvRun: true, validate: posNumber("Front axle cornering stiffness"),
  },
  {
    key: "corneringStiffnessRear_Nprad", label: "Rear axle cornering stiffness", category: "Lateral dynamics", kind: "number", unit: "N/rad", rangeLabel: "> 0",
    templateDefault: null, defaultSource: "assumed", description: "Linear tire cornering stiffness for the rear axle; required for tire-slip loss estimation.", requiresNewMatlabRun: true, optionalInEvRun: true, validate: posNumber("Rear axle cornering stiffness"),
  },
  {
    key: "mass_kg",
    label: "Vehicle mass",
    category: "Vehicle and road",
    kind: "number",
    unit: "kg",
    rangeLabel: "> 0",
    templateDefault: 1320,
    defaultSource: "paper-derived",
    description: "Total simulated vehicle mass (Kiyakli & Solmaz Table 7/8 reference).",
    requiresNewMatlabRun: true,
    validate: posNumber("Vehicle mass"),
  },
  {
    key: "Cd",
    label: "Aerodynamic drag coefficient",
    category: "Vehicle and road",
    kind: "number",
    unit: "–",
    rangeLabel: "> 0",
    templateDefault: 0.29,
    defaultSource: "paper-derived",
    description: "Longitudinal aerodynamic drag coefficient (Table 8).",
    requiresNewMatlabRun: true,
    validate: posNumber("Drag coefficient"),
  },
  {
    key: "Crr",
    label: "Rolling-resistance coefficient",
    category: "Vehicle and road",
    kind: "number",
    unit: "–",
    rangeLabel: "> 0",
    templateDefault: 0.013,
    defaultSource: "paper-derived",
    description: "Tire-road rolling resistance factor on asphalt/concrete (Table 3).",
    requiresNewMatlabRun: true,
    validate: posNumber("Rolling-resistance coefficient"),
  },
  {
    key: "rho_air",
    label: "Air density",
    category: "Vehicle and road",
    kind: "number",
    unit: "kg/m³",
    rangeLabel: "> 0",
    templateDefault: 1.225,
    defaultSource: "assumed",
    description: "Ambient air density used in aerodynamic drag force calculation.",
    requiresNewMatlabRun: true,
    validate: posNumber("Air density"),
  },
  {
    key: "frontalArea_m2",
    label: "Frontal area",
    category: "Vehicle and road",
    kind: "number",
    unit: "m²",
    rangeLabel: "> 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Projected frontal area used in aerodynamic drag.",
    requiresNewMatlabRun: true,
    validate: posNumber("Frontal area"),
  },
  {
    key: "wheelRadius_m",
    label: "Wheel radius",
    category: "Vehicle and road",
    kind: "number",
    unit: "m",
    rangeLabel: "> 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Dynamic rolling radius converting axle torque and speed.",
    requiresNewMatlabRun: true,
    validate: posNumber("Wheel radius"),
  },
  {
    key: "g",
    label: "Gravity",
    category: "Vehicle and road",
    kind: "number",
    unit: "m/s²",
    rangeLabel: "> 0",
    templateDefault: 9.81,
    defaultSource: "standard",
    description: "Gravitational acceleration used in rolling and grade loads.",
    requiresNewMatlabRun: true,
    validate: posNumber("Gravity"),
  },
  {
    key: "rotationalInertiaFactor",
    label: "Rotational inertia factor",
    category: "Vehicle and road",
    kind: "number",
    unit: "–",
    rangeLabel: ">= 1.0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Effective mass multiplier k_rot accounting for rotating drivetrain inertia.",
    requiresNewMatlabRun: true,
    validate: (v) => {
      if (v === null || v === "") return "Rotational inertia factor is required (template placeholder is NaN).";
      if (typeof v !== "number" || !Number.isFinite(v) || v < 1) return "Must be >= 1.0.";
      return null;
    },
  },

  // Powertrain
  {
    key: "finalDriveRatio",
    label: "Final-drive ratio",
    category: "Powertrain",
    kind: "number",
    unit: "–",
    rangeLabel: "> 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Fixed reduction gear ratio between motor shaft and wheels.",
    requiresNewMatlabRun: true,
    validate: posNumber("Final-drive ratio"),
  },
  {
    key: "eta_finalDrive",
    label: "Final-drive efficiency",
    category: "Powertrain",
    kind: "number",
    unit: "fraction",
    rangeLabel: "(0, 1]",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Constant mechanical transmission efficiency of the final drive.",
    requiresNewMatlabRun: true,
    validate: unitInterval("Final-drive efficiency", false),
  },
  {
    key: "eta_motor",
    label: "Motor efficiency (scalar fallback)",
    category: "Powertrain",
    kind: "number",
    unit: "fraction",
    rangeLabel: "(0, 1]",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Constant motor efficiency used when efficiency map is disabled.",
    requiresNewMatlabRun: true,
    validate: unitInterval("Motor efficiency", false),
  },
  {
    key: "eta_inverter",
    label: "Inverter efficiency",
    category: "Powertrain",
    kind: "number",
    unit: "fraction",
    rangeLabel: "(0, 1]",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Constant power-electronics efficiency in motoring and regen.",
    requiresNewMatlabRun: true,
    validate: unitInterval("Inverter efficiency", false),
  },
  {
    key: "maxMotorTorque_Nm",
    label: "Motor maximum torque",
    category: "Powertrain",
    kind: "number",
    unit: "Nm",
    rangeLabel: "> 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Peak motor shaft torque cap before power/speed derating.",
    requiresNewMatlabRun: true,
    validate: posNumber("Motor max torque"),
  },
  {
    key: "maxMotorPower_W",
    label: "Motor maximum power",
    category: "Powertrain",
    kind: "number",
    unit: "W",
    rangeLabel: "> 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Peak mechanical shaft power envelope limit.",
    requiresNewMatlabRun: true,
    validate: posNumber("Motor max power"),
  },
  {
    key: "maxMotorSpeed_rpm",
    label: "Motor maximum speed",
    category: "Powertrain",
    kind: "number",
    unit: "rpm",
    rangeLabel: "> 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Maximum motor speed cutoff above which torque limit drops to 0.",
    requiresNewMatlabRun: true,
    validate: posNumber("Motor max speed"),
  },
  {
    key: "useMotorEfficiencyMap",
    label: "Use motor efficiency map",
    category: "Powertrain",
    kind: "boolean",
    unit: "flag",
    rangeLabel: "true / false",
    templateDefault: false,
    defaultSource: "assumed",
    description: "When true, ev_powertrain_simulation.m interpolates motor efficiency from the CSV map.",
    requiresNewMatlabRun: true,
    validate: () => null,
  },
  {
    key: "motorEfficiencyMapFile",
    label: "Motor efficiency map filename",
    category: "Powertrain",
    kind: "string",
    unit: "path",
    rangeLabel: "CSV path",
    templateDefault: "motor_efficiency_map.csv",
    defaultSource: "assumed",
    description: "3-column CSV [rpm, torque_Nm, efficiency] read by ev_powertrain_simulation.m.",
    requiresNewMatlabRun: true,
    validate: (v) => (typeof v === "string" && v.trim().length > 0 ? null : "Filename cannot be empty."),
  },

  // Battery and regenerative braking
  {
    key: "batteryCapacity_kWh",
    label: "Battery capacity",
    category: "Battery and regenerative braking",
    kind: "number",
    unit: "kWh",
    rangeLabel: "> 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Usable battery pack energy capacity for SOC integration.",
    requiresNewMatlabRun: true,
    validate: posNumber("Battery capacity"),
  },
  {
    key: "initialSOC",
    label: "Initial SOC",
    category: "Battery and regenerative braking",
    kind: "number",
    unit: "fraction",
    rangeLabel: "[0, 1]",
    templateDefault: 0.9,
    defaultSource: "assumed",
    description: "Starting battery state of charge fraction (0 to 1).",
    requiresNewMatlabRun: true,
    validate: unitInterval("Initial SOC", true),
  },
  {
    key: "maxBrakeForce_N",
    label: "Maximum service brake force",
    category: "Battery and regenerative braking",
    kind: "number",
    unit: "N",
    rangeLabel: "> 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Total wheel braking force cap (regen + friction).",
    requiresNewMatlabRun: true,
    validate: posNumber("Max brake force"),
  },
  {
    key: "regenRecoveryFactor",
    label: "Regen brake-force share",
    category: "Battery and regenerative braking",
    kind: "number",
    unit: "fraction",
    rangeLabel: "[0, 1]",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Requested share of wheel braking force routed to regenerative motor path.",
    requiresNewMatlabRun: true,
    validate: unitInterval("Regen brake-force share", true),
  },
  {
    key: "regenMaxPower_W",
    label: "Regen shaft-power cap",
    category: "Battery and regenerative braking",
    kind: "number",
    unit: "W",
    rangeLabel: ">= 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Maximum mechanical shaft power accepted during regenerative braking.",
    requiresNewMatlabRun: true,
    validate: nonNegNumber("Regen power cap"),
  },
  {
    key: "regenMinSpeed_mps",
    label: "Minimum speed for regen",
    category: "Battery and regenerative braking",
    kind: "number",
    unit: "m/s",
    rangeLabel: ">= 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Vehicle speed cutoff below which regenerative braking drops to zero.",
    requiresNewMatlabRun: true,
    validate: nonNegNumber("Regen minimum speed"),
  },
  {
    key: "auxPower_W",
    label: "Baseline auxiliary power",
    category: "Battery and regenerative braking",
    kind: "number",
    unit: "W",
    rangeLabel: "> 0",
    templateDefault: null,
    defaultSource: "assumed",
    description: "Constant auxiliary electrical load (ev_powertrain_simulation.m requires > 0; cycle CSV can override).",
    requiresNewMatlabRun: true,
    validate: posNumber("Baseline auxiliary power"),
  },

  // Driver and controller (accepted via getp() in ev_powertrain_simulation.m)
  {
    key: "Kp",
    label: "Driver proportional gain (Kp)",
    category: "Driver and controller",
    kind: "number",
    unit: "s⁻¹",
    rangeLabel: "Optional (default 0.8)",
    templateDefault: 0.8,
    defaultSource: "assumed",
    description: "Optional PID proportional gain read via getp(P,'Kp',0.8) in ev_powertrain_simulation.m.",
    requiresNewMatlabRun: true,
    optionalInEvRun: true,
    validate: nonNegNumber("Kp"),
  },
  {
    key: "Ki",
    label: "Driver integral gain (Ki)",
    category: "Driver and controller",
    kind: "number",
    unit: "s⁻²",
    rangeLabel: "Optional (default 0.025)",
    templateDefault: 0.025,
    defaultSource: "assumed",
    description: "Optional PID integral gain read via getp(P,'Ki',0.025) in ev_powertrain_simulation.m.",
    requiresNewMatlabRun: true,
    optionalInEvRun: true,
    validate: nonNegNumber("Ki"),
  },
  {
    key: "Kd",
    label: "Driver derivative gain (Kd)",
    category: "Driver and controller",
    kind: "number",
    unit: "–",
    rangeLabel: "Optional (default 0.05)",
    templateDefault: 0.05,
    defaultSource: "assumed",
    description: "Optional PID derivative gain read via getp(P,'Kd',0.05) in ev_powertrain_simulation.m.",
    requiresNewMatlabRun: true,
    optionalInEvRun: true,
    validate: nonNegNumber("Kd"),
  },
  {
    key: "maxAccelCmd_mps2",
    label: "Max commanded acceleration",
    category: "Driver and controller",
    kind: "number",
    unit: "m/s²",
    rangeLabel: "Optional (default 1.8)",
    templateDefault: 1.8,
    defaultSource: "assumed",
    description: "Optional upper saturation on driver acceleration command.",
    requiresNewMatlabRun: true,
    optionalInEvRun: true,
    validate: posNumber("Max commanded acceleration"),
  },
  {
    key: "maxDecelCmd_mps2",
    label: "Max commanded deceleration",
    category: "Driver and controller",
    kind: "number",
    unit: "m/s²",
    rangeLabel: "Optional <= 0 (default -2.5)",
    templateDefault: -2.5,
    defaultSource: "assumed",
    description: "Optional lower saturation on driver deceleration command.",
    requiresNewMatlabRun: true,
    optionalInEvRun: true,
    validate: (v) => {
      if (v === null || v === "") return "Required if overriding driver deceleration.";
      if (typeof v !== "number" || !Number.isFinite(v) || v > 0) return "Must be <= 0 m/s².";
      return null;
    },
  },
];

export function getInitialParamState(): {
  values: Record<string, ParameterValue>;
  sources: Record<string, SourceTag>;
} {
  const values: Record<string, ParameterValue> = {};
  const sources: Record<string, SourceTag> = {};
  for (const spec of MATLAB_PARAMETERS) {
    values[spec.key] = spec.templateDefault;
    sources[spec.key] = spec.defaultSource;
  }
  return { values, sources };
}

export function extractParamsFromRun(run: RunData | undefined): {
  values: Record<string, ParameterValue>;
  sources: Record<string, SourceTag>;
} {
  const base = getInitialParamState();
  if (!run) return base;
  const p = (run.meta?.parameters ?? {}) as Record<string, unknown>;
  const s = (run.meta?.parameterSources ?? {}) as Record<string, unknown>;
  for (const spec of MATLAB_PARAMETERS) {
    const rawVal = p[spec.key];
    if (spec.kind === "number" && typeof rawVal === "number" && Number.isFinite(rawVal)) {
      base.values[spec.key] = rawVal;
    } else if (spec.kind === "boolean" && typeof rawVal === "boolean") {
      base.values[spec.key] = rawVal;
    } else if (spec.kind === "string" && typeof rawVal === "string") {
      base.values[spec.key] = rawVal;
    }
    const rawSrc = s[spec.key];
    if (
      rawSrc === "paper-derived" ||
      rawSrc === "user-provided" ||
      rawSrc === "assumed" ||
      rawSrc === "inferred" ||
      rawSrc === "standard"
    ) {
      base.sources[spec.key] = rawSrc;
    }
  }
  return base;
}

export function validateParameters(values: Record<string, ParameterValue>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const spec of MATLAB_PARAMETERS) {
    if (spec.optionalInEvRun && (values[spec.key] === null || values[spec.key] === undefined || values[spec.key] === "")) continue;
    const err = spec.validate(values[spec.key] ?? null);
    if (err) errors[spec.key] = err;
  }
  return errors;
}

export function exportMatlabScript(
  values: Record<string, ParameterValue>,
  sources: Record<string, SourceTag>,
  cycleFile = "drive_cycle.csv",
  outDir = "runs/scenario"
): string {
  const lines = [
    "% Generated by EV Energy Autopsy - Model Setup export",
    "% Review every parameter and source tag before executing ev_powertrain_simulation.m.",
  ];
  for (const spec of MATLAB_PARAMETERS) {
    const val = values[spec.key];
    let literal = "NaN";
    if (typeof val === "number" && Number.isFinite(val)) literal = String(val);
    else if (typeof val === "boolean") literal = val ? "true" : "false";
    else if (typeof val === "string") literal = `'${val.replace(/'/g, "''")}'`;
    lines.push(`P.${spec.key} = ${literal}; % [${spec.unit}] (${sources[spec.key] ?? spec.defaultSource})`);
  }
  lines.push("P.parameterSources = struct( ...");
  const srcPairs = MATLAB_PARAMETERS.filter((s) => s.key !== "useMotorEfficiencyMap" && s.key !== "motorEfficiencyMapFile")
    .map((s) => `  '${s.key}', '${sources[s.key] ?? s.defaultSource}'`);
  lines.push(srcPairs.join(", ...\n") + ");");
  lines.push(`% R = ev_powertrain_simulation(P, '${cycleFile}', '${outDir}');`);
  return lines.join("\n");
}

export function buildCapabilities(
  integrity: DataIntegrityReport,
  ledgerLength: number,
  motorMapLength: number,
  meta: Record<string, unknown>
): CapabilityMap {
  const unavailableReasons: Record<string, string> = {};

  if (!integrity.hasVehicleSpeed) {
    unavailableReasons.distance = "Requires vehicleSpeed_kmh column in EV_model_output.csv.";
  }
  if (!integrity.hasTargetSpeed || !integrity.hasVehicleSpeed) {
    unavailableReasons.trackingError = "Requires both targetSpeed_kmh and vehicleSpeed_kmh columns.";
  }
  if (!integrity.hasSOC) {
    unavailableReasons.soc = "Requires SOC_fraction column.";
  }
  if (!integrity.hasForces) {
    unavailableReasons.roadLoads = "Requires rollingForce_N, aeroForce_N, or gradeForce_N columns.";
  }
  if (!integrity.hasV2BrakeSplit) {
    unavailableReasons.brakeSplit =
      "Requires schema-v2 columns regenWheelPower_W and frictionWheelPower_W (not present in v1 exports).";
  }
  if (!integrity.hasMotorSignals) {
    unavailableReasons.motorEnvelope = "Requires motorSpeed_rpm and motorTorque_Nm columns.";
  }
  const usedMap = (meta?.parameters as Record<string, unknown> | undefined)?.useMotorEfficiencyMap === true;
  const canShowMotorMap =
    motorMapLength >= 3 && integrity.hasMotorSignals && integrity.hasMotorEfficiency && (usedMap || motorMapLength > 0);
  if (!canShowMotorMap) {
    unavailableReasons.motorMap =
      motorMapLength < 3
        ? "Requires uploading motor_efficiency_map.csv (3+ numeric rows) along with motorSpeed_rpm, motorTorque_Nm, and motorEfficiency."
        : "Requires motorSpeed_rpm, motorTorque_Nm, and motorEfficiency columns in the time-series CSV.";
  }
  if (ledgerLength === 0) {
    unavailableReasons.sankey = "Requires EV_energy_ledger.csv to populate gross flow attribution.";
  }
  if (!integrity.hasBatteryCurrent) {
    unavailableReasons.current = "batteryCurrent_A is not exported by ev_powertrain_simulation.m; current stress is unavailable.";
  }

  return {
    schemaVersion: integrity.schemaVersion,
    canComputeDistance: integrity.hasVehicleSpeed,
    canComputeTrackingError: integrity.hasTargetSpeed && integrity.hasVehicleSpeed,
    canShowSOC: integrity.hasSOC,
    canShowRoadLoads: integrity.hasForces,
    canShowBrakeSplit: integrity.hasV2BrakeSplit,
    canShowAuxLoad: integrity.hasAuxPower,
    canShowMotorEnvelope: integrity.hasMotorSignals,
    canShowMotorMap,
    canShowSankeyFlow: ledgerLength > 0,
    canShowBatteryCurrent: integrity.hasBatteryCurrent,
    canDetectEventWindows: integrity.rowCount >= 2,
    lateralDynamicsMode: integrity.hasLateralModel
      ? "curvature-based-estimate"
      : integrity.hasLateralLossInput
        ? "external-input-only"
        : "unavailable",
    unavailableReasons,
  };
  if (integrity.hasLateralModel) {
    unavailableReasons.lateralDynamics = "Curvature-based quasi-steady bicycle estimate is present; tire-slip losses depend on supplied parameters and are not a validated full vehicle model.";
  } else if (integrity.hasLateralLossInput) {
    unavailableReasons.lateralDynamics = "Only an external lateral-loss input is present; curvature-based lateral forces were not calculated in this run.";
  } else {
    unavailableReasons.lateralDynamics = "This run has no curvature-based lateral outputs.";
  }
}


