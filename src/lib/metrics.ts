import type { RunData, SeriesRow } from "./types";

export interface RunMetrics {
  duration_s: number;
  startTime_s: number;
  endTime_s: number;
  distance_km: number | null;
  netEnergy_kWh: number;
  whPerKm: number | null;
  kWhPer100km: number | null;
  initialSOC_pct: number | null;
  arrivalSOC_pct: number | null;
  socDelta_pct: number | null;
  peakDischarge_kW: number;
  peakRegen_kW: number;
  maxMotorRpm: number | null;
  maxMotorTorque_Nm: number | null;
  trackingRmse_kmh: number | null;
  trackingMaxError_kmh: number | null;
  extrapolatedRange_km: number | null;
  regenWheelEnergy_kWh: number | null;
  frictionWheelEnergy_kWh: number | null;
  regenBrakingShare_pct: number | null;
  auxEnergy_kWh: number | null;
  lateralInputEnergy_kWh: number | null;
  lateralTireLoss_kWh: number | null;
  avgRollingForce_N: number | null;
  avgAeroForce_N: number | null;
  avgGradeForce_N: number | null;
  highDemandSamples: number;
  peakCurrent_A: number | null;
}

function integrate(rows: SeriesRow[], key: string, mode: "signed" | "positive" | "negative-mag"): number | null {
  const hasAny = rows.some((r) => typeof r[key] === "number" && Number.isFinite(r[key] as number));
  if (!hasAny || rows.length < 2) return null;
  let sumWs = 0;
  for (let i = 1; i < rows.length; i++) {
    const dt = (Number(rows[i].time_s) || 0) - (Number(rows[i - 1].time_s) || 0);
    if (dt <= 0) continue;
    const a = Number(rows[i - 1][key]) || 0;
    const b = Number(rows[i][key]) || 0;
    const fa = mode === "positive" ? Math.max(0, a) : mode === "negative-mag" ? Math.max(0, -a) : a;
    const fb = mode === "positive" ? Math.max(0, b) : mode === "negative-mag" ? Math.max(0, -b) : b;
    sumWs += ((fa + fb) / 2) * dt;
  }
  return sumWs / 3_600_000;
}

export function sliceSeriesByWindow(rows: SeriesRow[], window?: [number, number]): SeriesRow[] {
  if (!window || !rows.length) return rows;
  const [start, end] = window;
  const sliced = rows.filter((r) => r.time_s >= start && r.time_s <= end);
  return sliced.length >= 2 ? sliced : rows;
}

