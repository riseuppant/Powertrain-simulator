"use client";

import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { makeDemo } from "@/lib/demo";
import { computeRunMetrics } from "@/lib/metrics";
import { RunLoader } from "@/components/RunLoader";
import { OverviewScreen } from "@/components/screens/OverviewScreen";
import { EnergyAutopsy } from "@/components/screens/EnergyAutopsy";
import { CompareMission } from "@/components/screens/CompareMission";
import { ModelSetup } from "@/components/screens/ModelSetup";

type Tab = "Overview" | "Energy Autopsy" | "Compare & Mission" | "Model Setup" | "Project Methodology";
const TABS: Tab[] = ["Overview", "Energy Autopsy", "Compare & Mission", "Model Setup", "Project Methodology"];

export default function Dashboard() {
  const runs = useStore((s) => s.runs);
  const selectedId = useStore((s) => s.selectedRunId);
  const theme = useStore((s) => s.theme);
  const upsertRun = useStore((s) => s.upsertRun);
  const selectRun = useStore((s) => s.selectRun);
  const setTheme = useStore((s) => s.setTheme);
  const clear = useStore((s) => s.clear);

  const [tab, setTab] = useState<Tab>("Overview");
  const [loaderOpen, setLoaderOpen] = useState(false);
  const [walkthroughStep, setWalkthroughStep] = useState<number | null>(null);

  useEffect(() => {
    if (window.localStorage.getItem("ev-autopsy-walkthrough-v1") !== "done") {
      const frame = window.requestAnimationFrame(() => setWalkthroughStep(0));
      return () => window.cancelAnimationFrame(frame);
    }
  }, []);

  function finishWalkthrough() {
    window.localStorage.setItem("ev-autopsy-walkthrough-v1", "done");
    setWalkthroughStep(null);
  }

  const run = useMemo(() => runs.find((r) => r.id === selectedId) ?? runs[0], [runs, selectedId]);
  const metrics = useMemo(() => computeRunMetrics(run), [run]);

  // Apply theme to <html>
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("light", theme === "light");
  }

  function loadDemo() {
    clear();
    const demo = makeDemo();
    upsertRun(demo);
    selectRun(demo.id);
  }

  return (
    <div className="app-root">
      {/* ── TOP BAR ─────────────────────────────────────────── */}
      <header className="topbar" role="banner">
        <div className="topbar-brand">
          <span className="brand-name">EV Powertrain</span>
        </div>

        {/* Primary nav */}
        <nav className="nav-tabs" aria-label="Primary sections">
          {TABS.map((t) => (
            <button
              key={t}
              className={`nav-tab${t === tab ? " active" : ""}`}
              onClick={() => setTab(t)}
              aria-current={t === tab ? "page" : undefined}
            >
              {({ "Energy Autopsy": "Energy analysis", "Compare & Mission": "Compare runs", "Model Setup": "Parameters" } as Partial<Record<Tab, string>>)[t] ?? t}
            </button>
          ))}
        </nav>

        {/* Right actions */}
        <div className="topbar-right">
          <button className="btn btn-ghost" onClick={() => setWalkthroughStep(0)} aria-label="Open user guide">Help</button>
          {run && (
            <div className="run-pill">
              <span
                style={{ maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              >
                {run.name}
              </span>
              {runs.length > 1 && (
                <select
                  aria-label="Select active run"
                  value={run.id}
                  onChange={(e) => selectRun(e.target.value)}
                  style={{
                    background: "transparent",
                    border: 0,
                    color: "var(--muted)",
                    fontSize: "11px",
                    cursor: "pointer",
                    marginLeft: 4,
                  }}
                >
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <button
            className="btn"
            onClick={() => setLoaderOpen(true)}
            aria-label="Upload simulation files"
          >
            Upload files
          </button>

          {!run ? (
            <button className="btn btn-primary" onClick={loadDemo}>
              Load demo
            </button>
          ) : (
            <>
              {!run.isSynthetic && (
                <button className="btn btn-ghost" onClick={loadDemo}>
                  Demo
                </button>
              )}
              <button
                className="btn btn-ghost"
                onClick={() => { clear(); }}
              >
                Clear
              </button>
            </>
          )}

          <button
            className="btn btn-ghost btn-icon"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? (
              <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
              </svg>
            ) : (
              <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.9 13A8.5 8.5 0 0 1 11 3.1 8.5 8.5 0 1 0 20.9 13Z" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* ── MAIN CONTENT ─────────────────────────────────────── */}
      <main className="screen" aria-label={`${tab} section`}>
        {!run && tab !== "Compare & Mission" && tab !== "Project Methodology" && (
          <section className="panel" style={{ marginBottom: 18 }} aria-label="No simulation loaded">
            <div className="panel-header">
              <div>
                <p className="panel-title">Start with a simulation run</p>
                <p className="panel-sub">This section will populate after you load sample data or upload MATLAB results.</p>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-primary" onClick={loadDemo}>Load sample run</button>
                <button className="btn" onClick={() => setLoaderOpen(true)}>Upload MATLAB files</button>
              </div>
            </div>
          </section>
        )}
        {run?.isSynthetic && (
          <div
            className="callout callout-amber"
            style={{ marginBottom: 16, fontSize: 12 }}
          >
            <strong>Synthetic demo data</strong> - all values are illustrative. Upload real MATLAB output
            files for actual analysis.
          </div>
        )}

        {tab === "Overview" && run && (
          <OverviewScreen run={run} metrics={metrics} />
        )}
        {tab === "Energy Autopsy" && run && (
          <EnergyAutopsy run={run} />
        )}
        {tab === "Compare & Mission" && (
          <CompareMission />
        )}
        {tab === "Model Setup" && run && (
          <ModelSetup run={run} />
        )}
        {tab === "Project Methodology" && (
          <div className="stack stack-20">
            <header>
              <p className="hero-eyebrow">PROJECT METHOD</p>
              <h1 className="hero-title" style={{ fontSize: 30 }}>From drive cycle to energy insight</h1>
              <p className="hero-sub">A longitudinal simulation workflow implemented in MATLAB, with the website used to inspect and compare exported results.</p>
            </header>
            <div className="grid-3">
              {[
                ["01", "Define the cycle", "Provide time and target-speed samples, plus road grade when available."],
                ["02", "Calculate vehicle demand", "Estimate acceleration and longitudinal road loads: rolling resistance, aerodynamic drag, and grade."],
                ["03", "Apply powertrain limits", "Convert wheel demand through the drivetrain and apply the configured motor and braking limits."],
                ["04", "Estimate battery response", "Calculate battery power and integrate energy use and state of charge over time."],
                ["05", "Inspect the run", "Review speed tracking, power, energy terms, regenerative braking, and data availability."],
                ["06", "Compare runs", "Compare uploaded runs and interpret differences alongside their cycles and parameter assumptions."],
              ].map(([n, title, detail]) => (
                <article className="panel" key={n}>
                  <span className="pill">Step {n}</span>
                  <h2 className="panel-title" style={{ marginTop: 12 }}>{title}</h2>
                  <p className="panel-sub">{detail}</p>
                </article>
              ))}
            </div>
            <section className="panel">
              <p className="panel-title">Calculation chain</p>
              <p className="mono" style={{ fontSize: 14, lineHeight: 1.9, overflowWrap: "anywhere" }}>Driving-cycle speed → acceleration and road loads → wheel power → motor/drivetrain conversion → battery power → energy and SOC</p>
              <p className="panel-sub">Outputs are simulation estimates. The website visualizes MATLAB exports; it does not recalculate the powertrain physics.</p>
            </section>
          </div>
        )}
      </main>

      {/* ── UPLOAD LOADER DRAWER ────────────────────────────── */}
      {loaderOpen && (
        <RunLoader onClose={() => setLoaderOpen(false)} />
      )}

      {walkthroughStep !== null && (
        <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.68)", display: "grid", placeItems: "center", padding: 20 }}>
          <section role="dialog" aria-modal="true" aria-labelledby="walkthrough-title" className="panel" style={{ width: "min(100%, 520px)", boxShadow: "0 24px 80px rgba(0,0,0,.4)" }}>
            <div className="panel-header">
              <div><p className="panel-sub">FIRST VISIT · {walkthroughStep + 1} OF 3</p><h2 id="walkthrough-title" className="panel-title">{["Welcome to EV Energy Autopsy", "Load a run to explore", "Move through the analysis"][walkthroughStep]}</h2></div>
              <button className="btn btn-ghost" onClick={finishWalkthrough}>Skip</button>
            </div>
            <p className="text-muted">{[
              "Inspect MATLAB EV powertrain simulation outputs. Results are model estimates, not measured vehicle data.",
              "Upload MATLAB CSV and metadata files, or load the clearly marked sample run. Navigation works before data is loaded too.",
              "Overview summarizes a run, Energy Autopsy inspects its energy and events, Compare checks uploaded runs, and Model Setup exports parameters for a future MATLAB run.",
            ][walkthroughStep]}</p>
            <div className="row-between" style={{ marginTop: 22 }}>
              <button className="btn btn-ghost" onClick={() => setWalkthroughStep((s) => Math.max(0, (s ?? 0) - 1))} disabled={walkthroughStep === 0}>Back</button>
              <button className="btn btn-primary" onClick={() => walkthroughStep === 2 ? finishWalkthrough() : setWalkthroughStep((s) => (s ?? 0) + 1)}>{walkthroughStep === 2 ? "Finish" : "Next"}</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
