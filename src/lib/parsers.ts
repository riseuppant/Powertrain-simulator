import Papa from "papaparse";
import { z } from "zod";
import { buildCapabilities } from "./parameters";
import type {
  DataIntegrityReport,
  EventRow,
  LedgerRow,
  MotorMapPoint,
  RunData,
  RunMetadata,
  SeriesRow,
} from "./types";

export const seriesRowSchema = z
  .object({
    time_s: z.number().finite(),
    batteryPower_W: z.number().finite(),
    targetSpeed_kmh: z.number().finite().optional(),
    vehicleSpeed_kmh: z.number().finite().optional(),
    grade_deg: z.number().finite().optional(),
    acceleration_mps2: z.number().finite().optional(),
    commandedAccel_mps2: z.number().finite().optional(),
    rollingForce_N: z.number().finite().optional(),
    aeroForce_N: z.number().finite().optional(),
    gradeForce_N: z.number().finite().optional(),
    driveForce_N: z.number().finite().optional(),
    brakeForce_N: z.number().finite().optional(),
    regenForceApplied_N: z.number().finite().optional(),
    frictionBrakeForce_N: z.number().finite().optional(),
    torqueLimit_Nm: z.number().finite().optional(),
    inertiaPower_W: z.number().finite().optional(),
    motorSpeed_rpm: z.number().finite().optional(),
    motorTorque_Nm: z.number().finite().optional(),
    motorEfficiency: z.number().finite().optional(),
    wheelPower_W: z.number().finite().optional(),
    motorPower_W: z.number().finite().optional(),
    regenWheelPower_W: z.number().finite().optional(),
    frictionWheelPower_W: z.number().finite().optional(),
    tractionBatteryPower_W: z.number().finite().optional(),
    auxPower_W: z.number().finite().optional(),
    lateralLossInput_W: z.number().finite().optional(),
    curvature_1pm: z.number().finite().optional(),
    yawRate_radps: z.number().finite().optional(),
    lateralAccel_mps2: z.number().finite().optional(),
    frontLateralForce_N: z.number().finite().optional(),
    rearLateralForce_N: z.number().finite().optional(),
    lateralTireLoss_W: z.number().finite().optional(),
    totalLateralLoss_W: z.number().finite().optional(),
    batteryCurrent_A: z.number().finite().optional(),
    SOC_fraction: z.number().finite().optional(),
  })
  .passthrough();

export const ledgerRowSchema = z
  .object({
    category: z.string().min(1),
    energy_kWh: z.number().finite(),
  })
  .passthrough();

export const eventRowSchema = z
  .object({
    sampleType: z.string().optional(),
    eventType: z.string().optional(),
    time_s: z.number().finite(),
    speed_kmh: z.number().finite().optional(),
    acceleration_mps2: z.number().finite().optional(),
    grade_deg: z.number().finite().optional(),
    batteryPower_W: z.number().finite().optional(),
    SOC_fraction: z.number().finite().optional(),
  })
  .passthrough();

const OPTIONAL_V2_COLUMNS = [
  "targetSpeed_kmh",
  "vehicleSpeed_kmh",
  "grade_deg",
  "acceleration_mps2",
  "rollingForce_N",
  "aeroForce_N",
  "gradeForce_N",
  "motorSpeed_rpm",
  "motorTorque_Nm",
  "motorEfficiency",
  "regenWheelPower_W",
  "frictionWheelPower_W",
  "tractionBatteryPower_W",
  "auxPower_W",
  "lateralLossInput_W",
  "curvature_1pm",
  "lateralAccel_mps2",
  "lateralTireLoss_W",
  "SOC_fraction",
];

function cleanRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v !== null && v !== undefined && v !== "") {
      out[k.trim()] = v;
    }
  }
  return out;
}

export function parseCsvWithWorker(file: File): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      dynamicTyping: true,
      worker: true,
      skipEmptyLines: true,
      complete: (r) => {
        if (r.errors.length) {
          reject(new Error(r.errors[0].message));
          return;
        }
        resolve(r.data as Record<string, unknown>[]);
      },
      error: (e) => reject(e),
    });
  });
}

export function parseCsvString(text: string): Record<string, unknown>[] {
  const res = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  });
  if (res.errors.length) {
    throw new Error(res.errors[0].message);
  }
  return res.data;
}

