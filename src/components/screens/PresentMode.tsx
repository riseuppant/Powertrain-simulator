"use client";

import { useState, useEffect } from "react";
import type { RunData } from "@/lib/types";
import type { RunMetrics } from "@/lib/metrics";
import { fmt } from "@/lib/metrics";

const SLIDES = [
  "Project question",
  "Model architecture",
  "Run & assumptions",
  "Energy autopsy",
] as const;

interface Props {
  run: RunData;
  metrics: RunMetrics | null;
  onClose: () => void;
}

export function PresentMode({ run, metrics, onClose }: Props) {
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    if (typeof document !== "undefined" && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => undefined);
    }
    return () => {
      if (typeof document !== "undefined" && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight" || e.key === "ArrowDown") setSlide((s) => Math.min(SLIDES.length - 1, s + 1));
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") setSlide((s) => Math.max(0, s - 1));
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ledger = run.ledger;
  const cap = run.capabilities;
  const isSynthetic = run.isSynthetic;

  return (
    <div className="present-overlay" role="dialog" aria-label="Presentation mode" aria-modal="true">
      {/* ── Nav bar ──────────────────────────────────────────── */}
      <div className="present-nav">
        <div className="row" style={{ gap: 12 }}>
          <button className="btn btn-ghost" onClick={onClose} aria-label="Exit presentation">
            ✕ Exit
          </button>
          <div className="slide-indicators" role="tablist" aria-label="Slides">
            {SLIDES.map((s, i) => (
              <button
                key={s}
                className={`slide-dot${i === slide ? " active" : ""}`}
                onClick={() => setSlide(i)}
                role="tab"
                aria-selected={i === slide}
                aria-label={s}
                title={s}
              />
            ))}
          </div>
          <span className="text-muted" style={{ fontSize: 12 }}>
            {slide + 1} / {SLIDES.length} - {SLIDES[slide]}
          </span>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => setSlide((s) => Math.max(0, s - 1))} disabled={slide === 0}>← Prev</button>
          <button className="btn btn-primary" onClick={() => setSlide((s) => Math.min(SLIDES.length - 1, s + 1))} disabled={slide === SLIDES.length - 1}>Next →</button>
        </div>
      </div>

      {/* ── Slide content ────────────────────────────────────── */}
      <div className="slide-content" style={{ position: "relative" }}>
        {isSynthetic && (
          <div
            className="synthetic-watermark"
            aria-label="Synthetic demo data"
            style={{ position: "fixed", bottom: 24, right: 32 }}
          >
            ⚠ Synthetic demo data
          </div>
        )}

        {/* Slide 0: Project question */}
        {slide === 0 && (
          <div>
            <div className="slide-eyebrow">Slide 1 of {SLIDES.length}</div>
            <h1 className="slide-title">What can the MATLAB model tell us?</h1>
            <div className="slide-body">
              <p>
                This tool explores outputs from a physics-based forward EV simulation model (<code>ev_powertrain_simulation.m</code>).
                The simulation predicts how a modeled vehicle would use battery energy when following a specified drive cycle.
              </p>
              <p style={{ marginTop: 16 }}>Key questions this analysis answers:</p>
              <ul style={{ margin: "10px 0 0 20px", lineHeight: 2 }}>
                <li>Where did the modeled battery energy go?</li>
                <li>Which moments had the highest modeled demand or regeneration?</li>
                <li>How do uploaded runs compare under the same mission criteria?</li>
                <li>Which assumptions or missing inputs limit interpretation?</li>
              </ul>
              <div style={{ marginTop: 24, padding: "14px 18px", border: "1px solid var(--border)", borderRadius: "var(--r-md)", background: "var(--panel)" }}>
                <strong style={{ color: "var(--amber)" }}>All outputs are simulation estimates - not measurements from a real vehicle.</strong>
              </div>
            </div>
          </div>
        )}

        {/* Slide 1: Model architecture */}
        {slide === 1 && (
          <div>
            <div className="slide-eyebrow">Slide 2 of {SLIDES.length}</div>
            <h1 className="slide-title">Model architecture</h1>
            <div className="slide-body">
              <p>
                <code>ev_powertrain_simulation.m</code> implements a forward longitudinal vehicle dynamics model. Given a drive cycle (target speed profile) and vehicle parameters, it simulates:
              </p>
              <ol style={{ margin: "14px 0 0 20px", lineHeight: 2.2 }}>
                <li>Speed tracking via PID controller</li>
                <li>Road-load forces (rolling resistance, aerodynamic drag, grade force)</li>
                <li>Motor torque and speed (with optional efficiency map)</li>
                <li>Battery power draw (traction + auxiliary + external input + estimated tire-slip loss when curvature data is supplied)</li>
                <li>SOC evolution from initial condition</li>
                <li>Regenerative braking (force-share parameter, power cap, min-speed gate)</li>
              </ol>

              <div style={{ marginTop: 24 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
                  {["Battery", "→", "Inverter/Motor", "→", "Final drive", "→", "Wheels", "→", "Road"].map((s, i) => (
                    <span key={i} style={{ color: s === "→" ? "var(--muted)" : "var(--lime)", fontWeight: s === "→" ? 400 : 600 }}>{s}</span>
                  ))}
                </div>
                <div style={{ marginTop: 10, fontSize: 12, color: "var(--muted)" }}>
                  During braking: Wheels → Regen path (cyan) + Friction brakes (amber)
                </div>
              </div>

              <div className="callout callout-violet" style={{ marginTop: 20, fontSize: 12 }}>
                <strong>Scope:</strong> optional curvature inputs enable quasi-steady lateral-force and tire-slip-loss estimates. Full steering/yaw handling dynamics, thermal effects, and battery aging are outside the model.
              </div>
            </div>
          </div>
        )}

        {/* Slide 2: Run & assumptions */}
        {slide === 2 && (
          <div>
            <div className="slide-eyebrow">Slide 3 of {SLIDES.length}</div>
            <h1 className="slide-title">{run.name}</h1>
            <div className="slide-body">
              <div className="grid-2" style={{ gap: 12, marginBottom: 20 }}>
                {[
                  ["Cycle", run.meta.cycleLabel ?? "Unknown"],
                  ["Schema", `v${run.schemaVersion}`],
                  ["Samples", String(run.integrity.rowCount)],
                  ["Data source", run.meta.dataSource ?? "-"],
                  ["Net battery energy", metrics ? `${fmt(metrics.netEnergy_kWh, 2)} kWh` : "-"],
                  ["Specific consumption", metrics?.kWhPer100km !== null ? `${fmt(metrics?.kWhPer100km, 2)} kWh/100 km` : "-"],
                  ["Arrival SOC", metrics?.arrivalSOC_pct !== null ? `${fmt(metrics?.arrivalSOC_pct, 1)} %` : "-"],
                  ["Extrapolated range", metrics?.extrapolatedRange_km !== null ? `${fmt(metrics?.extrapolatedRange_km, 1)} km (estimate)` : "-"],
                ].map(([label, val]) => (
                  <div key={label} style={{ padding: "10px 14px", background: "var(--panel)", border: "1px solid var(--border)", borderRadius: "var(--r-sm)" }}>
                    <div style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase" }}>{label}</div>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: 16, fontWeight: 600, color: "var(--ink)", marginTop: 4 }}>{val}</div>
                  </div>
                ))}
              </div>
              {run.integrity.warnings.length > 0 && (
                <div className="callout callout-amber" style={{ fontSize: 12 }}>
                  <strong>Data notes:</strong> {run.integrity.warnings.join(" · ")}
                </div>
              )}
              {run.note && (
                <div className="callout" style={{ fontSize: 13, marginTop: 10 }}>
                  Note: {run.note}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Slide 3: Energy autopsy */}
        {slide === 3 && (
          <div>
            <div className="slide-eyebrow">Slide 4 of {SLIDES.length}</div>
            <h1 className="slide-title">Energy autopsy</h1>
            <div className="slide-body">
              {ledger.length > 0 ? (
                <>
                  <p style={{ marginBottom: 16 }}>
                    Gross modeled contributions by sub-model - these do <strong>not</strong> sum to net battery energy.
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {ledger.map((item, i) => {
                      const val = Number(item.energy_kWh) || 0;
                      const max = Math.max(0.01, ...ledger.map((q) => Math.abs(Number(q.energy_kWh) || 0)));
                      const pct = Math.max(2, Math.min(100, (Math.abs(val) / max) * 100));
                      const isRegen = String(item.category).toLowerCase().includes("regen");
                      const color = isRegen ? "var(--cyan)" : "var(--lime)";
                      return (
                        <div key={i} style={{ display: "grid", gridTemplateColumns: "200px 1fr 100px", gap: 12, alignItems: "center", fontSize: 14 }}>
                          <span style={{ color: "var(--ink-2)" }}>{item.category}</span>
                          <div style={{ height: 8, background: "var(--panel-3)", borderRadius: 999, overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 999 }} />
                          </div>
                          <span style={{ fontFamily: "var(--font-mono)", color: "var(--muted)", textAlign: "right" }}>
                            {fmt(val, 3)} kWh
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="callout">Upload EV_energy_ledger.csv to show energy attribution here.</div>
              )}

              {cap.canShowBrakeSplit && metrics?.regenBrakingShare_pct !== null && (
                <div style={{ marginTop: 24, padding: "14px 18px", border: "1px solid var(--border)", borderRadius: "var(--r-md)", background: "var(--panel)" }}>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>Regenerative braking share</div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 32, fontWeight: 700, color: "var(--cyan)" }}>
                    {fmt(metrics?.regenBrakingShare_pct, 1)} <span style={{ fontSize: 16, fontWeight: 400 }}>%</span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>of total wheel-braking energy</div>
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}


