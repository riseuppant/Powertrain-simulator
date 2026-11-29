"use client";
import { useId, useMemo, useState } from "react";
import type { SeriesRow } from "@/lib/types";
import { downsampleMinMax, fmt } from "@/lib/metrics";

interface TelemetryChartProps {
  rows: SeriesRow[];
  primaryKey: string;
  primaryLabel: string;
  unit: string;
  secondaryRows?: SeriesRow[];
  secondaryKey?: string;
  secondaryLabel?: string;
  accentColor?: string;
  scale?: number;
  decimals?: number;
  height?: number;
}

export function TelemetryChart({
  rows,
  primaryKey,
  primaryLabel,
  unit,
  secondaryRows,
  secondaryKey,
  secondaryLabel,
  accentColor = "var(--lime)",
  scale = 1,
  decimals = 1,
  height = 220,
}: TelemetryChartProps) {
  const gradId = useId().replace(/:/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const sampled = useMemo(() => downsampleMinMax(rows, primaryKey, 420), [rows, primaryKey]);
  const sampledSec = useMemo(
    () => (secondaryRows ? downsampleMinMax(secondaryRows, secondaryKey ?? primaryKey, 420) : null),
    [secondaryRows, secondaryKey, primaryKey]
  );

  const hasPrimary = sampled.some(
    (r) => typeof r[primaryKey] === "number" && Number.isFinite(r[primaryKey] as number)
  );

  const w = 720;
  const h = height;
  const padL = 50, padR = 14, padT = 14, padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const { minT, maxT, minVal, maxVal, primaryPath, areaPath, secondaryPath, zeroY } = useMemo(() => {
    if (!sampled.length || !hasPrimary) {
      return { minT: 0, maxT: 1, minVal: 0, maxVal: 1, primaryPath: "", areaPath: "", secondaryPath: "", zeroY: h - padB };
    }

    const t0 = Number(sampled[0].time_s) || 0;
    const tEnd = Math.max(t0 + 1e-6, Number(sampled[sampled.length - 1].time_s) || 1);
    const secSrc = sampledSec ?? [];
    const secEnd = secSrc.length ? Number(secSrc[secSrc.length - 1].time_s) || tEnd : tEnd;
    const maxTime = Math.max(tEnd, secEnd);

    const pVals = sampled.map((r) => Number(r[primaryKey]) * scale).filter(Number.isFinite);
    const sVals = secondaryKey && secSrc.length
      ? secSrc.map((r) => Number(r[secondaryKey]) * scale).filter(Number.isFinite)
      : [];

    const allVals = [...pVals, ...sVals];
    let lo = Math.min(0, ...allVals);
    let hi = Math.max(0, ...allVals);
    if (Math.abs(hi - lo) < 1e-6) { hi = lo + 1; } else {
      const pad = (hi - lo) * 0.08;
      if (lo < 0) lo -= pad;
      hi += pad;
    }

    const xOf = (t: number) => padL + ((t - t0) / (maxTime - t0)) * plotW;
    const yOf = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * plotH;

    const pts: string[] = [];
    for (let i = 0; i < sampled.length; i++) {
      const raw = Number(sampled[i][primaryKey]);
      if (!Number.isFinite(raw)) continue;
      const x = xOf(Number(sampled[i].time_s) || 0);
      const y = yOf(raw * scale);
      pts.push(`${pts.length === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
    }

    const zY = Math.min(h - padB, Math.max(padT, yOf(0)));
    const firstX = xOf(Number(sampled[0].time_s) || 0);
    const lastX = xOf(Number(sampled[sampled.length - 1].time_s) || 0);
    const pStr = pts.join(" ");
    const aStr = pts.length
      ? `${pStr} L${lastX.toFixed(1)},${zY.toFixed(1)} L${firstX.toFixed(1)},${zY.toFixed(1)} Z`
      : "";

    let secStr = "";
    if (secondaryKey && secSrc.length) {
      const sPts: string[] = [];
      for (let i = 0; i < secSrc.length; i++) {
        const raw = Number(secSrc[i][secondaryKey]);
        if (!Number.isFinite(raw)) continue;
        const x = xOf(Number(secSrc[i].time_s) || 0);
        const y = yOf(raw * scale);
        sPts.push(`${sPts.length === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
      }
      secStr = sPts.join(" ");
    }

    return { minT: t0, maxT: maxTime, minVal: lo, maxVal: hi, primaryPath: pStr, areaPath: aStr, secondaryPath: secStr, zeroY: zY };
  }, [sampled, sampledSec, hasPrimary, primaryKey, secondaryKey, scale, h, padB, padT, plotH, plotW]);

  if (!rows.length || !hasPrimary) {
    return (
      <div className="chart-empty">
        Signal &ldquo;{primaryKey}&rdquo; is unavailable in this run.
      </div>
    );
  }

  const stroke = accentColor;
  const hoverRow = hoverIdx !== null ? sampled[hoverIdx] ?? null : null;
  const hoverX = hoverRow ? padL + (((Number(hoverRow.time_s) || 0) - minT) / Math.max(1e-6, maxT - minT)) * plotW : 0;
  const hoverVal = hoverRow ? Number(hoverRow[primaryKey]) * scale : null;
  const hoverY = hoverVal !== null && Number.isFinite(hoverVal)
    ? padT + (1 - (hoverVal - minVal) / Math.max(1e-6, maxVal - minVal)) * plotH
    : 0;

  const yTicks = [maxVal, (maxVal + minVal) / 2, minVal];

  return (
    <div className="chart-wrap">
      <div className="chart-readout">
        <span style={{ fontSize: 11, color: "var(--muted)" }}>
          {hoverRow ? `t = ${fmt(Number(hoverRow.time_s), 1)} s` : "Hover to inspect"}
        </span>
        {hoverRow && Number.isFinite(hoverVal) && (
          <div className="chart-readout-vals">
            <span className="readout-chip">
              <span className="readout-dot" style={{ background: stroke }} />
              {primaryLabel}: {fmt(hoverVal, decimals)} {unit}
            </span>
          </div>
        )}
      </div>

      <svg
        className="chart-svg"
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`${primaryLabel} over time`}
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * w;
          const frac = Math.min(1, Math.max(0, (relX - padL) / plotW));
          setHoverIdx(Math.min(sampled.length - 1, Math.max(0, Math.round(frac * (sampled.length - 1)))));
        }}
      >
        <defs>
          <linearGradient id={`grad-${gradId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.18" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tv, i) => {
          const y = padT + (1 - (tv - minVal) / Math.max(1e-6, maxVal - minVal)) * plotH;
          return (
            <g key={i}>
              <line className="gridline" x1={padL} x2={w - padR} y1={y} y2={y} />
              <text className="axis-label" x={padL - 6} y={y + 3} textAnchor="end">
                {fmt(tv, Math.abs(tv) >= 100 ? 0 : decimals)}
              </text>
            </g>
          );
        })}

        {minVal < 0 && maxVal > 0 && (
          <line className="zero-line" x1={padL} x2={w - padR} y1={zeroY} y2={zeroY} />
        )}

        {areaPath && <path d={areaPath} fill={`url(#grad-${gradId})`} />}
        {secondaryPath && <path className="secondary-line" fill="none" d={secondaryPath} />}
        {primaryPath && (
          <path d={primaryPath} fill="none" stroke={stroke} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        )}

        <text className="axis-label" x={padL} y={h - 6}>{fmt(minT, 0)} s</text>
        <text className="axis-label" x={padL + plotW / 2} y={h - 6} textAnchor="middle">
          {fmt((minT + maxT) / 2, 0)} s
        </text>
        <text className="axis-label" x={w - padR} y={h - 6} textAnchor="end">{fmt(maxT, 0)} s</text>

        {hoverRow && Number.isFinite(hoverVal) && (
          <g>
            <line className="crosshair" x1={hoverX} x2={hoverX} y1={padT} y2={h - padB} />
            <circle cx={hoverX} cy={hoverY} r="4" fill={stroke} stroke="var(--canvas)" strokeWidth="2" />
          </g>
        )}

        {secondaryLabel && secondaryPath && (
          <g>
            <line x1={w - padR - 50} x2={w - padR - 36} y1={padT + 6} y2={padT + 6}
              stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="4 3" />
            <text className="axis-label" x={w - padR - 32} y={padT + 10}>{secondaryLabel}</text>
          </g>
        )}
      </svg>
    </div>
  );
}
