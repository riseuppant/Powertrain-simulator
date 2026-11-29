"use client";
import type { RunData } from "@/lib/types";

interface FileSlotProps {
  title: string;
  hint: string;
  accept: string;
  loadedLabel?: string;
  onFile: (f: File) => void;
}

function FileSlot({ title, hint, accept, loadedLabel, onFile }: FileSlotProps) {
  return (
    <label className={`file-slot ${loadedLabel ? "is-loaded" : ""}`}>
      <div className="file-slot-top">
        <span className="file-slot-title">{title}</span>
        {loadedLabel ? <span className="pill good">{loadedLabel}</span> : <span className="pill subtle">Choose file</span>}
      </div>
      <span className="file-slot-hint">{hint}</span>
      <input
        type="file"
        accept={accept}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
    </label>
  );
}

interface UploadPanelProps {
  runs: RunData[];
  onLoadFile: (kind: "Time series" | "Metadata" | "Energy ledger" | "Events", file: File, runName: string) => void;
  error?: string;
}

export function UploadGrid({ runs, onLoadFile, error }: UploadPanelProps) {
  const baseRun = runs.find((r) => r.name === "MATLAB run");
  const scenRun = runs.find((r) => r.name === "Scenario run");

  return (
    <div className="upload-panel">
      <div className="upload-group">
        <div className="upload-group-title">Baseline run</div>
        <div className="upload-slots">
          <FileSlot
            title="Time-series CSV"
            hint="EV_model_output.csv (time_s, batteryPower_W)"
            accept=".csv"
            loadedLabel={baseRun?.series.length ? `${baseRun.series.length} rows` : undefined}
            onFile={(f) => onLoadFile("Time series", f, "MATLAB run")}
          />
          <FileSlot
            title="Run metadata JSON"
            hint="EV_run_meta.json (parameters and cycle info)"
            accept=".json"
            loadedLabel={baseRun && Object.keys(baseRun.meta).length ? "Loaded" : undefined}
            onFile={(f) => onLoadFile("Metadata", f, "MATLAB run")}
          />
          <FileSlot
            title="Energy ledger CSV"
            hint="EV_energy_ledger.csv (gross category totals)"
            accept=".csv"
            loadedLabel={baseRun?.ledger.length ? `${baseRun.ledger.length} items` : undefined}
            onFile={(f) => onLoadFile("Energy ledger", f, "MATLAB run")}
          />
          <FileSlot
            title="Case events CSV"
            hint="EV_energy_events.csv (top demand and regen samples)"
            accept=".csv"
            loadedLabel={baseRun?.events.length ? `${baseRun.events.length} samples` : undefined}
            onFile={(f) => onLoadFile("Events", f, "MATLAB run")}
          />
        </div>
      </div>

      <div className="upload-group">
        <div className="upload-group-title">Scenario run (optional comparison)</div>
        <div className="upload-slots">
          <FileSlot
            title="Scenario time-series CSV"
            hint="Second MATLAB run for side-by-side comparison"
            accept=".csv"
            loadedLabel={scenRun?.series.length ? `${scenRun.series.length} rows` : undefined}
            onFile={(f) => onLoadFile("Time series", f, "Scenario run")}
          />
          <FileSlot
            title="Scenario metadata JSON"
            hint="Optional EV_run_meta.json for scenario run"
            accept=".json"
            loadedLabel={scenRun && Object.keys(scenRun.meta).length ? "Loaded" : undefined}
            onFile={(f) => onLoadFile("Metadata", f, "Scenario run")}
          />
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}
    </div>
  );
}

interface UploadDrawerProps extends UploadPanelProps {
  open: boolean;
  onClose: () => void;
}

export function UploadDrawer({ open, onClose, runs, onLoadFile, error }: UploadDrawerProps) {
  if (!open) return null;
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Manage simulation files">
        <div className="drawer-header">
          <div>
            <h2>Load simulation files</h2>
            <p className="subtext">Parsed locally in your browser. Upload the time-series CSV before ledger or events.</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close upload drawer">
            ✕
          </button>
        </div>
        <UploadGrid runs={runs} onLoadFile={onLoadFile} error={error} />
      </aside>
    </div>
  );
}
