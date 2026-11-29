"use client";
import type { LedgerRow } from "@/lib/types";
import { fmt, type RunMetrics } from "@/lib/metrics";

interface PowertrainFlowProps {
  metrics: RunMetrics;
  ledger: LedgerRow[];
  schemaVersion: number;
}

export function PowertrainFlow({ metrics, ledger, schemaVersion }: PowertrainFlowProps) {
  const totalRoadLoad = ledger
    .filter((x) =>
      ["Rolling resistance", "Aerodynamic drag", "Positive grade work", "Positive acceleration work"].includes(
        x.category
      )
    )
    .reduce((s, v) => s + (Number(v.energy_kWh) || 0), 0);

  const regenLedger = ledger.find((x) => x.category.toLowerCase().includes("regen"));

  const nodes = [
    {
      title: "Battery pack",
      sub: `${fmt(metrics.netEnergy_kWh, 2)} kWh net`,
      note: metrics.arrivalSOC_pct !== null ? `Arrival ${fmt(metrics.arrivalSOC_pct, 1)}% SOC` : "SOC unavailable",
      highlight: true,
    },
    {
      title: "Inverter & motor",
      sub: metrics.maxMotorRpm !== null ? `${fmt(metrics.maxMotorRpm, 0)} rpm peak` : "Motor signals unavailable",
      note: metrics.maxMotorTorque_Nm !== null ? `${fmt(metrics.maxMotorTorque_Nm, 1)} Nm peak` : "Motor signals missing",
      highlight: false,
    },
    {
      title: "Final drive",
      sub: "Drivetrain stage",
      note: "Gear and axle transmission",
      highlight: false,
    },
    {
      title: "Wheels",
      sub: `${fmt(metrics.peakDischarge_kW, 1)} kW peak`,
      note: metrics.regenWheelEnergy_kWh !== null
        ? `${fmt(metrics.regenWheelEnergy_kWh, 3)} kWh regen`
        : "Brake split requires v2",
      highlight: false,
    },
    {
      title: "Road loads",
      sub: ledger.length ? `${fmt(totalRoadLoad, 2)} kWh gross` : "No ledger",
      note: "Roll, aero, grade, inertia",
      highlight: false,
    },
  ];

  const forces = [
    { label: "Rolling resistance", val: metrics.avgRollingForce_N, color: "var(--cobalt)" },
    { label: "Aerodynamic drag", val: metrics.avgAeroForce_N, color: "var(--teal)" },
    { label: "Grade load", val: metrics.avgGradeForce_N, color: "var(--amber)" },
  ];
  const maxForce = Math.max(1, ...forces.map((f) => f.val ?? 0));

  return (
    <div className="stack-lg">
      <div className="card">
        <div className="card-header">
          <div>
            <h3>Powertrain energy flow</h3>
            <p className="subtext">
              Schema v{schemaVersion} attribution path. Gross ledger terms do not sum directly to net battery energy.
            </p>
          </div>
          <span className="pill subtle">Forward model chain</span>
        </div>

        <div className="xray-chain">
          {nodes.map((node, idx) => (
            <div key={node.title} className="xray-step">
              <div className={`xray-node ${node.highlight ? "is-primary" : ""}`}>
                <span className="xray-step-num">Stage {idx + 1}</span>
                <div className="xray-title">{node.title}</div>
                <div className="xray-metric">{node.sub}</div>
                <div className="xray-note">{node.note}</div>
              </div>
              {idx < nodes.length - 1 && (
                <div className="xray-connector" aria-hidden="true">
                  <span className="xray-line" />
                  <span className="xray-arrow">›</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid two-col">
        <div className="card">
          <div className="card-header">
            <div>
              <h3>Braking &amp; regeneration split</h3>
              <p className="subtext">Wheel braking energy partitioned between motor regen and friction pads</p>
            </div>
            <span className={`pill ${metrics.regenWheelEnergy_kWh !== null && metrics.frictionWheelEnergy_kWh !== null ? "good" : "warn"}`}>
              {metrics.regenWheelEnergy_kWh !== null && metrics.frictionWheelEnergy_kWh !== null ? "Brake split available" : "Brake split unavailable"}
            </span>
          </div>

          {metrics.regenWheelEnergy_kWh !== null && metrics.frictionWheelEnergy_kWh !== null ? (
            <div className="split-grid">
              <div className="split-box">
                <div className="metric-label">Regenerative wheel energy</div>
                <div className="metric-value teal">
                  {fmt(metrics.regenWheelEnergy_kWh, 3)} <small>kWh</small>
                </div>
                <div className="metric-note">
                  {regenLedger
                    ? `Battery recovered (ledger): ${fmt(Number(regenLedger.energy_kWh), 3)} kWh`
                    : "Captured before motor/inverter losses"}
                </div>
              </div>
              <div className="split-box">
                <div className="metric-label">Friction brake dissipation</div>
                <div className="metric-value amber">
                  {fmt(metrics.frictionWheelEnergy_kWh, 3)} <small>kWh</small>
                </div>
                <div className="metric-note">Unrecovered mechanical heat at brake discs</div>
              </div>
            </div>
          ) : (
            <div className="callout">
              Regen vs. friction brake decomposition requires schema-v2 columns (<code>regenWheelPower_W</code>,{" "}
              <code>frictionWheelPower_W</code>). Missing columns are left unavailable rather than estimated.
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3>Mean resistive forces</h3>
              <p className="subtext">Average magnitude across simulated trip samples</p>
            </div>
            <span className="pill subtle">Longitudinal only</span>
          </div>

          {metrics.avgRollingForce_N !== null || metrics.avgAeroForce_N !== null || metrics.avgGradeForce_N !== null ? (
            <div className="ledger">
              {forces.map((f) => (
                <div key={f.label} className="ledger-row">
                  <span>{f.label}</span>
                  <div className="track">
                    <div
                      className="fill"
                      style={{
                        width: `${Math.max(2, ((f.val ?? 0) / maxForce) * 100)}%`,
                        background: f.color,
                      }}
                    />
                  </div>
                  <span className="num">{fmt(f.val, 1)} N</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="callout">
              Force signals (<code>rollingForce_N</code>, <code>aeroForce_N</code>, <code>gradeForce_N</code>) are not
              present in this dataset.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
