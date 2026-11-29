import { computeRunMetrics, type RunMetrics } from "./metrics";
import { MATLAB_PARAMETERS } from "./parameters";
import type { EventRow, RunData } from "./types";

export interface ComparabilityResult {
  comparable: boolean;
  warnings: string[];
  missingChecks: string[];
}

export interface ParameterDiffItem {
  key: string;
  label: string;
  unit: string;
  baselineVal: string;
  candidateVal: string;
}

export interface MissionCriteria {
  targetDistance_km: number;
  minArrivalSOC_pct: number;
  maxPeakPower_kW: number | null;
  maxTrackingError_kmh: number | null;
  weightEnergy: number;
  weightSOC: number;
  weightPeakPower: number;
  lexicographic: boolean;
}

export interface RankedRunEntry {
  runId: string;
  runName: string;
  metrics: RunMetrics;
  passesHardConstraints: boolean;
  constraintNotes: string[];
  normalizedScore: number | null;
  rank: number;
  paretoOptimal: boolean;
  rankStableUnderPerturbation: boolean | null;
}

export interface AlignedEventMatch {
  baselineSample: EventRow;
  candidateSample: EventRow;
  timeDelta_s: number;
  powerDelta_kW: number | null;
}

function getDt(run: RunData): number | null {
  if (typeof run.meta?.dt_s === "number" && Number.isFinite(run.meta.dt_s)) return run.meta.dt_s;
  if (run.series.length >= 2) {
    return run.series[1].time_s - run.series[0].time_s;
  }
  return null;
}

function getInitSoc(run: RunData): number | null {
  const mp = (run.meta?.parameters ?? {}) as Record<string, unknown>;
  if (typeof run.meta?.initialSOC === "number") return run.meta.initialSOC;
  if (typeof mp.initialSOC === "number") return mp.initialSOC;
  if (typeof run.series[0]?.SOC_fraction === "number") return run.series[0].SOC_fraction;
  return null;
}

function getCapacity(run: RunData): number | null {
  const mp = (run.meta?.parameters ?? {}) as Record<string, unknown>;
  return typeof mp.batteryCapacity_kWh === "number" && Number.isFinite(mp.batteryCapacity_kWh)
    ? mp.batteryCapacity_kWh
    : null;
}

export function checkComparability(baseline: RunData, candidate: RunData): ComparabilityResult {
  const warnings: string[] = [];
  const missingChecks: string[] = [];

  if (baseline.isSynthetic !== candidate.isSynthetic) {
    warnings.push("Comparing synthetic demo data against an uploaded MATLAB run is not valid.");
  }

  const c1 = baseline.meta?.cycleLabel;
  const c2 = candidate.meta?.cycleLabel;
  if (!c1 || !c2) {
    missingChecks.push("Cycle identity (cycleLabel) missing in one or both metadata files.");
  } else if (String(c1) !== String(c2)) {
    warnings.push(`Cycle mismatch: "${String(c1)}" vs "${String(c2)}".`);
  }

  const dt1 = getDt(baseline);
  const dt2 = getDt(candidate);
  if (dt1 === null || dt2 === null) {
    missingChecks.push("Timestep (dt_s) could not be verified.");
  } else if (Math.abs(dt1 - dt2) > 1e-4) {
    warnings.push(`Timestep differs: ${dt1.toFixed(3)} s vs ${dt2.toFixed(3)} s.`);
  }

  const g1 = baseline.series.map((r) => r.grade_deg).filter((x): x is number => typeof x === "number");
  const g2 = candidate.series.map((r) => r.grade_deg).filter((x): x is number => typeof x === "number");
  if (!g1.length || !g2.length) {
    missingChecks.push("Grade profile check unavailable (grade_deg missing in one or both runs).");
  } else {
    const n = Math.min(g1.length, g2.length);
    let maxDiff = 0;
    for (let i = 0; i < n; i++) {
      maxDiff = Math.max(maxDiff, Math.abs(g1[i] - g2[i]));
    }
    if (maxDiff > 0.05) {
      warnings.push(`Road grade profile differs (max delta ${maxDiff.toFixed(2)}°).`);
    }
  }

  const s1 = getInitSoc(baseline);
  const s2 = getInitSoc(candidate);
  if (s1 === null || s2 === null) {
    missingChecks.push("Initial SOC comparison unavailable.");
  } else if (Math.abs(s1 - s2) > 0.005) {
    warnings.push(`Initial SOC differs: ${(s1 * 100).toFixed(1)}% vs ${(s2 * 100).toFixed(1)}%.`);
  }

  const cap1 = getCapacity(baseline);
  const cap2 = getCapacity(candidate);
  if (cap1 === null || cap2 === null) {
    missingChecks.push("Battery capacity check unavailable (missing from run metadata parameters).");
  } else if (Math.abs(cap1 - cap2) > 0.01) {
    warnings.push(`Battery capacity differs: ${cap1} kWh vs ${cap2} kWh.`);
  }

  return {
    comparable: warnings.length === 0,
    warnings,
    missingChecks,
  };
}

