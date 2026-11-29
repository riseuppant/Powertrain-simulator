import { create } from "zustand";
import { refreshRunCapabilities } from "./parsers";
import type { ParameterScenario, RunData } from "./types";

interface StoreState {
  runs: RunData[];
  selectedRunId: string | null;
  baselineRunId: string | null;
  scenarios: ParameterScenario[];
  theme: "dark" | "light";
  overrideComparability: boolean;
  upsertRun: (run: RunData) => void;
  updateRunMeta: (id: string, patch: { name?: string; note?: string }) => void;
  removeRun: (id: string) => void;
  selectRun: (id: string) => void;
  setBaselineRun: (id: string) => void;
  addScenario: (scenario: ParameterScenario) => void;
  removeScenario: (id: string) => void;
  setTheme: (theme: "dark" | "light") => void;
  setOverrideComparability: (override: boolean) => void;
  clear: () => void;
}

export const useStore = create<StoreState>((set) => ({
  runs: [],
  selectedRunId: null,
  baselineRunId: null,
  scenarios: [],
  theme: "dark",
  overrideComparability: false,

  upsertRun: (incoming) =>
    set((s) => {
      const idx = s.runs.findIndex((r) => r.id === incoming.id);
      if (idx < 0) {
        const refreshed = refreshRunCapabilities(incoming);
        const runs = [...s.runs, refreshed];
        return {
          runs,
          selectedRunId: s.selectedRunId ?? refreshed.id,
          baselineRunId: s.baselineRunId ?? refreshed.id,
        };
      }
      const prev = s.runs[idx];
      const merged: RunData = refreshRunCapabilities({
        ...prev,
        ...incoming,
        meta: { ...prev.meta, ...incoming.meta },
        series: incoming.series.length ? incoming.series : prev.series,
        ledger: incoming.ledger.length ? incoming.ledger : prev.ledger,
        events: incoming.events.length ? incoming.events : prev.events,
        motorMap: incoming.motorMap.length ? incoming.motorMap : prev.motorMap,
        sourceFiles: { ...prev.sourceFiles, ...incoming.sourceFiles },
      });
      const next = [...s.runs];
      next[idx] = merged;
      return {
        runs: next,
        selectedRunId: merged.id,
      };
    }),

  updateRunMeta: (id, patch) =>
    set((s) => ({
      runs: s.runs.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    })),

  removeRun: (id) =>
    set((s) => {
      const runs = s.runs.filter((r) => r.id !== id);
      return {
        runs,
        selectedRunId: s.selectedRunId === id ? runs[0]?.id ?? null : s.selectedRunId,
        baselineRunId: s.baselineRunId === id ? runs[0]?.id ?? null : s.baselineRunId,
      };
    }),

  selectRun: (id) => set({ selectedRunId: id }),
  setBaselineRun: (id) => set({ baselineRunId: id }),

  addScenario: (scenario) =>
    set((s) => ({ scenarios: [...s.scenarios.filter((x) => x.id !== scenario.id), scenario] })),
  removeScenario: (id) =>
    set((s) => ({ scenarios: s.scenarios.filter((x) => x.id !== id) })),

  setTheme: (theme) => set({ theme }),
  setOverrideComparability: (overrideComparability) => set({ overrideComparability }),
  clear: () =>
    set({
      runs: [],
      selectedRunId: null,
      baselineRunId: null,
      overrideComparability: false,
    }),
}));
