export type SourceTag =
  | "paper-derived"
  | "user-provided"
  | "assumed"
  | "inferred"
  | "standard";

export type ParameterCategory =
  | "Vehicle and road"
  | "Powertrain"
  | "Battery and regenerative braking"
  | "Lateral dynamics"
  | "Driver and controller";

export interface SeriesRow {
  time_s: number;
  targetSpeed_kmh?: number;
  vehicleSpeed_kmh?: number;
  grade_deg?: number;
  acceleration_mps2?: number;
  commandedAccel_mps2?: number;
  rollingForce_N?: number;
  aeroForce_N?: number;
  gradeForce_N?: number;
  driveForce_N?: number;
  brakeForce_N?: number;
  regenForceApplied_N?: number;
  frictionBrakeForce_N?: number;
  torqueLimit_Nm?: number;
  inertiaPower_W?: number;
  motorSpeed_rpm?: number;
  motorTorque_Nm?: number;
  motorEfficiency?: number;
  wheelPower_W?: number;
  motorPower_W?: number;
  regenWheelPower_W?: number;
  frictionWheelPower_W?: number;
  tractionBatteryPower_W?: number;
  auxPower_W?: number;
  lateralLossInput_W?: number;
  curvature_1pm?: number;
  yawRate_radps?: number;
  lateralAccel_mps2?: number;
  frontLateralForce_N?: number;
  rearLateralForce_N?: number;
  lateralTireLoss_W?: number;
  totalLateralLoss_W?: number;
  batteryPower_W: number;
  batteryCurrent_A?: number;
  SOC_fraction?: number;
  [key: string]: unknown;
}

export interface LedgerRow {
  category: string;
  energy_kWh: number;
  [key: string]: unknown;
}

export interface EventRow {
  sampleType?: string;
  eventType?: string;
  time_s: number;
  speed_kmh?: number;
  acceleration_mps2?: number;
  grade_deg?: number;
  batteryPower_W?: number;
  SOC_fraction?: number;
  [key: string]: unknown;
}

export interface MotorMapPoint {
  motorSpeed_rpm: number;
  motorTorque_Nm: number;
  efficiency: number;
}

export interface RunMetadata {
  schemaVersion?: number;
  dataSource?: string;
  cycleLabel?: string;
  cycleFile?: string;
  dt_s?: number;
  distance_km?: number;
  netBatteryEnergy_kWh?: number;
  kWhPer100km?: number;
  finalSOC?: number;
  initialSOC?: number;
  estimatedRange_km?: number;
  socClipped?: boolean;
  parameters?: Record<string, unknown>;
  parameterSources?: Record<string, string>;
  lateralModelStatus?: string;
  warning?: string;
  [key: string]: unknown;
}

export interface DataIntegrityReport {
  valid: boolean;
  schemaVersion: number;
  rowCount: number;
  monotonicTime: boolean;
  nonNegativeTime: boolean;
  hasTargetSpeed: boolean;
  hasVehicleSpeed: boolean;
  hasSOC: boolean;
  hasMotorSignals: boolean;
  hasMotorEfficiency: boolean;
  hasForces: boolean;
  hasV2BrakeSplit: boolean;
  hasBatteryCurrent: boolean;
  hasAuxPower: boolean;
  hasLateralLossInput: boolean;
  hasLateralModel: boolean;
  warnings: string[];
  presentColumns: string[];
  missingOptionalColumns: string[];
}

export interface CapabilityMap {
  schemaVersion: number;
  canComputeDistance: boolean;
  canComputeTrackingError: boolean;
  canShowSOC: boolean;
  canShowRoadLoads: boolean;
  canShowBrakeSplit: boolean;
  canShowAuxLoad: boolean;
  canShowMotorEnvelope: boolean;
  canShowMotorMap: boolean;
  canShowSankeyFlow: boolean;
  canShowBatteryCurrent: boolean;
  canDetectEventWindows: boolean;
  lateralDynamicsMode: "curvature-based-estimate" | "external-input-only" | "unavailable";
  unavailableReasons: Record<string, string>;
}

export interface SourceFilesRecord {
  timeSeries?: string;
  metadata?: string;
  ledger?: string;
  events?: string;
  motorMap?: string;
}

export interface RunData {
  id: string;
  name: string;
  note: string;
  isSynthetic: boolean;
  meta: RunMetadata;
  series: SeriesRow[];
  ledger: LedgerRow[];
  events: EventRow[];
  motorMap: MotorMapPoint[];
  schemaVersion: number;
  sourceFiles: SourceFilesRecord;
  integrity: DataIntegrityReport;
  capabilities: CapabilityMap;
}

export type ParameterValue = number | boolean | string | null;

export interface ParameterScenario {
  id: string;
  name: string;
  note: string;
  createdAt: string;
  values: Record<string, ParameterValue>;
  sources: Record<string, SourceTag>;
}