export function validateSeriesRecords(
  rawRecords: Record<string, unknown>[],
  meta: RunMetadata = {}
): { series: SeriesRow[]; integrity: DataIntegrityReport } {
  if (!rawRecords.length) {
    throw new Error("Time-series CSV contains no rows.");
  }

  const firstKeys = Object.keys(rawRecords[0]).map((k) => k.trim());
  if (!firstKeys.includes("time_s") || !firstKeys.includes("batteryPower_W")) {
    throw new Error("Time-series CSV must include required columns: time_s and batteryPower_W.");
  }

  const series: SeriesRow[] = [];
  let monotonicTime = true;
  let nonNegativeTime = true;
  const warnings: string[] = [];

  for (let i = 0; i < rawRecords.length; i++) {
    const cleaned = cleanRecord(rawRecords[i]);
    const parsed = seriesRowSchema.safeParse(cleaned);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(`Time series row ${i + 2} (${issue?.path.join(".") || "row"}): ${issue?.message}`);
    }
    const row = parsed.data as SeriesRow;
    if (row.time_s < 0) nonNegativeTime = false;
    if (i > 0 && row.time_s <= series[i - 1].time_s) monotonicTime = false;
    series.push(row);
  }

  if (!nonNegativeTime) warnings.push("Negative time_s values detected; verify cycle export.");
  if (!monotonicTime) warnings.push("time_s is not strictly increasing across all rows.");

  const hasCol = (k: string) => series.some((r) => typeof r[k] === "number" && Number.isFinite(r[k] as number));
  const presentColumns = Array.from(new Set(series.flatMap((r) => Object.keys(r))));
  const missingOptionalColumns = OPTIONAL_V2_COLUMNS.filter((c) => !hasCol(c));

  const hasV2Markers =
    hasCol("regenWheelPower_W") ||
    hasCol("frictionWheelPower_W") ||
    hasCol("driveForce_N") ||
    hasCol("commandedAccel_mps2");
  const schemaVersion =
    typeof meta.schemaVersion === "number" ? meta.schemaVersion : hasV2Markers ? 2 : 1;

  if (!hasCol("vehicleSpeed_kmh")) {
    warnings.push("vehicleSpeed_kmh is missing: trip distance and Wh/km metrics are disabled.");
  }
  if (!hasCol("SOC_fraction")) {
    warnings.push("SOC_fraction is missing: SOC trace and arrival SOC checks are disabled.");
  }

  const integrity: DataIntegrityReport = {
    valid: monotonicTime && nonNegativeTime && series.length >= 2,
    schemaVersion,
    rowCount: series.length,
    monotonicTime,
    nonNegativeTime,
    hasTargetSpeed: hasCol("targetSpeed_kmh"),
    hasVehicleSpeed: hasCol("vehicleSpeed_kmh"),
    hasSOC: hasCol("SOC_fraction"),
    hasMotorSignals: hasCol("motorSpeed_rpm") && hasCol("motorTorque_Nm"),
    hasMotorEfficiency: hasCol("motorEfficiency"),
    hasForces: hasCol("rollingForce_N") || hasCol("aeroForce_N") || hasCol("gradeForce_N"),
    hasV2BrakeSplit: hasCol("regenWheelPower_W") && hasCol("frictionWheelPower_W"),
    hasBatteryCurrent: hasCol("batteryCurrent_A"),
    hasAuxPower: hasCol("auxPower_W"),
    hasLateralLossInput: series.some((r) => typeof r.lateralLossInput_W === "number" && Math.abs(r.lateralLossInput_W) > 1e-9),
    hasLateralModel: series.some((r) => typeof r.curvature_1pm === "number" && Math.abs(r.curvature_1pm) > 1e-10) && hasCol("lateralAccel_mps2") && hasCol("lateralTireLoss_W"),
    warnings,
    presentColumns,
    missingOptionalColumns,
  };

  return { series, integrity };
}

export function validateLedgerRecords(rawRecords: Record<string, unknown>[]): LedgerRow[] {
  if (!rawRecords.length) throw new Error("Energy-ledger CSV contains no rows.");
  return rawRecords.map((r, i) => {
    const cleaned = cleanRecord(r);
    const parsed = ledgerRowSchema.safeParse(cleaned);
    if (!parsed.success) {
      throw new Error(`Ledger row ${i + 2}: ${parsed.error.issues[0]?.message ?? "Invalid entry"}`);
    }
    return parsed.data as LedgerRow;
  });
}

export function validateEventRecords(rawRecords: Record<string, unknown>[]): EventRow[] {
  if (!rawRecords.length) throw new Error("Events CSV contains no rows.");
  return rawRecords.map((r, i) => {
    const cleaned = cleanRecord(r);
    const parsed = eventRowSchema.safeParse(cleaned);
    if (!parsed.success) {
      throw new Error(`Event row ${i + 2}: ${parsed.error.issues[0]?.message ?? "Invalid event sample"}`);
    }
    const row = parsed.data as EventRow;
    if (!row.sampleType && row.eventType) {
      row.sampleType = row.eventType;
    }
    return row;
  });
}

export function parseMotorMapCsvText(text: string): MotorMapPoint[] {
  const res = Papa.parse<unknown[]>(text, {
    header: false,
    dynamicTyping: true,
    skipEmptyLines: true,
  });
  if (res.errors.length) {
    throw new Error(res.errors[0].message);
  }
  const points: MotorMapPoint[] = [];
  for (const row of res.data) {
    if (!Array.isArray(row) || row.length < 3) continue;
    const rpm = Number(row[0]);
    const torque = Number(row[1]);
    let eff = Number(row[2]);
    if (!Number.isFinite(rpm) || !Number.isFinite(torque) || !Number.isFinite(eff)) continue;
    if (eff > 1.5) eff = eff / 100;
    eff = Math.min(0.99, Math.max(0.5, eff));
    points.push({ motorSpeed_rpm: rpm, motorTorque_Nm: torque, efficiency: eff });
  }
  if (points.length < 3) {
    throw new Error("Motor efficiency map requires at least 3 numeric [rpm, torque_Nm, efficiency] rows.");
  }
  return points;
}

export function refreshRunCapabilities(run: RunData): RunData {
  const { integrity } = run.series.length
    ? validateSeriesRecords(run.series, run.meta)
    : { integrity: run.integrity };
  const capabilities = buildCapabilities(integrity, run.ledger.length, run.motorMap.length, run.meta);
  return {
    ...run,
    schemaVersion: integrity.schemaVersion,
    integrity,
    capabilities,
  };
}