export function diffRunParameters(baseline: RunData, candidate: RunData): ParameterDiffItem[] {
  const p1 = (baseline.meta?.parameters ?? {}) as Record<string, unknown>;
  const p2 = (candidate.meta?.parameters ?? {}) as Record<string, unknown>;
  const diffs: ParameterDiffItem[] = [];

  for (const spec of MATLAB_PARAMETERS) {
    const v1 = p1[spec.key];
    const v2 = p2[spec.key];
    if (v1 === undefined && v2 === undefined) continue;
    if (v1 !== v2) {
      diffs.push({
        key: spec.key,
        label: spec.label,
        unit: spec.unit,
        baselineVal: v1 === undefined ? "Missing" : String(v1),
        candidateVal: v2 === undefined ? "Missing" : String(v2),
      });
    }
  }
  return diffs;
}

function computeScores(
  items: Array<{ id: string; m: RunMetrics }>,
  wE: number,
  wS: number,
  wP: number
): Map<string, number> {
  const wSum = wE + wS + wP || 1;
  const eVals = items.map((x) => x.m.netEnergy_kWh);
  const pVals = items.map((x) => x.m.peakDischarge_kW);
  const sVals = items
    .map((x) => x.m.arrivalSOC_pct)
    .filter((v): v is number => v !== null);

  const eMin = Math.min(...eVals);
  const eSpan = Math.max(1e-9, Math.max(...eVals) - eMin);
  const pMin = Math.min(...pVals);
  const pSpan = Math.max(1e-9, Math.max(...pVals) - pMin);
  const sMin = sVals.length ? Math.min(...sVals) : 0;
  const sSpan = sVals.length ? Math.max(1e-9, Math.max(...sVals) - sMin) : 1;

  const out = new Map<string, number>();
  for (const { id, m } of items) {
    // Higher score = lower energy, higher arrival SOC, lower peak power
    const normE = eVals.length > 1 ? 1 - (m.netEnergy_kWh - eMin) / eSpan : 1;
    const normP = pVals.length > 1 ? 1 - (m.peakDischarge_kW - pMin) / pSpan : 1;
    const normS =
      m.arrivalSOC_pct !== null && sVals.length > 1 ? (m.arrivalSOC_pct - sMin) / sSpan : 1;
    const score = (wE * normE + wS * normS + wP * normP) / wSum;
    out.set(id, score);
  }
  return out;
}