export function computeRunMetrics(
  run: RunData | undefined,
  window?: [number, number],
  highDemandThreshold_kW = 15
): RunMetrics | null {
  if (!run || !run.series.length) return null;
  const rows = sliceSeriesByWindow(run.series, window);
  const { capabilities } = run;

  let distKm = 0;
  let peakDischargeW = 0;
  let peakRegenW = 0;
  let maxRpm = 0;
  let maxTorque = 0;
  let errSqSum = 0;
  let errCount = 0;
  let maxAbsErr = 0;
  let sumRoll = 0;
  let sumAero = 0;
  let sumGrade = 0;
  let highDemandSamples = 0;
  let peakCurrent = 0;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const p = Number(r.batteryPower_W) || 0;
    if (p > peakDischargeW) peakDischargeW = p;
    if (p < peakRegenW) peakRegenW = p;
    if (p / 1000 >= highDemandThreshold_kW) highDemandSamples++;

    if (typeof r.motorSpeed_rpm === "number" && r.motorSpeed_rpm > maxRpm) {
      maxRpm = r.motorSpeed_rpm;
    }
    if (typeof r.motorTorque_Nm === "number" && Math.abs(r.motorTorque_Nm) > maxTorque) {
      maxTorque = Math.abs(r.motorTorque_Nm);
    }
    if (typeof r.batteryCurrent_A === "number" && Math.abs(r.batteryCurrent_A) > peakCurrent) {
      peakCurrent = Math.abs(r.batteryCurrent_A);
    }

    if (capabilities.canComputeTrackingError) {
      const target = Number(r.targetSpeed_kmh);
      const actual = Number(r.vehicleSpeed_kmh);
      if (Number.isFinite(target) && Number.isFinite(actual)) {
        const diff = Math.abs(target - actual);
        errSqSum += diff * diff;
        errCount++;
        if (diff > maxAbsErr) maxAbsErr = diff;
      }
    }

    if (capabilities.canShowRoadLoads) {
      sumRoll += Math.abs(Number(r.rollingForce_N) || 0);
      sumAero += Math.abs(Number(r.aeroForce_N) || 0);
      sumGrade += Math.abs(Number(r.gradeForce_N) || 0);
    }

    if (i > 0 && capabilities.canComputeDistance) {
      const prev = rows[i - 1];
      const dt = (Number(r.time_s) || 0) - (Number(prev.time_s) || 0);
      if (dt > 0) {
        const v0 = Math.max(0, Number(prev.vehicleSpeed_kmh) || 0);
        const v1 = Math.max(0, Number(r.vehicleSpeed_kmh) || 0);
        distKm += ((v0 + v1) / 7.2) * (dt / 1000);
      }
    }
  }

  const netEnergy_kWh = integrate(rows, "batteryPower_W", "signed") ?? 0;
  const distance_km = capabilities.canComputeDistance ? distKm : null;
  const whPerKm = distance_km !== null && distance_km > 0.001 ? (netEnergy_kWh * 1000) / distance_km : null;
  const kWhPer100km = whPerKm !== null ? whPerKm / 10 : null;

  const firstSoc = Number(rows[0]?.SOC_fraction);
  const lastSoc = Number(rows.at(-1)?.SOC_fraction);
  const initialSOC_pct = capabilities.canShowSOC && Number.isFinite(firstSoc) ? firstSoc * 100 : null;
  const arrivalSOC_pct = capabilities.canShowSOC && Number.isFinite(lastSoc) ? lastSoc * 100 : null;
  const socDelta_pct =
    initialSOC_pct !== null && arrivalSOC_pct !== null ? arrivalSOC_pct - initialSOC_pct : null;

  const regenWheelEnergy_kWh = capabilities.canShowBrakeSplit
    ? integrate(rows, "regenWheelPower_W", "negative-mag")
    : null;
  const frictionWheelEnergy_kWh = capabilities.canShowBrakeSplit
    ? integrate(rows, "frictionWheelPower_W", "negative-mag")
    : null;
  const totalBrakeWheel =
    regenWheelEnergy_kWh !== null && frictionWheelEnergy_kWh !== null
      ? regenWheelEnergy_kWh + frictionWheelEnergy_kWh
      : 0;
  const regenBrakingShare_pct =
    regenWheelEnergy_kWh !== null && totalBrakeWheel > 1e-6
      ? (regenWheelEnergy_kWh / totalBrakeWheel) * 100
      : null;

  // Extrapolated range: only if metadata provides batteryCapacity_kWh and initialSOC (or series SOC) and positive consumption
  const metaParams = (run.meta?.parameters ?? {}) as Record<string, unknown>;
  const capKwh =
    typeof metaParams.batteryCapacity_kWh === "number" && Number.isFinite(metaParams.batteryCapacity_kWh)
      ? metaParams.batteryCapacity_kWh
      : null;
  const initSocFrac =
    typeof run.meta?.initialSOC === "number"
      ? run.meta.initialSOC
      : typeof metaParams.initialSOC === "number"
      ? metaParams.initialSOC
      : initialSOC_pct !== null
      ? initialSOC_pct / 100
      : null;

  let extrapolatedRange_km: number | null = null;
  if (
    !window &&
    typeof run.meta?.estimatedRange_km === "number" &&
    Number.isFinite(run.meta.estimatedRange_km)
  ) {
    extrapolatedRange_km = run.meta.estimatedRange_km;
  } else if (capKwh !== null && initSocFrac !== null && kWhPer100km !== null && kWhPer100km > 0.01) {
    extrapolatedRange_km = (capKwh * initSocFrac) / (kWhPer100km / 100);
  }

  return {
    duration_s: (Number(rows.at(-1)?.time_s) || 0) - (Number(rows[0]?.time_s) || 0),
    startTime_s: Number(rows[0]?.time_s) || 0,
    endTime_s: Number(rows.at(-1)?.time_s) || 0,
    distance_km,
    netEnergy_kWh,
    whPerKm,
    kWhPer100km,
    initialSOC_pct,
    arrivalSOC_pct,
    socDelta_pct,
    peakDischarge_kW: peakDischargeW / 1000,
    peakRegen_kW: Math.abs(peakRegenW) / 1000,
    maxMotorRpm: capabilities.canShowMotorEnvelope ? maxRpm : null,
    maxMotorTorque_Nm: capabilities.canShowMotorEnvelope ? maxTorque : null,
    trackingRmse_kmh: errCount ? Math.sqrt(errSqSum / errCount) : null,
    trackingMaxError_kmh: errCount ? maxAbsErr : null,
    extrapolatedRange_km,
    regenWheelEnergy_kWh,
    frictionWheelEnergy_kWh,
    regenBrakingShare_pct,
    auxEnergy_kWh: capabilities.canShowAuxLoad ? integrate(rows, "auxPower_W", "positive") : null,
    lateralInputEnergy_kWh: run.integrity.hasLateralLossInput
      ? integrate(rows, "lateralLossInput_W", "positive")
      : null,
    lateralTireLoss_kWh: run.integrity.hasLateralModel
      ? integrate(rows, "lateralTireLoss_W", "positive")
      : null,
    avgRollingForce_N: capabilities.canShowRoadLoads ? sumRoll / rows.length : null,
    avgAeroForce_N: capabilities.canShowRoadLoads ? sumAero / rows.length : null,
    avgGradeForce_N: capabilities.canShowRoadLoads ? sumGrade / rows.length : null,
    highDemandSamples,
    peakCurrent_A: capabilities.canShowBatteryCurrent ? peakCurrent : null,
  };
}

