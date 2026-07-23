/**
 * Shared, engine-agnostic types for the simulation. Nothing here depends on
 * Matter.js or the DOM, so these types cross freely between the headless
 * physics engine, the renderer, the exporter, and the UI.
 */

import type { ForcePreset } from "../constants/carrom.ts";

/** The kind of a piece on the board. */
export type PieceKind = "white" | "black" | "queen" | "striker";

/** A unique, stable identifier assigned to each piece at setup time. */
export type PieceId = string;

/** The inputs that fully determine a break simulation (with the fixed physics). */
export interface SimInput {
  /**
   * Striker position along the baseline as a normalised parameter in [0, 1]:
   * 0 = left end of the base line, 1 = right end. Mapped to a world x in setup.
   */
  strikerPosition: number;
  /** Aim angle in DEGREES relative to forward (+y). Range [-45, 45]. */
  aimAngleDeg: number;
  /** One of the three force presets. */
  force: ForcePreset;
}

/** Static description of a piece as placed at setup (SI, world frame, metres). */
export interface PieceSetup {
  id: PieceId;
  kind: PieceKind;
  x: number;
  y: number;
  radius: number;
  mass: number;
}

/** Live kinematic state of a piece (SI, world frame). Used for rendering/results. */
export interface PieceState {
  id: PieceId;
  kind: PieceKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** True once the piece has fallen into a pocket and left play. */
  pocketed: boolean;
}

/** Record of a single pocketing event. */
export interface PocketEvent {
  pieceId: PieceId;
  kind: PieceKind;
  /** Pocket ID 0..3 (see POCKET_CENTERS order in constants). */
  pocketId: number;
  /** Simulated time (seconds from release) at which the piece was pocketed. */
  time: number;
}

/** The complete, deterministic outcome of one break simulation. */
export interface SimResult {
  input: SimInput;
  /** Resolved striker start position in world metres (from strikerPosition). */
  strikerStart: { x: number; y: number };
  /** Resolved launch velocity in world metres/second. */
  launchVelocity: { vx: number; vy: number };
  /** Total simulated duration until rest (or the safety cap), seconds. */
  durationSeconds: number;
  /** Number of fixed physics steps executed. */
  steps: number;
  /** Total collision-start events (piece-piece and piece-wall). */
  collisions: number;
  /** Whether the sim ended by natural rest (true) or the time cap (false). */
  settled: boolean;
  /** Every pocketing event, in chronological order. */
  pocketEvents: PocketEvent[];
  /** Final state of every piece still in play (not pocketed). */
  remaining: PieceState[];
  /** Final state of every piece, including pocketed ones (pocketed=true). */
  allPieces: PieceState[];
}
