"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { computeRunMetrics, fmt } from "@/lib/metrics";
import { checkComparability, diffRunParameters, rankUploadedRuns } from "@/lib/comparison";
import { TelemetryChart } from "@/components/TelemetryChart";

export function CompareMission() {
  const runs = useStore((s) => s.runs);
  const baselineId = useStore((s) => s.baselineRunId);
  const setBaselineRun = useStore((s) => s.setBaselineRun);
  const override = useStore((s) => s.overrideComparability);
  const setOverride = useStore((s) => s.setOverrideComparability);
  const removeRun = useStore((s) => s.removeRun);

  const [missionKm, setMissionKm] = useState(100);
  const [minSOC, setMinSOC] = useState(20);
  const [maxPeakKw, setMaxPeakKw] = useState<number | "">("");
  const [wEnergy, setWEnergy] = useState(0.6);
  const [wSOC, setWSOC] = useState(0.3);
  const [wPeak, setWPeak] = useState(0.1);
  const [paperKwh100, setPaperKwh100] = useState("");

  const baseline = useMemo(() => runs.find((r) => r.id === baselineId) ?? runs[0], [runs, baselineId]);
  const others = useMemo(() => runs.filter((r) => r.id !== baseline?.id), [runs, baseline]);

  const allMetrics = useMemo(() => runs.map((r) => ({ id: r.id, metrics: computeRunMetrics(r) })), [runs]);
  const baselineMetrics = allMetrics.find((x) => x.id === baseline?.id)?.metrics ?? null;

  const comparability = useMemo(() =>
    baseline && others.length > 0 ? checkComparability(baseline, others[0]) : null,
    [baseline, others]
  );

  const paramDiffs = useMemo(() =>
    baseline && others.length ? diffRunParameters(baseline, others[0]) : [],
    [baseline, others]
  );

  const ranking = useMemo(() => {
    if (runs.length < 2) return null;
    return rankUploadedRuns(runs, {
      targetDistance_km: missionKm,
      minArrivalSOC_pct: minSOC,
      maxPeakPower_kW: maxPeakKw !== "" ? maxPeakKw : null,
      maxTrackingError_kmh: null,
      weightEnergy: wEnergy,
      weightSOC: wSOC,
      weightPeakPower: wPeak,
      lexicographic: false,
    });
  }, [runs, missionKm, minSOC, maxPeakKw, wEnergy, wSOC, wPeak]);

  if (runs.length === 0) {
    return (
      <div className="stack stack-20">
        <div className="callout">Upload at least one MATLAB run to use this section.</div>
      </div>
    );
  }

  return (
    <div className="stack stack-20">
      <div>
        <h2 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>Compare & Mission Planner</h2>
        <p className="text-muted" style={{ fontSize: 13, margin: 0 }}>
          Compares uploaded MATLAB runs directly. The browser does not recalculate powertrain physics.
        </p>
      </div>

      {/* ── Baseline selector ────────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <p className="panel-title">Baseline run</p>
            <p className="panel-sub">All deltas are measured against the baseline.</p>
          </div>
          <div className="seg">
            {runs.map((r) => (
              <button
                key={r.id}
                className={`seg-btn${r.id === baseline?.id ? " active" : ""}`}
                onClick={() => setBaselineRun(r.id)}
              >
                {r.name}
              </button>
            ))}
          </div>
        </div>

        {/* Comparability check */}
        {comparability && comparability.warnings.length > 0 && (
          <div className="callout callout-amber" style={{ fontSize: 12, marginTop: 8 }}>
            <div className="row-between">
              <strong>Comparability warnings ({comparability.warnings.length})</strong>
              {!override && (
                <button className="btn" style={{ fontSize: 11 }} onClick={() => setOverride(true)}>
                  Override (proceed with warning)
                </button>
              )}
            </div>
            <ul style={{ margin: "6px 0 0 16px", padding: 0 }}>
              {comparability.warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
            {override && (
              <div style={{ marginTop: 6, fontWeight: 600, color: "var(--amber)" }}>
                ⚠ Override active - comparability issues not resolved.
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Delta cards ──────────────────────────────────────── */}
      {baseline && others.length > 0 && (
        <>
          {others.map((compareRun) => {
            const cm = allMetrics.find((x) => x.id === compareRun.id)?.metrics;
            const bm = baselineMetrics;
            if (!cm || !bm) return null;

            const dEnergy = cm.netEnergy_kWh - bm.netEnergy_kWh;
            const dConsumption = cm.whPerKm !== null && bm.whPerKm !== null ? cm.whPerKm - bm.whPerKm : null;
            const dSOC = cm.arrivalSOC_pct !== null && bm.arrivalSOC_pct !== null ? cm.arrivalSOC_pct - bm.arrivalSOC_pct : null;
            const dPeak = cm.peakDischarge_kW - bm.peakDischarge_kW;

            return (
              <div key={compareRun.id} className="panel">
                <div className="panel-header">
                  <div>
                    <p className="panel-title">{baseline.name} → {compareRun.name}</p>
                    <p className="panel-sub">Delta (compare minus baseline)</p>
                  </div>
                  <button className="btn btn-ghost" onClick={() => removeRun(compareRun.id)} style={{ fontSize: 11 }}>
                    Remove
                  </button>
                </div>

                <div className="delta-grid" style={{ marginBottom: 16 }}>
                  <div className="delta-card">
                    <div className="delta-label">Net energy delta</div>
                    <div className={`delta-value${dEnergy > 0 ? " pos" : dEnergy < 0 ? " neg" : ""}`}>
                      {dEnergy >= 0 ? "+" : ""}{fmt(dEnergy, 3)} <small style={{ fontSize: 13 }}>kWh</small>
                    </div>
                    <div className="delta-note">{fmt(bm.netEnergy_kWh, 2)} vs {fmt(cm.netEnergy_kWh, 2)} kWh</div>
                  </div>

                  <div className="delta-card">
                    <div className="delta-label">Consumption delta</div>
                    <div className={`delta-value${dConsumption !== null && dConsumption > 0 ? " pos" : dConsumption !== null && dConsumption < 0 ? " neg" : ""}`}>
                      {dConsumption !== null ? `${dConsumption >= 0 ? "+" : ""}${fmt(dConsumption, 1)}` : "--"} <small style={{ fontSize: 13 }}>Wh/km</small>
                    </div>
                    <div className="delta-note">{fmt(bm.whPerKm, 1)} vs {fmt(cm.whPerKm, 1)} Wh/km</div>
                  </div>

                  <div className="delta-card">
                    <div className="delta-label">Arrival SOC delta</div>
                    <div className={`delta-value${dSOC !== null && dSOC < 0 ? " pos" : dSOC !== null && dSOC > 0 ? " neg" : ""}`}>
                      {dSOC !== null ? `${dSOC >= 0 ? "+" : ""}${fmt(dSOC, 1)}` : "--"} <small style={{ fontSize: 13 }}>%</small>
                    </div>
                    <div className="delta-note">{fmt(bm.arrivalSOC_pct, 1)}% vs {fmt(cm.arrivalSOC_pct, 1)}%</div>
                  </div>

                  <div className="delta-card">
                    <div className="delta-label">Peak discharge delta</div>
                    <div className={`delta-value${dPeak > 0 ? " pos" : dPeak < 0 ? " neg" : ""}`}>
                      {dPeak >= 0 ? "+" : ""}{fmt(dPeak, 2)} <small style={{ fontSize: 13 }}>kW</small>
                    </div>
                    <div className="delta-note">{fmt(bm.peakDischarge_kW, 1)} vs {fmt(cm.peakDischarge_kW, 1)} kW</div>
                  </div>
                </div>

                {/* Overlaid power traces */}
                {baseline.series.length > 0 && compareRun.series.length > 0 && (
                  <TelemetryChart
                    rows={baseline.series}
                    primaryKey="batteryPower_W"
                    primaryLabel={baseline.name}
                    unit="kW"
                    secondaryRows={compareRun.series}
                    secondaryKey="batteryPower_W"
                    secondaryLabel={compareRun.name}
                    accentColor="var(--lime)"
                    scale={0.001}
                    decimals={2}
                    height={200}
                  />
                )}
              </div>
            );
          })}

          {/* Parameter diff */}
          {paramDiffs.length > 0 && (
            <div className="panel">
              <div className="panel-header">
                <p className="panel-title">Parameter differences</p>
                <p className="panel-sub">From metadata of compared runs</p>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>Parameter</th><th>Baseline</th><th>Compare</th></tr>
                  </thead>
                  <tbody>
                    {paramDiffs.map((d, i) => (
                      <tr key={i}>
                        <td className="mono">{d.key}</td>
                        <td className="mono">{d.baselineVal}</td>
                        <td className="mono">{d.candidateVal}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* ── Mission criteria ─────────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <p className="panel-title">Mission criteria and ranking</p>
            <p className="panel-sub">
              Ranks uploaded runs by weighted score after hard-constraint elimination. Runs are ranked, not recommended.
            </p>
          </div>
        </div>

        <div className="grid-3" style={{ marginBottom: 16 }}>
          <div className="field">
            <label className="field-label">Target distance (km)</label>
            <input type="number" min={0} value={missionKm} onChange={(e) => setMissionKm(Number(e.target.value) || 0)} />
          </div>
          <div className="field">
            <label className="field-label">Min arrival SOC (%)</label>
            <input type="number" min={0} max={100} value={minSOC} onChange={(e) => setMinSOC(Number(e.target.value) || 0)} />
          </div>
          <div className="field">
            <label className="field-label">Max peak power (kW, optional)</label>
            <input type="number" min={0} value={maxPeakKw} onChange={(e) => setMaxPeakKw(e.target.value === "" ? "" : Number(e.target.value))} placeholder="No limit" />
          </div>
        </div>

        <div className="grid-3" style={{ marginBottom: 16 }}>
          <div className="field">
            <label className="field-label">Weight: energy (0–1)</label>
            <input type="number" min={0} max={1} step={0.05} value={wEnergy} onChange={(e) => setWEnergy(Number(e.target.value) || 0)} />
          </div>
          <div className="field">
            <label className="field-label">Weight: final SOC (0–1)</label>
            <input type="number" min={0} max={1} step={0.05} value={wSOC} onChange={(e) => setWSOC(Number(e.target.value) || 0)} />
          </div>
          <div className="field">
            <label className="field-label">Weight: peak power (0–1)</label>
            <input type="number" min={0} max={1} step={0.05} value={wPeak} onChange={(e) => setWPeak(Number(e.target.value) || 0)} />
          </div>
        </div>

        <div className="callout" style={{ marginBottom: 16, fontSize: 12 }}>
          <strong>Scoring formula:</strong> Score = w_energy × (1 − normalizedEnergy) + w_SOC × normalizedSOC + w_peak × (1 − normalizedPeakPower).
          Runs failing hard constraints (distance or SOC) are excluded before scoring.
        </div>

        {ranking && (
          <div className="table-wrap">
            <table className="table" aria-label="Run ranking">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Run</th>
                  <th>Hard pass</th>
                  <th>Score</th>
                  <th>Pareto</th>
                  <th>Rank ± stability</th>
                  <th>Distance</th>
                  <th>Arrival SOC</th>
                  <th>Peak kW</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((r, i) => {
                  const m = allMetrics.find((x) => x.id === r.runId)?.metrics;
                  return (
                    <tr key={r.runId}>
                      <td className="mono">{i + 1}</td>
                      <td><strong>{r.runName}</strong></td>
                      <td>
                        <span className={`pill ${r.passesHardConstraints ? "pill-lime" : "pill-red"}`}>
                          {r.passesHardConstraints ? "Pass" : "Fail"}
                        </span>
                      </td>
                      <td className="mono">{r.passesHardConstraints ? fmt(r.normalizedScore, 3) : "-"}</td>
                      <td>{r.paretoOptimal ? <span className="pill pill-cyan">Pareto</span> : "-"}</td>
                      <td className="mono">{r.rankStableUnderPerturbation === null ? "-" : r.rankStableUnderPerturbation ? "Stable" : "Sensitive"}</td>
                      <td className="mono">{fmt(m?.distance_km, 2)} km</td>
                      <td className="mono">{fmt(m?.arrivalSOC_pct, 1)} %</td>
                      <td className="mono">{fmt(m?.peakDischarge_kW, 1)} kW</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {runs.length < 2 && (
          <div className="callout" style={{ marginTop: 10 }}>
            Upload a second run to enable ranking and comparison.
          </div>
        )}
      </div>

      {/* ── Literature benchmark ─────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <p className="panel-title">Literature benchmark</p>
            <p className="panel-sub">Compare simulated consumption with a paper-reported value</p>
          </div>
        </div>
        <div className="field" style={{ maxWidth: 300 }}>
          <label className="field-label">Paper-reported consumption (kWh/100 km)</label>
          <input type="number" step="0.1" placeholder="e.g. 15.4" value={paperKwh100} onChange={(e) => setPaperKwh100(e.target.value)} />
        </div>
        {(() => {
          const paperNum = Number(paperKwh100);
          const bm = baselineMetrics;
          if (!paperKwh100.trim() || !Number.isFinite(paperNum) || paperNum <= 0 || !bm || bm.kWhPer100km === null) return (
            <div className="callout" style={{ marginTop: 10, fontSize: 12 }}>
              Confirm drive cycle, vehicle parameters, and units match before interpreting any numerical difference.
              A numerical match does not establish model validation.
            </div>
          );
          const diff = ((bm.kWhPer100km - paperNum) / paperNum) * 100;
          return (
            <div className="callout callout-lime" style={{ marginTop: 10, fontSize: 12 }}>
              Simulated: <strong>{fmt(bm.kWhPer100km, 2)} kWh/100 km</strong> vs Paper: <strong>{fmt(paperNum, 2)} kWh/100 km</strong>{" "}
              ({diff >= 0 ? "+" : ""}{fmt(diff, 1)}%). A numerical match is not validation - verify cycle, vehicle, and model assumptions first.
            </div>
          );
        })()}
      </div>
    </div>
  );
}