/**
 * Min-max envelope preserving downsampler so long MATLAB traces keep exact peaks/troughs.
 */
// Alias for backwards compat with TelemetryChart (key param ignored for time-axis bucketing)
export function downsampleSeries(rows: SeriesRow[], maxPoints = 420): SeriesRow[] {
  return downsampleMinMax(rows, "batteryPower_W", maxPoints);
}

export function downsampleMinMax(rows: SeriesRow[], key: string, maxPoints = 460): SeriesRow[] {
  if (rows.length <= maxPoints) return rows;
  const bucketCount = Math.max(2, Math.floor(maxPoints / 2));
  const bucketSize = rows.length / bucketCount;
  const out: SeriesRow[] = [rows[0]];

  for (let b = 0; b < bucketCount; b++) {
    const start = Math.floor(b * bucketSize);
    const end = Math.min(rows.length, Math.floor((b + 1) * bucketSize));
    if (start >= end) continue;
    let minIdx = start;
    let maxIdx = start;
    let minVal = Number(rows[start][key]) || 0;
    let maxVal = minVal;
    for (let i = start + 1; i < end; i++) {
      const v = Number(rows[i][key]) || 0;
      if (v < minVal) {
        minVal = v;
        minIdx = i;
      }
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    }
    if (minIdx === maxIdx) {
      out.push(rows[minIdx]);
    } else if (minIdx < maxIdx) {
      out.push(rows[minIdx], rows[maxIdx]);
    } else {
      out.push(rows[maxIdx], rows[minIdx]);
    }
  }
  if (out[out.length - 1] !== rows[rows.length - 1]) {
    out.push(rows[rows.length - 1]);
  }
  return out;
}

export function fmt(v: number | null | undefined, decimals = 2): string {
  return typeof v === "number" && Number.isFinite(v) ? v.toFixed(decimals) : "--";
}
