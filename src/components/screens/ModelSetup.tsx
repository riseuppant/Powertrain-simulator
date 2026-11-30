"use client";

import { useMemo, useState } from "react";
import type { RunData } from "@/lib/types";
import { MATLAB_PARAMETERS, validateParameters, exportMatlabScript, getInitialParamState, extractParamsFromRun } from "@/lib/parameters";
import type { ParameterValue, SourceTag } from "@/lib/types";
import { useStore } from "@/lib/store";

const SOURCE_TAG_LABELS: Record<SourceTag, string> = {
  "paper-derived": "Paper-derived",
  "user-provided": "User-provided",
  "assumed": "Assumed",
  "inferred": "Inferred",
  "standard": "Standard",
};

export function ModelSetup({ run }: { run: RunData }) {
  const addScenario = useStore((s) => s.addScenario);

  const [initialParams] = useState(() => extractParamsFromRun(run) ?? getInitialParamState());
  const [params, setParams] = useState<Record<string, ParameterValue>>(initialParams.values);
  const [sources, setSources] = useState<Record<string, SourceTag>>(initialParams.sources);
  const [scenarioName, setScenarioName] = useState("My scenario");
  const [exported, setExported] = useState(false);

  const errors = useMemo(() => validateParameters(params), [params]);
  const hasRequiredNaN = MATLAB_PARAMETERS.some((p) => !p.optionalInEvRun && (params[p.key] === null || params[p.key] === undefined));
  const canExport = Object.keys(errors).length === 0 && !hasRequiredNaN;

  function setValue(key: string, raw: string) {
    const num = parseFloat(raw);
    setParams((prev) => ({ ...prev, [key]: Number.isFinite(num) ? num : null }));
  }

  function resetToRun() {
    const initial = extractParamsFromRun(run) ?? getInitialParamState();
    setParams(initial.values);
    setSources(initial.sources);
  }

  function saveScenario() {
    addScenario({
      id: Math.random().toString(36).slice(2),
      name: scenarioName,
      note: "",
      createdAt: new Date().toISOString(),
      values: { ...params },
      sources: { ...sources },
    });
  }

  function handleExport() {
    const script = exportMatlabScript(params, sources);
    const blob = new Blob([script], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ev_parameters_config.m";
    a.click();
    URL.revokeObjectURL(a.href);
    setExported(true);
  }

  const categories = [...new Set(MATLAB_PARAMETERS.map((p) => p.category))];

  return (
    <div className="stack stack-20">
      <div>
        <h2 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}>Model Setup & Trust</h2>
        <p className="text-muted" style={{ fontSize: 13, margin: 0 }}>
          Edit MATLAB-supported P.* parameters. Parameter changes configure a future MATLAB run - the browser cannot recalculate simulation results.
        </p>
      </div>

      {/* Prominent MATLAB notice */}
      <div className="notice-banner">
        <span aria-hidden="true">⚠</span>
        <span>
          Parameter changes here configure a future MATLAB run. <strong>They do not recalculate results in the browser.</strong>{" "}
          Export the parameter file and run <code>ev_powertrain_simulation(P)</code> in MATLAB to generate new simulation output.
        </span>
      </div>

      {/* ── Parameter editor ─────────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <p className="panel-title">MATLAB parameter editor</p>
          <div className="row" style={{ gap: 8 }}>
            <label className="sr-only" htmlFor="scenario-name">Scenario name</label>
            <input
              id="scenario-name"
              className="field input"
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              aria-label="Scenario name"
              style={{ width: 150 }}
            />
            <button className="btn" onClick={resetToRun}>Reset to loaded run</button>
            <button
              className="btn"
              onClick={saveScenario}
              title="Save current parameter values as a named scenario"
            >
              Save as scenario
            </button>
            <button
              className={`btn${canExport ? " btn-primary" : ""}`}
              onClick={handleExport}
              disabled={!canExport}
              title={canExport ? "Export MATLAB parameter file" : "Fill all required parameters first"}
            >
              {exported ? "Exported ✓" : "Export .m file"}
            </button>
          </div>
        </div>

        {!canExport && (
          <div className="callout callout-red" style={{ marginBottom: 16, fontSize: 12 }}>
            {hasRequiredNaN
              ? "Some parameters show Required input - fill all required values before exporting."
              : `${Object.keys(errors).length} validation error(s) - fix before exporting.`}
          </div>
        )}

        {categories.map((cat) => {
          const catParams = MATLAB_PARAMETERS.filter((p) => p.category === cat);
          return (
            <div key={cat} className="param-group">
              <div className="param-group-title">{cat}</div>
              {catParams.map((spec) => {
                const val = params[spec.key];
                const isNaN_ = val === null || val === undefined;
                const err = errors[spec.key];
                const src = sources[spec.key] ?? spec.defaultSource;

                return (
                  <div key={spec.key} className="param-row">
                    {/* Name + unit */}
                    <div>
                      <div className="param-name">{spec.label}</div>
                      <div className="param-unit">{spec.unit}</div>
                      {spec.rangeLabel && <div className="param-unit">Range: {spec.rangeLabel}</div>}
                    </div>

                    {/* Value input */}
                    <div>
                      {isNaN_ ? (
                        <div className="required-badge">{spec.optionalInEvRun ? "Optional input" : "Required input"}</div>
                      ) : (
                        <input
                          type="number"
                          className={`field input${err ? " error" : ""}`}
                          style={{ width: "100%", background: "var(--panel-2)", color: "var(--ink)", border: `1px solid ${err ? "var(--red)" : "var(--border-hi)"}`, borderRadius: "var(--r-sm)", padding: "6px 8px", fontFamily: "var(--font-mono)", fontSize: 13 }}
                          value={val as number}
                          onChange={(e) => setValue(spec.key, e.target.value)}
                          aria-label={spec.label}
                        />
                      )}
                      {err && <div className="field-error">{err}</div>}
                      {spec.requiresNewMatlabRun && (
                        <div className="param-matrun">Requires new MATLAB run</div>
                      )}
                    </div>

                    {/* Source tag */}
                    <div>
                      <select
                        value={src}
                        onChange={(e) => setSources((prev) => ({ ...prev, [spec.key]: e.target.value as SourceTag }))}
                        style={{ background: "var(--panel-2)", color: "var(--ink)", border: "1px solid var(--border)", borderRadius: "var(--r-sm)", padding: "5px 8px", fontSize: 11, width: "100%" }}
                        aria-label={`Source for ${spec.label}`}
                      >
                        {(["paper-derived", "user-provided", "assumed", "inferred", "standard"] as SourceTag[]).map((t) => (
                          <option key={t} value={t}>{SOURCE_TAG_LABELS[t]}</option>
                        ))}
                      </select>
                      <div style={{ marginTop: 4 }}>
                        <span className={`source-tag source-${src.split("-")[0]}`}>{SOURCE_TAG_LABELS[src]}</span>
                      </div>
                    </div>

                    {/* Description */}
                    <div className="param-desc">{spec.description}</div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* ── Capability matrix ────────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <p className="panel-title">Model capability matrix</p>
          <p className="panel-sub">Which features are enabled and why others are disabled for this run</p>
        </div>
        <div className="cap-grid">
          {Object.entries(run.capabilities)
            .filter(([k]) => k.startsWith("can"))
            .map(([k, v]) => {
              const enabled = Boolean(v);
              const reason = run.capabilities.unavailableReasons[k];
              return (
                <div key={k} className={`cap-row`}>
                  <span className="cap-icon" aria-hidden="true">{enabled ? "✓" : "✗"}</span>
                  <div>
                    <div className="cap-label" style={{ color: enabled ? "var(--ink)" : "var(--muted)" }}>
                      {k.replace(/^can/, "").replace(/([A-Z])/g, " $1").trim()}
                    </div>
                    {!enabled && reason && <div className="cap-why">{reason}</div>}
                  </div>
                  <span style={{ marginLeft: "auto", fontSize: 11, color: enabled ? "var(--lime)" : "var(--muted)" }}>
                    {enabled ? "enabled" : "disabled"}
                  </span>
                </div>
              );
            })}
        </div>
        <div className="callout callout-violet" style={{ marginTop: 16, fontSize: 12 }}>
          <strong>Lateral model:</strong> {run.capabilities.lateralDynamicsMode}. With curvature in the cycle and the optional geometry/tire parameters, MATLAB estimates yaw rate, lateral acceleration, axle forces, and tire-slip power. This is a quasi-steady estimate, not a full validated handling model.
        </div>
        <div className="callout" style={{ marginTop: 10, fontSize: 12 }}>
          <strong>Battery current:</strong> <code>batteryCurrent_A</code> is not exported by <code>ev_powertrain_simulation.m</code>.
          Battery stress current view is unavailable for all runs.
        </div>
      </div>

      {/* ── Data integrity report ────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <p className="panel-title">Data integrity report</p>
          <span className={`pill ${run.integrity.valid ? "pill-lime" : "pill-amber"}`}>
            {run.integrity.valid ? "Valid" : "Issues found"}
          </span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Check</th><th>Result</th></tr></thead>
            <tbody>
              {[
                ["Schema version", `v${run.integrity.schemaVersion}`],
                ["Row count", String(run.integrity.rowCount)],
                ["Monotonic time", run.integrity.monotonicTime ? "✓" : "✗ Non-monotonic timestamps"],
                ["Non-negative time", run.integrity.nonNegativeTime ? "✓" : "✗ Negative timestamps"],
                ["Target speed", run.integrity.hasTargetSpeed ? "✓ Present" : "- Absent"],
                ["Vehicle speed", run.integrity.hasVehicleSpeed ? "✓ Present" : "- Absent"],
                ["SOC", run.integrity.hasSOC ? "✓ Present" : "- Absent"],
                ["Motor signals", run.integrity.hasMotorSignals ? "✓ Present" : "- Absent (schema v1)"],
                ["Motor efficiency", run.integrity.hasMotorEfficiency ? "✓ Present" : "- Absent"],
                ["Road-load forces", run.integrity.hasForces ? "✓ Present" : "- Absent"],
                ["Brake split (v2)", run.integrity.hasV2BrakeSplit ? "✓ Present" : "- Absent"],
                ["Battery current", run.integrity.hasBatteryCurrent ? "✓ Present" : "- Not exported by ev_powertrain_simulation.m"],
                ["Auxiliary power", run.integrity.hasAuxPower ? "✓ Present" : "- Absent"],
                ["Curvature lateral model", run.integrity.hasLateralModel ? "✓ Estimated outputs present" : "- No curvature model outputs"],
                ["External lateral-loss input", run.integrity.hasLateralLossInput ? "✓ Present" : "- Absent"],
              ].map(([label, result]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td className="mono" style={{
                    color: String(result).startsWith("✗") ? "var(--red)"
                      : String(result).startsWith("✓") ? "var(--lime)"
                        : "var(--muted)"
                  }}>{result}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {run.integrity.warnings.length > 0 && (
          <div className="callout callout-amber" style={{ marginTop: 10, fontSize: 12 }}>
            <strong>Warnings:</strong>
            <ul style={{ margin: "6px 0 0 16px", padding: 0 }}>
              {run.integrity.warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          </div>
        )}
      </div>

      {/* ── Run metadata ─────────────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <p className="panel-title">Run metadata (EV_run_meta.json)</p>
        </div>
        {Object.keys(run.meta).length > 0 ? (
          <pre className="json-box">{JSON.stringify(run.meta, null, 2)}</pre>
        ) : (
          <div className="callout">No metadata loaded for this run. Upload <code>EV_run_meta.json</code>.</div>
        )}
      </div>

      {/* ── Model limitations audit ──────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <p className="panel-title">Model limitations audit</p>
          <p className="panel-sub">Model scope and interpretation notes</p>
        </div>
        <div className="stack stack-8">
          {[
            { label: "Battery current", detail: "batteryCurrent_A is not exported - battery stress current unavailable." },
            { label: "Lateral model", detail: run.integrity.hasLateralModel ? "Curvature-based quasi-steady bicycle estimates are present. Tire-slip loss depends on supplied parameters and is not validated as a full handling model." : "Curvature-based lateral estimates require a curvature_1pm cycle column and justified axle geometry and tire cornering stiffness. An external loss input alone is not a lateral-dynamics calculation." },
            { label: "Motor efficiency map", detail: "Available only when a 3-column CSV is uploaded and motorEfficiency column is present in time series." },
            { label: "Thermal modeling", detail: "Battery and motor thermal limits are not modeled by ev_powertrain_simulation.m." },
            { label: "Road grade profile", detail: "Grade is taken from the drive-cycle input; the model does not compute terrain elevation." },
          ].map(({ label, detail }) => (
            <div key={label} className="callout callout-amber" style={{ fontSize: 12 }}>
              <strong>{label}:</strong> {detail}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}


