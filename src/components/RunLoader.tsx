"use client";

import { useState, useCallback } from "react";
import Papa from "papaparse";
import { useStore } from "@/lib/store";
import { validateSeriesRecords, validateLedgerRecords, validateEventRecords, parseMotorMapCsvText } from "@/lib/parsers";
import type { RunData, RunMetadata, SourceFilesRecord } from "@/lib/types";

type Step = "idle" | "loading" | "done" | "error";

interface FileStatus {
  name: string;
  kind: string;
  step: Step;
  message?: string;
}

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function parseCsv(file: File): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) =>
    Papa.parse(file, {
      header: true,
      dynamicTyping: true,
      worker: true,
      skipEmptyLines: true,
      complete: (r) =>
        r.errors.length ? reject(new Error(r.errors[0].message)) : resolve(r.data as Record<string, unknown>[]),
      error: (e: Error) => reject(e),
    })
  );
}

export function RunLoader({ onClose }: { onClose: () => void }) {
  const upsertRun = useStore((s) => s.upsertRun);
  const selectRun = useStore((s) => s.selectRun);
  const runs = useStore((s) => s.runs);

  const [runName, setRunName] = useState("MATLAB run " + (runs.length + 1));
  const [runNote, setRunNote] = useState("");
  const [fileStatuses, setFileStatuses] = useState<FileStatus[]>([]);
  const [globalError, setGlobalError] = useState("");
  const [runId] = useState(() => uid());

  const setStatus = useCallback((name: string, kind: string, step: Step, message?: string) => {
    setFileStatuses((prev) => {
      const idx = prev.findIndex((f) => f.name === name);
      const entry: FileStatus = { name, kind, step, message };
      if (idx < 0) return [...prev, entry];
      const next = [...prev];
      next[idx] = entry;
      return next;
    });
  }, []);

  async function handleFiles(files: FileList | File[]) {
    setGlobalError("");
    const fileArr = Array.from(files);

    for (const file of fileArr) {
      const fname = file.name.toLowerCase();
      const isJson = fname.endsWith(".json");
      const isLedger = fname.includes("ledger");
      const isEvents = fname.includes("event");
      const isMotorMap = fname.includes("motor") && fname.includes("map");

      if (isJson) {
        setStatus(file.name, "Metadata", "loading");
        try {
          const text = await file.text();
          const meta = JSON.parse(text) as RunMetadata;
          const existing = useStore.getState().runs.find((r) => r.id === runId);
          const patch: Partial<RunData> = {
            id: runId,
            name: runName,
            note: runNote,
            isSynthetic: false,
            meta,
            series: existing?.series ?? [],
            ledger: existing?.ledger ?? [],
            events: existing?.events ?? [],
            motorMap: existing?.motorMap ?? [],
            schemaVersion: meta.schemaVersion ?? existing?.schemaVersion ?? 1,
            sourceFiles: { ...(existing?.sourceFiles ?? {}), metadata: file.name } as SourceFilesRecord,
            integrity: existing?.integrity ?? { valid: false, schemaVersion: 1, rowCount: 0, monotonicTime: false, nonNegativeTime: false, hasTargetSpeed: false, hasVehicleSpeed: false, hasSOC: false, hasMotorSignals: false, hasMotorEfficiency: false, hasForces: false, hasV2BrakeSplit: false, hasBatteryCurrent: false, hasAuxPower: false, hasLateralLossInput: false, hasLateralModel: false, warnings: ["Awaiting time-series CSV"], presentColumns: [], missingOptionalColumns: [] },
            capabilities: existing?.capabilities ?? { schemaVersion: 1, canComputeDistance: false, canComputeTrackingError: false, canShowSOC: false, canShowRoadLoads: false, canShowBrakeSplit: false, canShowAuxLoad: false, canShowMotorEnvelope: false, canShowMotorMap: false, canShowSankeyFlow: false, canShowBatteryCurrent: false, canDetectEventWindows: false, lateralDynamicsMode: "unavailable", unavailableReasons: {} },
          };
          upsertRun(patch as RunData);
          selectRun(runId);
          setStatus(file.name, "Metadata", "done");
        } catch (e) {
          setStatus(file.name, "Metadata", "error", (e as Error).message);
        }
        continue;
      }

      if (isMotorMap) {
        setStatus(file.name, "Motor map", "loading");
        try {
          const text = await file.text();
          const motorMap = parseMotorMapCsvText(text);
          const existing = useStore.getState().runs.find((r) => r.id === runId);
          if (!existing) throw new Error("Upload time-series CSV first.");
          upsertRun({ ...existing, motorMap, sourceFiles: { ...existing.sourceFiles, motorMap: file.name } });
          setStatus(file.name, "Motor map", "done", `${motorMap.length} points`);
        } catch (e) {
          setStatus(file.name, "Motor map", "error", (e as Error).message);
        }
        continue;
      }

      if (isLedger) {
        setStatus(file.name, "Energy ledger", "loading");
        try {
          const raw = await parseCsv(file);
          const ledger = validateLedgerRecords(raw);
          const existing = useStore.getState().runs.find((r) => r.id === runId);
          if (!existing) throw new Error("Upload time-series CSV first.");
          upsertRun({ ...existing, ledger, sourceFiles: { ...existing.sourceFiles, ledger: file.name } });
          setStatus(file.name, "Energy ledger", "done", `${ledger.length} entries`);
        } catch (e) {
          setStatus(file.name, "Energy ledger", "error", (e as Error).message);
        }
        continue;
      }

      if (isEvents) {
        setStatus(file.name, "Events", "loading");
        try {
          const raw = await parseCsv(file);
          const events = validateEventRecords(raw);
          const existing = useStore.getState().runs.find((r) => r.id === runId);
          if (!existing) throw new Error("Upload time-series CSV first.");
          upsertRun({ ...existing, events, sourceFiles: { ...existing.sourceFiles, events: file.name } });
          setStatus(file.name, "Events", "done", `${events.length} samples`);
        } catch (e) {
          setStatus(file.name, "Events", "error", (e as Error).message);
        }
        continue;
      }

      // Default: treat as time series
      setStatus(file.name, "Time series", "loading");
      try {
        const raw = await parseCsv(file);
        const { series, integrity } = validateSeriesRecords(raw);
        const existing = useStore.getState().runs.find((r) => r.id === runId);
        const run: RunData = {
          id: runId,
          name: runName,
          note: runNote,
          isSynthetic: false,
          meta: existing?.meta ?? {},
          series,
          ledger: existing?.ledger ?? [],
          events: existing?.events ?? [],
          motorMap: existing?.motorMap ?? [],
          schemaVersion: integrity.schemaVersion,
          sourceFiles: { ...(existing?.sourceFiles ?? {}), timeSeries: file.name } as SourceFilesRecord,
          integrity,
          capabilities: existing?.capabilities ?? { schemaVersion: 1, canComputeDistance: false, canComputeTrackingError: false, canShowSOC: false, canShowRoadLoads: false, canShowBrakeSplit: false, canShowAuxLoad: false, canShowMotorEnvelope: false, canShowMotorMap: false, canShowSankeyFlow: false, canShowBatteryCurrent: false, canDetectEventWindows: false, lateralDynamicsMode: "unavailable", unavailableReasons: {} },
        };
        upsertRun(run);
        selectRun(runId);
        const warnings = integrity.warnings;
        setStatus(file.name, "Time series", "done",
          `${series.length} rows · schema v${integrity.schemaVersion}${warnings.length ? ` · ${warnings.length} warning(s)` : ""}`
        );
      } catch (e) {
        setStatus(file.name, "Time series", "error", (e as Error).message);
      }
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
  }

  const loadedRun = runs.find((r) => r.id === runId);
  const warnings = loadedRun?.integrity?.warnings ?? [];

  return (
    <>
      <div className="drawer-overlay" onClick={onClose} aria-hidden="true" />
      <aside className="drawer" role="dialog" aria-label="Upload simulation files" aria-modal="true">
        <div className="drawer-header">
          <h2 className="drawer-title">Upload simulation files</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="drawer-body">
          {/* Run name */}
          <div className="field">
            <label className="field-label" htmlFor="run-name">Run display name</label>
            <input
              id="run-name"
              type="text"
              value={runName}
              onChange={(e) => setRunName(e.target.value)}
              placeholder="e.g. Baseline, Higher mass"
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="run-note">Note (optional)</label>
            <input
              id="run-note"
              type="text"
              value={runNote}
              onChange={(e) => setRunNote(e.target.value)}
              placeholder="e.g. Regen limit study, Paper run"
            />
          </div>

          {/* Drop zone */}
          <div
            className="upload-zone"
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => {
              const inp = document.createElement("input");
              inp.type = "file";
              inp.multiple = true;
              inp.accept = ".csv,.json";
              inp.onchange = () => { if (inp.files) handleFiles(inp.files); };
              inp.click();
            }}
            role="button"
            tabIndex={0}
            aria-label="Drop CSV or JSON files here"
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") e.currentTarget.click(); }}
          >
            <div className="upload-zone-icon" aria-hidden="true">⬆</div>
            <div className="upload-zone-label">Drop files here or click to browse</div>
            <div className="upload-zone-hint">
              EV_model_output.csv · EV_energy_ledger.csv · EV_energy_events.csv · EV_run_meta.json · motor_efficiency_map.csv
            </div>
          </div>

          {globalError && (
            <div className="error-banner" role="alert">{globalError}</div>
          )}

          {/* File statuses */}
          {fileStatuses.length > 0 && (
            <div className="file-list" role="list">
              {fileStatuses.map((f) => (
                <div key={f.name} className="file-item" role="listitem">
                  <span className={f.step === "done" ? "file-item-ok" : f.step === "error" ? "file-item-warn" : ""} aria-hidden="true">
                    {f.step === "done" ? "✓" : f.step === "error" ? "!" : "…"}
                  </span>
                  <span className="file-item-name">{f.name}</span>
                  <span className="file-item-kind">{f.kind}</span>
                  {f.message && (
                    <span style={{ fontSize: 11, color: f.step === "error" ? "var(--red)" : "var(--muted)" }}>
                      {f.message}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Schema notice */}
          <div className="callout" style={{ fontSize: 12 }}>
            <strong>Upload order:</strong> Time-series CSV first, then optionally ledger, events, motor map, and metadata JSON.
            Schema v1 runs (fewer columns) remain readable with features automatically disabled.
          </div>

          {/* Integrity warnings from loaded run */}
          {(() => {
            const run = runs.find((r) => r.id === runId);
            const w = run?.integrity?.warnings ?? [];
            if (!w.length) return null;
            return (
              <div className="callout callout-amber" style={{ fontSize: 12 }}>
                <strong>Data integrity notes:</strong>
                <ul style={{ margin: "6px 0 0 16px", padding: 0 }}>
                  {w.map((msg, i) => <li key={i}>{msg}</li>)}
                </ul>
              </div>
            );
          })()}

          {warnings.length === 0 && (
            <button className="btn" onClick={onClose} style={{ alignSelf: "flex-end" }}>
              Done
            </button>
          )}
        </div>
      </aside>
    </>
  );
}

