/**
 * Batch mode: run the break simulation across ranges of striker positions,
 * launch angles, and force presets. Pure and DOM-free — it enumerates inputs
 * and runs them; the caller decides how to export each result (folder or ZIP).
 */

import type { ForcePreset } from "../constants/carrom.ts";
import { FORCE_PRESET_NAMES } from "../constants/carrom.ts";
import { runSimulation } from "./engine.ts";
import type { SimInput, SimResult } from "./types.ts";

export interface BatchConfig {
  /** Normalised striker positions in [0,1]. */
  positions: number[];
  /** Launch angles in degrees, each within [-45, 45]. */
  anglesDeg: number[];
  /** Force presets to sweep. */
  forces: ForcePreset[];
}

export interface BatchRun {
  index: number;
  input: SimInput;
  result: SimResult;
}

/** Inclusive numeric range [start, end] with the given step (deterministic). */
export function range(start: number, end: number, step: number): number[] {
  const out: number[] = [];
  if (step <= 0) return [start];
  // Guard against floating drift by rounding to the step grid.
  const n = Math.round((end - start) / step);
  for (let i = 0; i <= n; i++) {
    out.push(Number((start + i * step).toFixed(6)));
  }
  return out;
}

/** A sensible default sweep: 11 positions × 19 angles × 3 forces = 627 runs. */
export function defaultBatchConfig(): BatchConfig {
  return {
    positions: range(0, 1, 0.1),
    anglesDeg: range(-45, 45, 5),
    forces: [...FORCE_PRESET_NAMES],
  };
}

/** Enumerate every input in the batch, in a fixed, deterministic order. */
export function enumerateBatchInputs(cfg: BatchConfig): SimInput[] {
  const inputs: SimInput[] = [];
  for (const force of cfg.forces) {
    for (const strikerPosition of cfg.positions) {
      for (const aimAngleDeg of cfg.anglesDeg) {
        inputs.push({ strikerPosition, aimAngleDeg, force });
      }
    }
  }
  return inputs;
}

/** Total number of runs a config will produce. */
export function batchSize(cfg: BatchConfig): number {
  return cfg.forces.length * cfg.positions.length * cfg.anglesDeg.length;
}

/**
 * Run the batch synchronously, invoking `onRun` after each simulation. `onRun`
 * may be async (e.g. to export the run); it is awaited before continuing, which
 * keeps memory flat when exporting thousands of runs. Returns all runs.
 */
export async function runBatch(
  cfg: BatchConfig,
  onRun?: (run: BatchRun, total: number) => void | Promise<void>,
): Promise<BatchRun[]> {
  const inputs = enumerateBatchInputs(cfg);
  const total = inputs.length;
  const runs: BatchRun[] = [];

  for (let index = 0; index < inputs.length; index++) {
    const input = inputs[index];
    const result = runSimulation(input);
    const run: BatchRun = { index, input, result };
    runs.push(run);
    if (onRun) await onRun(run, total);
  }

  return runs;
}
