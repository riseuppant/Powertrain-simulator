"use client";

import { useMemo, useState } from "react";
import type { RunData } from "@/lib/types";
import { computeRunMetrics, fmt } from "@/lib/metrics";
import { detectEventWindows } from "@/lib/events";
import { TelemetryChart } from "@/components/TelemetryChart";

export function EnergyAutopsy({ run }: { run: RunData }) {
  const rows = run.series;
  const ledger = run.ledger;
  const events = run.events;
  const cap = run.capabilities;
  const metrics = computeRunMetrics(run);

  const [demandThreshold, setDemandThreshold] = useState(15);
  const [mergeGap, setMergeGap] = useState(5);
  const [minDuration, setMinDuration] = useState(2);
  const [selectedWindowIdx, setSelectedWindowIdx] = useState<number | null>(null);
  const [eventFilter, setEventFilter] = useState<"all" | "demand" | "regen">("all");

  const detectedWindows = useMemo(() => {
    if (!cap.canDetectEventWindows) return [];
    return detectEventWindows(rows, {
      demandThreshold_kW: demandThreshold,
      regenThreshold_kW: 5,
      mergeGap_s: mergeGap,
      minDuration_s: minDuration,
    });
  }, [rows, cap.canDetectEventWindows, demandThreshold, mergeGap, minDuration]);

  const maxLedgerVal = Math.max(0.01, ...ledger.map((q) => Math.abs(Number(q.energy_kWh) || 0)));

  const filteredEvents = useMemo(() => {
    if (eventFilter === "all") return events;
    return events.filter((ev) => {
      const pwr = Number(ev.batteryPower_W) || 0;
      const label = String(ev.sampleType ?? ev.eventType ?? "").toLowerCase();
      if (eventFilter === "regen") return pwr < 0 || label.includes("regen");
      return pwr >= 0 && !label.includes("regen");
    });
  }, [events, eventFilter]);

  return (
    <div className="stack stack-20">
      <div>
        <h2 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>Energy Autopsy</h2>
        <p className="text-muted" style={{ fontSize: 13, margin: 0 }}>
          Modeled energy flows and road-load signals for the selected run. All values are simulation estimates.
        </p>
      </div>

      {/* ── Ledger ───────────────────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <p className="panel-title">Energy attribution ledger</p>
            <p className="panel-sub">
              These are gross modeled contributions from individual sub-models. They do <strong>not</strong> sum to net battery energy.
            </p>
          </div>
          <span className="pill">{ledger.length ? `${ledger.length} entries` : "Not uploaded"}</span>
        </div>
        {ledger.length > 0 ? (
          <div className="ledger-list">
            {ledger.map((item, idx) => {
              const val = Number(item.energy_kWh) || 0;
              const pct = Math.max(2, Math.min(100, (Math.abs(val) / maxLedgerVal) * 100));
              const isRegen = String(item.category).toLowerCase().includes("regen");
              const isNet = String(item.category).toLowerCase().includes("net");
              const color = isRegen ? "var(--cyan)" : isNet ? "var(--amber)" : "var(--lime)";
              return (
                <div key={`${item.category}-${idx}`} className="ledger-row">
                  <span className="ledger-label">{item.category}</span>
                  <div className="ledger-track">
                    <div className="ledger-fill" style={{ width: `${pct}%`, background: color }} />
                  </div>
                  <span className="ledger-num mono">{fmt(val, 3)} kWh</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="callout">
            Upload <code>EV_energy_ledger.csv</code> to see energy attribution.
          </div>
        )}
      </div>

      {/* ── Road loads ───────────────────────────────────────── */}
      {cap.canShowRoadLoads ? (
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-title">Road-load forces</p>
              <p className="panel-sub">Rolling (lime), aerodynamic (cyan), grade (amber) - different line styles for accessibility</p>
            </div>
            <span className="pill">N</span>
          </div>
          <div className="grid-2">
            <TelemetryChart rows={rows} primaryKey="rollingForce_N" primaryLabel="Rolling resistance" unit="N" accentColor="var(--lime)" decimals={0} height={180} />
            <TelemetryChart rows={rows} primaryKey="aeroForce_N" primaryLabel="Aerodynamic drag" unit="N" accentColor="var(--cyan)" decimals={0} height={180} />
          </div>
          {rows.some((r) => typeof r.gradeForce_N === "number") && (
            <div style={{ marginTop: 12 }}>
              <TelemetryChart rows={rows} primaryKey="gradeForce_N" primaryLabel="Grade force" unit="N" accentColor="var(--amber)" decimals={0} height={140} />
            </div>
          )}
        </div>
      ) : (
        <div className="panel">
          <p className="panel-title">Road-load forces</p>
          <div className="callout" style={{ marginTop: 10 }}>
            {cap.unavailableReasons.canShowRoadLoads ?? "Road-load columns not present in this run."}
          </div>
        </div>
      )}

      {/* ── Regen / friction brake split ─────────────────────── */}
      {cap.canShowBrakeSplit ? (
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-title">Regenerative vs. friction braking</p>
              <p className="panel-sub">
                Regen wheel power (cyan, negative = energy capture) and friction brake power (amber)
              </p>
            </div>
          </div>
          <div className="grid-2">
            <TelemetryChart rows={rows} primaryKey="regenWheelPower_W" primaryLabel="Regen wheel power" unit="kW" accentColor="var(--cyan)" scale={0.001} decimals={2} height={180} />
            <TelemetryChart rows={rows} primaryKey="frictionWheelPower_W" primaryLabel="Friction brake power" unit="kW" accentColor="var(--amber)" scale={0.001} decimals={2} height={180} />
          </div>
        </div>
      ) : (
        <div className="callout" style={{ fontSize: 12 }}>
          <strong>Brake split unavailable:</strong> {cap.unavailableReasons.canShowBrakeSplit ?? "Schema v2 columns required."}
        </div>
      )}

      {/* ── Auxiliary load ───────────────────────────────────── */}
      {cap.canShowAuxLoad && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-title">Auxiliary load</p>
              <p className="panel-sub">Constant baseline power draw (HVAC, electronics), not propulsion</p>
            </div>
            <span className="pill">W</span>
          </div>
          <TelemetryChart rows={rows} primaryKey="auxPower_W" primaryLabel="Auxiliary power" unit="W" accentColor="var(--violet)" decimals={0} height={140} />
        </div>
      )}

      {/* ── Lateral dynamics / external loss inputs ──────────── */}
      {run.integrity.hasLateralModel ? (
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-title">Curvature-based lateral estimate</p>
              <p className="panel-sub">Quasi-steady bicycle approximation; tire-slip power depends on supplied axle geometry and cornering stiffness.</p>
            </div>
            <span className="pill">Model estimate</span>
          </div>
          <div className="grid-2">
            <TelemetryChart rows={rows} primaryKey="lateralAccel_mps2" primaryLabel="Lateral acceleration" unit="m/s²" accentColor="var(--violet)" decimals={2} height={150} />
            <TelemetryChart rows={rows} primaryKey="frontLateralForce_N" primaryLabel="Front axle lateral force" unit="N" accentColor="var(--cyan)" decimals={0} height={150} />
            <TelemetryChart rows={rows} primaryKey="rearLateralForce_N" primaryLabel="Rear axle lateral force" unit="N" accentColor="var(--violet)" decimals={0} height={150} />
            <TelemetryChart rows={rows} primaryKey="lateralTireLoss_W" primaryLabel="Estimated tire-slip loss" unit="W" accentColor="var(--amber)" decimals={1} height={150} />
          </div>
          <div className="metric-note" style={{ marginTop: 10 }}>Estimated tire-slip energy: {fmt(metrics?.lateralTireLoss_kWh, 4)} kWh. This is an approximation and requires justified tire parameters.</div>
        </div>
      ) : run.integrity.hasLateralLossInput ? (
        <div className="callout callout-violet" style={{ fontSize: 12 }}>
          <strong>External lateral-loss input:</strong> this run has <code>lateralLossInput_W</code> but no curvature-based lateral model outputs. The external input is not calculated steering, yaw, or tire-force dynamics.
        </div>
      ) : (
        <div className="callout callout-violet" style={{ fontSize: 12 }}>
          Lateral dynamics are unavailable for this run. Add cycle curvature and required vehicle/tire parameters in MATLAB to calculate the model estimate.
        </div>
      )}

      {/* ── MATLAB event samples ─────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <p className="panel-title">MATLAB top samples</p>
            <p className="panel-sub">
              Discrete top samples from <code>EV_energy_events.csv</code> - not merged event windows.
            </p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <div className="seg">
              {(["all", "demand", "regen"] as const).map((f) => (
                <button key={f} className={`seg-btn${eventFilter === f ? " active" : ""}`} onClick={() => setEventFilter(f)}>
                  {f === "all" ? `All (${events.length})` : f === "demand" ? "Demand" : "Regen"}
                </button>
              ))}
            </div>
          </div>
        </div>
        {events.length > 0 ? (
          <div className="table-wrap">
            <table className="table" aria-label="MATLAB event samples">
              <thead>
                <tr>
                  <th>Time (s)</th>
                  <th>Type</th>
                  <th>Speed (km/h)</th>
                  <th>Battery power (kW)</th>
                  <th>SOC (%)</th>
                  <th>Grade (°)</th>
                </tr>
              </thead>
              <tbody>
                {filteredEvents.map((ev, i) => (
                  <tr key={`ev-${i}`}>
                    <td className="mono">{fmt(ev.time_s, 1)}</td>
                    <td>
                      <span className={`pill ${String(ev.sampleType ?? ev.eventType ?? "").toLowerCase().includes("regen") ? "pill-cyan" : "pill-lime"}`}>
                        {ev.sampleType ?? ev.eventType ?? "-"}
                      </span>
                    </td>
                    <td className="mono">{ev.speed_kmh !== undefined ? fmt(ev.speed_kmh, 1) : "-"}</td>
                    <td className="mono">{ev.batteryPower_W !== undefined ? fmt(Number(ev.batteryPower_W) / 1000, 2) : "-"}</td>
                    <td className="mono">{ev.SOC_fraction !== undefined ? fmt(Number(ev.SOC_fraction) * 100, 1) : "-"}</td>
                    <td className="mono">{ev.grade_deg !== undefined ? fmt(ev.grade_deg, 2) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="callout">
            Upload <code>EV_energy_events.csv</code> to see MATLAB top samples.
          </div>
        )}
      </div>

      {/* ── Website-detected event windows ───────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <p className="panel-title">Website-detected event windows</p>
            <p className="panel-sub">
              Computed by this website from the time-series data using editable thresholds, distinct from MATLAB&apos;s sample file above.
            </p>
          </div>
          <span className="pill">{cap.canDetectEventWindows ? `${detectedWindows.length} windows` : "Unavailable"}</span>
        </div>

        {cap.canDetectEventWindows ? (
          <>
            <div className="grid-3" style={{ marginBottom: 16 }}>
              <div className="field">
                <label className="field-label">Demand threshold (kW)</label>
                <input type="number" min={1} max={200} value={demandThreshold}
                  onChange={(e) => setDemandThreshold(Number(e.target.value) || 15)} />
              </div>
              <div className="field">
                <label className="field-label">Merge gap (s)</label>
                <input type="number" min={0} max={60} value={mergeGap}
                  onChange={(e) => setMergeGap(Number(e.target.value) || 5)} />
              </div>
              <div className="field">
                <label className="field-label">Min duration (s)</label>
                <input type="number" min={0} max={60} value={minDuration}
                  onChange={(e) => setMinDuration(Number(e.target.value) || 2)} />
              </div>
            </div>

            {detectedWindows.length > 0 ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Start (s)</th>
                      <th>End (s)</th>
                      <th>Duration (s)</th>
                      <th>Peak power (kW)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detectedWindows.map((w, i) => (
                      <tr key={i} onClick={() => setSelectedWindowIdx(i === selectedWindowIdx ? null : i)}
                        style={{ cursor: "pointer", background: selectedWindowIdx === i ? "var(--panel-2)" : undefined }}>
                        <td>
                          <span className={`pill ${w.kind === "Regeneration window" ? "pill-cyan" : "pill-lime"}`}>{w.kind}</span>
                        </td>
                        <td className="mono">{fmt(w.startTime_s, 1)}</td>
                        <td className="mono">{fmt(w.endTime_s, 1)}</td>
                        <td className="mono">{fmt(w.duration_s, 1)}</td>
                        <td className="mono">{fmt(Math.abs(w.peakPower_kW), 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="callout">No event windows found with current thresholds.</div>
            )}
          </>
        ) : (
          <div className="callout">
            {cap.unavailableReasons.canDetectEventWindows ?? "batteryPower_W column required."}
          </div>
        )}
      </div>
    </div>
  );
}

