import { buildCapabilities } from "./parameters";
import { validateSeriesRecords } from "./parsers";
import type { EventRow, LedgerRow, RunData, RunMetadata, SeriesRow } from "./types";

export function makeDemo(): RunData {
  const series: SeriesRow[] = [];
  let soc = 0.9;
  const mass = 1320;
  const crr = 0.013;
  const cd = 0.29;
  const area = 2.2;
  const rho = 1.225;
  const wheelR = 0.31;
  const fdr = 9.0;
  const etaFd = 0.95;
  const etaMot = 0.9;
  const etaInv = 0.96;
  const regenShare = 0.3;

  for (let t = 0; t <= 180; t++) {
    const kmh =
      t < 22
        ? t * 1.3
        : t < 55
          ? 28
          : t < 75
            ? Math.max(0, 28 - (t - 55) * 1.4)
            : t < 105
              ? 0
              : t < 130
                ? (t - 105) * 1.4
                : t < 155
                  ? 35
                  : Math.max(0, 35 - (t - 155) * 1.4);

    const prev = t ? Number(series[t - 1].vehicleSpeed_kmh) : 0;
    const a = (kmh - prev) / 3.6;
    const v = kmh / 3.6;
    const roll = v > 0.01 ? mass * 9.81 * crr : 0;
    const aero = 0.5 * rho * cd * area * v * v;
    const grade = 0;
    const freq = mass * a + roll + aero;
    const driveF = freq >= 0 ? freq : 0;
    const brakeF = freq < 0 ? freq : 0;
    const regenF = brakeF < 0 && v >= 1.5 ? regenShare * brakeF : 0;
    const fricF = brakeF - regenF;
    const auxW = 250;
    const pWheel = freq * v;
    const tractionW =
      driveF > 0 ? (driveF * v) / (etaFd * etaMot * etaInv) : regenF * v * etaFd * etaMot * etaInv;
    const battery = tractionW + auxW;
    soc = Math.max(0, Math.min(1, soc - battery / 3.6e6 / 30));

    series.push({
      time_s: t,
      targetSpeed_kmh: kmh,
      vehicleSpeed_kmh: kmh,
      grade_deg: 0,
      acceleration_mps2: a,
      commandedAccel_mps2: a,
      rollingForce_N: roll,
      aeroForce_N: aero,
      gradeForce_N: grade,
      driveForce_N: driveF,
      brakeForce_N: brakeF,
      regenForceApplied_N: regenF,
      frictionBrakeForce_N: fricF,
      torqueLimit_Nm: 220,
      inertiaPower_W: mass * a * v,
      motorSpeed_rpm: (v / wheelR) * fdr * (60 / (2 * Math.PI)),
      motorTorque_Nm: (freq * wheelR) / (fdr * etaFd),
      motorEfficiency: etaMot,
      wheelPower_W: pWheel,
      motorPower_W: driveF > 0 ? (driveF * v) / etaFd : regenF * v * etaFd,
      regenWheelPower_W: regenF * v,
      frictionWheelPower_W: fricF * v,
      tractionBatteryPower_W: tractionW,
      auxPower_W: auxW,
      lateralLossInput_W: 0,
      batteryPower_W: battery,
      SOC_fraction: soc,
    });
  }

  const meta: RunMetadata = {
    schemaVersion: 2,
    dataSource: "synthetic demo generator",
    cycleLabel: "Synthetic stop-and-go demo (not NEDC/WLTP)",
    dt_s: 1,
    initialSOC: 0.9,
    finalSOC: soc,
    socClipped: false,
    lateralModelStatus: "external lateral-loss input only; lateral vehicle dynamics are not modeled",
    parameters: {
      mass_kg: mass,
      Cd: cd,
      Crr: crr,
      rho_air: rho,
      frontalArea_m2: area,
      wheelRadius_m: wheelR,
      finalDriveRatio: fdr,
      eta_finalDrive: etaFd,
      eta_motor: etaMot,
      useMotorEfficiencyMap: false,
      motorEfficiencyMapFile: "motor_efficiency_map.csv",
      eta_inverter: etaInv,
      maxMotorTorque_Nm: 220,
      maxMotorPower_W: 80000,
      maxMotorSpeed_rpm: 10000,
      maxBrakeForce_N: 9000,
      regenRecoveryFactor: regenShare,
      regenMaxPower_W: 40000,
      regenMinSpeed_mps: 1.5,
      rotationalInertiaFactor: 1.04,
      batteryCapacity_kWh: 30,
      initialSOC: 0.9,
      auxPower_W: 250,
      g: 9.81,
      Kp: 0.8,
      Ki: 0.025,
      Kd: 0.05,
      maxAccelCmd_mps2: 1.8,
      maxDecelCmd_mps2: -2.5,
    },
    parameterSources: {
      mass_kg: "paper-derived",
      Cd: "paper-derived",
      Crr: "paper-derived",
      rho_air: "assumed",
      frontalArea_m2: "assumed",
      wheelRadius_m: "assumed",
      finalDriveRatio: "assumed",
      eta_finalDrive: "assumed",
      eta_motor: "assumed",
      eta_inverter: "assumed",
      maxMotorTorque_Nm: "assumed",
      maxMotorPower_W: "assumed",
      maxMotorSpeed_rpm: "assumed",
      maxBrakeForce_N: "assumed",
      regenRecoveryFactor: "assumed",
      regenMaxPower_W: "assumed",
      regenMinSpeed_mps: "assumed",
      rotationalInertiaFactor: "assumed",
      batteryCapacity_kWh: "assumed",
      initialSOC: "assumed",
      auxPower_W: "assumed",
      g: "standard",
    },
    warning: "SYNTHETIC DEMO DATA - NOT MATLAB OUTPUT",
  };

  const ledger: LedgerRow[] = [
    { category: "Rolling resistance", energy_kWh: 0.039 },
    { category: "Aerodynamic drag", energy_kWh: 0.011 },
    { category: "Positive grade work", energy_kWh: 0 },
    { category: "Positive acceleration work", energy_kWh: 0.109 },
    { category: "Auxiliary load", energy_kWh: 0.013 },
    { category: "External lateral-loss input", energy_kWh: 0 },
    { category: "Recovered regenerative energy", energy_kWh: 0.024 },
    { category: "Net battery energy", energy_kWh: 0.168 },
  ];

  const events: EventRow[] = [
    {
      sampleType: "High battery demand sample",
      time_s: 118,
      speed_kmh: 18.2,
      acceleration_mps2: 0.39,
      grade_deg: 0,
      batteryPower_W: 3680,
      SOC_fraction: series[118].SOC_fraction,
    },
    {
      sampleType: "High battery demand sample",
      time_s: 21,
      speed_kmh: 27.3,
      acceleration_mps2: 0.36,
      grade_deg: 0,
      batteryPower_W: 5120,
      SOC_fraction: series[21].SOC_fraction,
    },
    {
      sampleType: "Regeneration sample",
      time_s: 162,
      speed_kmh: 25.2,
      acceleration_mps2: -0.39,
      grade_deg: 0,
      batteryPower_W: -1850,
      SOC_fraction: series[162].SOC_fraction,
    },
  ];

  const { integrity } = validateSeriesRecords(series, meta);
  const capabilities = buildCapabilities(integrity, ledger.length, 0, meta);

  return {
    id: "synthetic-demo",
    name: "Synthetic demo",
    note: "Built-in stop-and-go synthetic demonstration run (not MATLAB output).",
    isSynthetic: true,
    schemaVersion: 2,
    meta,
    series,
    ledger,
    events,
    motorMap: [],
    sourceFiles: {
      timeSeries: "synthetic-generator",
      metadata: "synthetic-generator",
      ledger: "synthetic-generator",
      events: "synthetic-generator",
    },
    integrity,
    capabilities,
  };
}