export function rankUploadedRuns(runs: RunData[], criteria: MissionCriteria): RankedRunEntry[] {
  const valid = runs
    .map((r) => ({ run: r, m: computeRunMetrics(r) }))
    .filter((x): x is { run: RunData; m: RunMetrics } => x.m !== null);

  if (!valid.length) return [];

  const scoreMap = computeScores(
    valid.map((v) => ({ id: v.run.id, m: v.m })),
    criteria.weightEnergy,
    criteria.weightSOC,
    criteria.weightPeakPower
  );

  // Rank stability: perturb weights +/-15% when >= 2 runs exist
  const baseOrder = [...valid]
    .sort((a, b) => (scoreMap.get(b.run.id) ?? 0) - (scoreMap.get(a.run.id) ?? 0))
    .map((x) => x.run.id);

  const perturbedOrders: string[][] = [];
  if (valid.length >= 2) {
    const tweaks: [number, number, number][] = [
      [criteria.weightEnergy * 1.15, criteria.weightSOC * 0.85, criteria.weightPeakPower],
      [criteria.weightEnergy * 0.85, criteria.weightSOC * 1.15, criteria.weightPeakPower],
      [criteria.weightEnergy, criteria.weightSOC * 0.85, criteria.weightPeakPower * 1.15],
    ];
    for (const [we, ws, wp] of tweaks) {
      const m = computeScores(
        valid.map((v) => ({ id: v.run.id, m: v.m })),
        we,
        ws,
        wp
      );
      perturbedOrders.push(
        [...valid].sort((a, b) => (m.get(b.run.id) ?? 0) - (m.get(a.run.id) ?? 0)).map((x) => x.run.id)
      );
    }
  }

  const entries: RankedRunEntry[] = valid.map(({ run, m }) => {
    const constraintNotes: string[] = [];
    let passes = true;

    if (m.distance_km === null) {
      passes = false;
      constraintNotes.push("Distance unavailable");
    } else if (m.distance_km < criteria.targetDistance_km) {
      passes = false;
      constraintNotes.push(`Distance ${m.distance_km.toFixed(2)} < ${criteria.targetDistance_km} km`);
    }

    if (m.arrivalSOC_pct === null) {
      passes = false;
      constraintNotes.push("Arrival SOC unavailable");
    } else if (m.arrivalSOC_pct < criteria.minArrivalSOC_pct) {
      passes = false;
      constraintNotes.push(`SOC ${m.arrivalSOC_pct.toFixed(1)}% < ${criteria.minArrivalSOC_pct}%`);
    }

    if (criteria.maxPeakPower_kW !== null && m.peakDischarge_kW > criteria.maxPeakPower_kW) {
      passes = false;
      constraintNotes.push(`Peak ${m.peakDischarge_kW.toFixed(1)} > ${criteria.maxPeakPower_kW} kW`);
    }

    if (criteria.maxTrackingError_kmh !== null) {
      if (m.trackingRmse_kmh === null) {
        passes = false;
        constraintNotes.push("Tracking error unavailable");
      } else if (m.trackingRmse_kmh > criteria.maxTrackingError_kmh) {
        passes = false;
        constraintNotes.push(`RMSE ${m.trackingRmse_kmh.toFixed(2)} > ${criteria.maxTrackingError_kmh} km/h`);
      }
    }

    // Pareto dominance check (lower netEnergy, higher arrivalSOC, lower peakDischarge)
    const dominated = valid.some(({ run: otherRun, m: om }) => {
      if (otherRun.id === run.id) return false;
      const eBetterOrEq = om.netEnergy_kWh <= m.netEnergy_kWh;
      const pBetterOrEq = om.peakDischarge_kW <= m.peakDischarge_kW;
      const sBetterOrEq =
        om.arrivalSOC_pct !== null && m.arrivalSOC_pct !== null ? om.arrivalSOC_pct >= m.arrivalSOC_pct : true;
      const strictlyBetter =
        om.netEnergy_kWh < m.netEnergy_kWh ||
        om.peakDischarge_kW < m.peakDischarge_kW ||
        (om.arrivalSOC_pct !== null && m.arrivalSOC_pct !== null && om.arrivalSOC_pct > m.arrivalSOC_pct);
      return eBetterOrEq && pBetterOrEq && sBetterOrEq && strictlyBetter;
    });

    const basePos = baseOrder.indexOf(run.id);
    const stable =
      valid.length >= 2 ? perturbedOrders.every((ord) => ord.indexOf(run.id) === basePos) : null;

    return {
      runId: run.id,
      runName: run.name,
      metrics: m,
      passesHardConstraints: passes,
      constraintNotes,
      normalizedScore: scoreMap.get(run.id) ?? null,
      rank: 0,
      paretoOptimal: !dominated,
      rankStableUnderPerturbation: stable,
    };
  });

  entries.sort((a, b) => {
    if (a.passesHardConstraints !== b.passesHardConstraints) {
      return a.passesHardConstraints ? -1 : 1;
    }
    if (criteria.lexicographic) {
      const eDiff = a.metrics.netEnergy_kWh - b.metrics.netEnergy_kWh;
      if (Math.abs(eDiff) > 1e-5) return eDiff;
      const sDiff = (b.metrics.arrivalSOC_pct ?? 0) - (a.metrics.arrivalSOC_pct ?? 0);
      if (Math.abs(sDiff) > 1e-4) return sDiff;
      return a.metrics.peakDischarge_kW - b.metrics.peakDischarge_kW;
    }
    return (b.normalizedScore ?? 0) - (a.normalizedScore ?? 0);
  });

  return entries.map((e, idx) => ({ ...e, rank: idx + 1 }));
}

export function matchAlignedEventSamples(
  baseline: RunData,
  candidate: RunData,
  maxTimeGap_s = 2.0
): AlignedEventMatch[] {
  if (!baseline.events.length || !candidate.events.length) return [];
  const matches: AlignedEventMatch[] = [];
  for (const bEv of baseline.events) {
    let best: EventRow | null = null;
    let bestGap = Infinity;
    for (const cEv of candidate.events) {
      const gap = Math.abs(bEv.time_s - cEv.time_s);
      if (gap <= maxTimeGap_s && gap < bestGap) {
        bestGap = gap;
        best = cEv;
      }
    }
    if (best) {
      const p1 = typeof bEv.batteryPower_W === "number" ? bEv.batteryPower_W / 1000 : null;
      const p2 = typeof best.batteryPower_W === "number" ? best.batteryPower_W / 1000 : null;
      matches.push({
        baselineSample: bEv,
        candidateSample: best,
        timeDelta_s: best.time_s - bEv.time_s,
        powerDelta_kW: p1 !== null && p2 !== null ? p2 - p1 : null,
      });
    }
  }
  return matches;
}

