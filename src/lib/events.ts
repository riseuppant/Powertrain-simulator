import type { SeriesRow } from "./types";

export interface EventDetectionConfig {
  demandThreshold_kW: number;
  regenThreshold_kW: number;
  mergeGap_s: number;
  minDuration_s: number;
}

export interface DetectedEventWindow {
  id: string;
  kind: "High-demand window" | "Regeneration window";
  startTime_s: number;
  endTime_s: number;
  duration_s: number;
  sampleCount: number;
  peakPower_kW: number;
  energy_kWh: number;
  meanSpeed_kmh: number | null;
  meanGrade_deg: number | null;
  peakMotorTorque_Nm: number | null;
}

function buildWindowsForKind(
  rows: SeriesRow[],
  kind: "High-demand window" | "Regeneration window",
  matches: (r: SeriesRow) => boolean,
  mergeGap_s: number,
  minDuration_s: number
): DetectedEventWindow[] {
  const spans: Array<{ startIdx: number; endIdx: number }> = [];
  let curStart: number | null = null;
  let lastMatchIdx: number | null = null;

  for (let i = 0; i < rows.length; i++) {
    if (matches(rows[i])) {
      if (curStart === null) {
        curStart = i;
        lastMatchIdx = i;
      } else {
        lastMatchIdx = i;
      }
    } else if (curStart !== null && lastMatchIdx !== null) {
      const gap = rows[i].time_s - rows[lastMatchIdx].time_s;
      if (gap > mergeGap_s) {
        spans.push({ startIdx: curStart, endIdx: lastMatchIdx });
        curStart = null;
        lastMatchIdx = null;
      }
    }
  }
  if (curStart !== null && lastMatchIdx !== null) {
    spans.push({ startIdx: curStart, endIdx: lastMatchIdx });
  }

  const out: DetectedEventWindow[] = [];
  for (let sIdx = 0; sIdx < spans.length; sIdx++) {
    const { startIdx, endIdx } = spans[sIdx];
    const startTime_s = rows[startIdx].time_s;
    const endTime_s = rows[endIdx].time_s;
    const duration_s = Math.max(0, endTime_s - startTime_s);
    if (duration_s < minDuration_s) continue;

    let peakPower_kW = 0;
    let energyWs = 0;
    let speedSum = 0;
    let speedCount = 0;
    let gradeSum = 0;
    let gradeCount = 0;
    let peakTorque = 0;
    let hasTorque = false;

    for (let i = startIdx; i <= endIdx; i++) {
      const r = rows[i];
      const pKw = r.batteryPower_W / 1000;
      if (kind === "High-demand window") {
        if (pKw > peakPower_kW) peakPower_kW = pKw;
      } else {
        if (pKw < peakPower_kW) peakPower_kW = pKw;
      }
      if (typeof r.vehicleSpeed_kmh === "number") {
        speedSum += r.vehicleSpeed_kmh;
        speedCount++;
      }
      if (typeof r.grade_deg === "number") {
        gradeSum += r.grade_deg;
        gradeCount++;
      }
      if (typeof r.motorTorque_Nm === "number") {
        hasTorque = true;
        if (Math.abs(r.motorTorque_Nm) > peakTorque) peakTorque = Math.abs(r.motorTorque_Nm);
      }
      if (i > startIdx) {
        const dt = rows[i].time_s - rows[i - 1].time_s;
        if (dt > 0) {
          energyWs += ((r.batteryPower_W + rows[i - 1].batteryPower_W) / 2) * dt;
        }
      }
    }

    out.push({
      id: `${kind === "High-demand window" ? "dem" : "reg"}-${sIdx + 1}-${startTime_s}`,
      kind,
      startTime_s,
      endTime_s,
      duration_s,
      sampleCount: endIdx - startIdx + 1,
      peakPower_kW,
      energy_kWh: energyWs / 3_600_000,
      meanSpeed_kmh: speedCount ? speedSum / speedCount : null,
      meanGrade_deg: gradeCount ? gradeSum / gradeCount : null,
      peakMotorTorque_Nm: hasTorque ? peakTorque : null,
    });
  }

  return out;
}

/**
 * Website-detected event windows across the uploaded time series.
 * Distinct from MATLAB's EV_energy_events.csv discrete top samples.
 */
export function detectEventWindows(
  rows: SeriesRow[],
  config: EventDetectionConfig
): DetectedEventWindow[] {
  if (rows.length < 2) return [];
  const demand = buildWindowsForKind(
    rows,
    "High-demand window",
    (r) => r.batteryPower_W / 1000 >= config.demandThreshold_kW,
    config.mergeGap_s,
    config.minDuration_s
  );
  const regen = buildWindowsForKind(
    rows,
    "Regeneration window",
    (r) => r.batteryPower_W / 1000 <= -Math.abs(config.regenThreshold_kW),
    config.mergeGap_s,
    config.minDuration_s
  );
  return [...demand, ...regen].sort((a, b) => a.startTime_s - b.startTime_s);
}

