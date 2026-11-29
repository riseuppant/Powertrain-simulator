"use client";

import type { RunData } from "@/lib/types";
import type { RunMetrics } from "@/lib/metrics";
import { fmt } from "@/lib/metrics";
import { TelemetryChart } from "@/components/TelemetryChart";

interface Props {
  run: RunData;
  metrics: RunMetrics | null;
}

export function OverviewScreen({ run, metrics }: Props) {
  const rows = run.series;
  const meta = run.meta;
  const cap = run.capabilities;
  const integrity = run.integrity;

  const ledger = run.ledger;
  const maxLedgerVal = Math.max(0.01, ...ledger.map((q) => Math.abs(Number(q.energy_kWh) || 0)));

  return (
    <div className="stack stack-20">
      {/* ── Run header ───────────────────────────────────────── */}
      <div className="row-between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="stack stack-4">
          <div className="row" style={{ gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>
              {run.name}
            </h2>
            <span className="pill">{meta.cycleLabel ?? "cycle unknown"}</span>
            <span className="pill">Schema v{run.schemaVersion}</span>
            {meta.dataSource && <span className="pill">{meta.dataSource}</span>}
          </div>
          <span className="text-muted" style={{ fontSize: 12 }}>
            {meta.dt_s ? `${meta.dt_s} s timestep` : ""}
            {integrity.rowCount ? ` · ${integrity.rowCount} samples` : ""}
          </span>
        </div>
        {meta.socClipped && (
          <div className="callout callout-amber" style={{ fontSize: 12, padding: "7px 12px" }}>
            ⚠ SOC clipping detected - model reached 0 % or 100 % boundary during this run.
          </div>
        )}
      </div>

      {/* ── Metric strip ─────────────────────────────────────── */}
      {metrics && (
        <div className="metric-strip" role="region" aria-label="Trip summary">
          <div className="metric-cell featured">
            <div className="metric-label">Net battery energy</div>
            <div className="metric-value lime">{fmt(metrics.netEnergy_kWh, 2)} <small>kWh</small></div>
            <div className="metric-note">
              Peak discharge {fmt(metrics.peakDischarge_kW, 1)} kW · regen {fmt(metrics.peakRegen_kW, 1)} kW
            </div>
          </div>

          <div className="metric-cell">
            <div className="metric-label">Trip distance</div>
            <div className="metric-value">{cap.canComputeDistance ? `${fmt(metrics.distance_km, 2)}` : "--"} <small>km</small></div>
            <div className="metric-note">
              {cap.canComputeDistance ? `${fmt(metrics.duration_s, 0)} s simulated` : "Requires vehicleSpeed_kmh"}
            </div>
          </div>

          <div className="metric-cell">
            <div className="metric-label">Specific consumption</div>
            <div className="metric-value">{metrics.whPerKm !== null ? fmt(metrics.whPerKm, 1) : "--"} <small>Wh/km</small></div>
            <div className="metric-note">
              {metrics.kWhPer100km !== null ? `${fmt(metrics.kWhPer100km, 2)} kWh/100 km` : "Speed unavailable"}
            </div>
          </div>

          <div className="metric-cell">
            <div className="metric-label">Arrival SOC</div>
            <div className="metric-value cyan">{metrics.arrivalSOC_pct !== null ? fmt(metrics.arrivalSOC_pct, 1) : "--"} <small>%</small></div>
            <div className="metric-note">
              {metrics.initialSOC_pct !== null ? `From ${fmt(metrics.initialSOC_pct, 0)}%` : "SOC absent"}
              {metrics.maxMotorRpm !== null ? ` · ${fmt(metrics.maxMotorRpm, 0)} rpm max` : ""}
            </div>
          </div>
        </div>
      )}

      {/* ── Secondary metrics row ────────────────────────────── */}
      {metrics && (
        <div className="grid-4">
          <div className="panel" style={{ padding: "12px 14px" }}>
            <div className="metric-label">Extrapolated range</div>
            <div className="metric-value" style={{ fontSize: 20 }}>
              {metrics.extrapolatedRange_km !== null ? fmt(metrics.extrapolatedRange_km, 1) : "--"} <small>km</small>
            </div>
            <div className="metric-note">Estimate - this cycle, assumed capacity. Not a guarantee.</div>
          </div>

          {cap.canShowMotorEnvelope && (
            <div className="panel" style={{ padding: "12px 14px" }}>
              <div className="metric-label">Peak motor torque</div>
              <div className="metric-value" style={{ fontSize: 20 }}>
                {fmt(metrics.maxMotorTorque_Nm, 0)} <small>Nm</small>
              </div>
            </div>
          )}

          {cap.canShowBrakeSplit && metrics.regenBrakingShare_pct !== null && (
            <div className="panel" style={{ padding: "12px 14px" }}>
              <div className="metric-label">Regen braking share</div>
              <div className="metric-value cyan" style={{ fontSize: 20 }}>
                {fmt(metrics.regenBrakingShare_pct, 1)} <small>%</small>
              </div>
              <div className="metric-note">of total wheel-braking energy</div>
            </div>
          )}

          {metrics.highDemandSamples > 0 && (
            <div className="panel" style={{ padding: "12px 14px" }}>
              <div className="metric-label">High-demand samples</div>
              <div className="metric-value amber" style={{ fontSize: 20 }}>{metrics.highDemandSamples}</div>
              <div className="metric-note">Battery ≥ 15 kW discharge - stress indicator only</div>
            </div>
          )}
        </div>
      )}

      {/* ── Charts ───────────────────────────────────────────── */}
      <div className="grid-2">
        {/* Drive cycle tracking */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-title">Drive-cycle tracking</p>
              <p className="panel-sub">
                {cap.canComputeTrackingError
                  ? `Simulated (solid, lime) vs target (dashed) · RMSE ${fmt(metrics?.trackingRmse_kmh, 2)} km/h`
                  : "Simulated vehicle speed"}
              </p>
            </div>
            <span className="pill">km/h</span>
          </div>
          <TelemetryChart
            rows={rows}
            primaryKey="vehicleSpeed_kmh"
            primaryLabel="Vehicle speed"
            unit="km/h"
            accentColor="var(--lime)"
            secondaryKey={cap.canComputeTrackingError ? "targetSpeed_kmh" : undefined}
            secondaryLabel={cap.canComputeTrackingError ? "Target" : undefined}
            decimals={1}
          />
        </div>

        {/* Battery power + SOC */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-title">Battery power</p>
              <p className="panel-sub">Discharge above zero (lime), regeneration below (cyan)</p>
            </div>
            <span className="pill">kW</span>
          </div>
          <TelemetryChart
            rows={rows}
            primaryKey="batteryPower_W"
            primaryLabel="Battery power"
            unit="kW"
            accentColor="var(--lime)"
            scale={0.001}
            decimals={2}
          />
          {cap.canShowSOC && (
            <div style={{ marginTop: 12 }}>
              <div className="panel-sub" style={{ marginBottom: 6 }}>State of charge</div>
              <TelemetryChart
                rows={rows}
                primaryKey="SOC_fraction"
                primaryLabel="SOC"
                unit="%"
                accentColor="var(--cyan)"
                scale={100}
                decimals={1}
                height={120}
              />
            </div>
          )}
        </div>
      </div>

      {/* ── Energy ledger ────────────────────────────────────── */}
      {ledger.length > 0 && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-title">Energy attribution ledger</p>
              <p className="panel-sub">
                Gross component integrals - these are individual modeled contributions and do <strong>not</strong> sum to net battery energy.
              </p>
            </div>
            <span className="pill">{ledger.length} entries</span>
          </div>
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
        </div>
      )}

      {/* ── Integrity notes ──────────────────────────────────── */}
      {integrity.warnings.length > 0 && (
        <div className="callout callout-amber" style={{ fontSize: 12 }}>
          <strong>Data notes ({integrity.warnings.length}):</strong>
          <ul style={{ margin: "6px 0 0 16px", padding: 0 }}>
            {integrity.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

