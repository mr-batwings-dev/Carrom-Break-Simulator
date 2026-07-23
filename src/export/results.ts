/**
 * Builds the structured `results.json` payload for a run. Includes every field
 * required by the spec, plus a snapshot of the physical parameters actually
 * used, so a run is fully self-describing and reproducible.
 */

import type { SimResult } from "../simulation/types.ts";
import * as C from "../constants/carrom.ts";

export interface RunResults {
  runId: string;
  /** Wall-clock ISO timestamp of export (metadata only; not a physics input). */
  timestamp: string;

  input: {
    /** Normalised striker position along the baseline [0,1]. */
    strikerPosition: number;
    /** Launch angle in degrees relative to forward. */
    launchAngleDeg: number;
    /** Force preset name. */
    force: string;
    /** Resolved launch speed (m/s) for the preset. */
    launchSpeed: number;
  };

  /** Resolved striker start position in world metres. */
  strikerStart: { x: number; y: number };
  /** Resolved launch velocity in world metres/second. */
  launchVelocity: { vx: number; vy: number };

  /** Total simulated duration (s) until rest or the safety cap. */
  durationSeconds: number;
  /** Number of fixed physics steps executed. */
  steps: number;
  /** True if the run ended by natural rest; false if the time cap was hit. */
  settledNaturally: boolean;

  /** Total collision-start events (piece-piece and piece-rail). */
  collisions: number;

  pocketed: {
    /** Total COINS pocketed (white + black + queen; excludes the striker). */
    totalCoins: number;
    whiteCoins: number;
    blackCoins: number;
    queen: boolean;
    /** The striker falling in is a foul in real play; recorded for research. */
    striker: boolean;
    /** Pocket ID (0..3) for each pocketed coin, in chronological order. */
    coinPocketIds: number[];
    /** Full chronological pocketing log (includes the striker if it fell). */
    events: { pieceId: string; kind: string; pocketId: number; time: number }[];
  };

  /** Final state of every piece still in play. */
  remaining: {
    id: string;
    kind: string;
    /** Final position (world metres). */
    x: number;
    y: number;
    /** Final velocity (world metres/second) — ~0 at rest. */
    vx: number;
    vy: number;
  }[];

  /** Snapshot of the physical parameters used for this run. */
  parameters: Record<string, number | string>;
}

/** Assemble the results payload from a simulation result. */
export function buildRunResults(runId: string, result: SimResult): RunResults {
  const coinEvents = result.pocketEvents.filter((e) => e.kind !== "striker");
  const strikerPocketed = result.pocketEvents.some((e) => e.kind === "striker");

  return {
    runId,
    timestamp: new Date().toISOString(),

    input: {
      strikerPosition: result.input.strikerPosition,
      launchAngleDeg: result.input.aimAngleDeg,
      force: result.input.force,
      launchSpeed: C.FORCE_PRESETS[result.input.force],
    },

    strikerStart: round2(result.strikerStart) as { x: number; y: number },
    launchVelocity: {
      vx: round(result.launchVelocity.vx),
      vy: round(result.launchVelocity.vy),
    },

    durationSeconds: round(result.durationSeconds),
    steps: result.steps,
    settledNaturally: result.settled,
    collisions: result.collisions,

    pocketed: {
      totalCoins: coinEvents.length,
      whiteCoins: coinEvents.filter((e) => e.kind === "white").length,
      blackCoins: coinEvents.filter((e) => e.kind === "black").length,
      queen: coinEvents.some((e) => e.kind === "queen"),
      striker: strikerPocketed,
      coinPocketIds: coinEvents.map((e) => e.pocketId),
      events: result.pocketEvents.map((e) => ({
        pieceId: e.pieceId,
        kind: e.kind,
        pocketId: e.pocketId,
        time: round(e.time),
      })),
    },

    remaining: result.remaining.map((p) => ({
      id: p.id,
      kind: p.kind,
      x: round(p.x),
      y: round(p.y),
      vx: round(p.vx),
      vy: round(p.vy),
    })),

    parameters: parameterSnapshot(),
  };
}

/** Serialise to pretty JSON text (ready to write to results.json). */
export function resultsToJsonText(results: RunResults): string {
  return JSON.stringify(results, null, 2);
}

function parameterSnapshot(): Record<string, number | string> {
  return {
    units: "SI (metres, kilograms, seconds); positions/velocities in world frame",
    playAreaSize_m: C.PLAY_AREA_SIZE,
    pocketDiameter_m: C.POCKET_DIAMETER,
    pocketCaptureRadius_m: C.POCKET_CAPTURE_RADIUS,
    coinDiameter_m: C.COIN_DIAMETER,
    coinMass_kg: C.COIN_MASS,
    queenMass_kg: C.QUEEN_MASS,
    strikerDiameter_m: C.STRIKER_DIAMETER,
    strikerMass_kg: C.STRIKER_MASS,
    pieceRestitution: C.PIECE_RESTITUTION,
    wallRestitution: C.WALL_RESTITUTION,
    boardKineticFriction: C.BOARD_KINETIC_FRICTION,
    boardRollingResistance: C.BOARD_ROLLING_RESISTANCE,
    linearDampingPerSecond: C.LINEAR_DAMPING_PER_SECOND,
    angularDampingPerSecond: C.ANGULAR_DAMPING_PER_SECOND,
    gravity_mps2: C.GRAVITY,
    physicsHz: C.PHYSICS_HZ,
    restSpeedThreshold_mps: C.REST_SPEED_THRESHOLD,
    restDuration_s: C.REST_DURATION,
    maxSimTime_s: C.MAX_SIM_TIME,
    lightSpeed_mps: C.FORCE_PRESETS.Light,
    mediumSpeed_mps: C.FORCE_PRESETS.Medium,
    heavySpeed_mps: C.FORCE_PRESETS.Heavy,
  };
}

function round(v: number, dp = 6): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}

function round2(p: { x: number; y: number }): { x: number; y: number } {
  return { x: round(p.x), y: round(p.y) };
}
