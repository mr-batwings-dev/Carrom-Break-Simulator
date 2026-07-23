/**
 * Unit conversions between SI (used in constants and reported results) and the
 * internal working units of the physics engine.
 *
 * WHY A SCALED UNIT SYSTEM: Matter.js is numerically tuned for scenes measured
 * in "tens to hundreds of units" (its default `slop` is 0.05 units and its
 * resolver thresholds assume pixel-like magnitudes). A carrom board in metres
 * (0.74) would sit far below that scale and the solver would misbehave, so we
 * scale up. We use `UNITS_PER_M = 5000` (1 unit = 0.2 mm). Besides fixing the
 * solver scale, this makes each disc large in units, which matters because
 * `Bodies.circle` caps the polygon side-count at the radius-in-units: a larger
 * radius yields a rounder disc and therefore more accurate rebound angles.
 *   board  = 3700 units,  coin radius ≈ 79.5 units,  striker radius ≈ 103 units.
 *
 * VELOCITY FRAME (verified against matter-js 0.20 Body.js):
 * `body.velocity` and the vector passed to `Body.setVelocity` are expressed as
 * displacement per REFERENCE step of `Common._baseDelta = 1000/60 ms` (per
 * 1/60 s), regardless of the actual `delta` used in `Engine.update`. Hence:
 *     v_matter = V_SI * UNITS_PER_M / 60              (units per 1/60 s)
 * and an SI acceleration a applied over one real step of `dtMs` milliseconds
 * changes the Matter velocity magnitude by:
 *     dv_matter = a * dtMs * UNITS_PER_M / 60000      (derivation below)
 */

/** Working units per metre. 5000 ⇒ 1 unit = 0.2 mm. */
export const UNITS_PER_M = 5000;

/** Reference sub-step Matter normalises velocities to: Common._baseDelta (ms). */
export const BASE_DELTA_MS = 1000 / 60;

/** Metres → working units (positions, radii, distances). */
export const mToU = (m: number): number => m * UNITS_PER_M;

/** Working units → metres. */
export const uToM = (u: number): number => u / UNITS_PER_M;

/** SI linear speed (m/s) → Matter velocity magnitude (units per 1/60 s). */
export const siSpeedToMatter = (v: number): number => (v * UNITS_PER_M) / 60;

/** Matter velocity magnitude (units per 1/60 s) → SI linear speed (m/s). */
export const matterSpeedToSi = (v: number): number => (v * 60) / UNITS_PER_M;

/**
 * SI acceleration (m/s^2) → the decrement to apply to a Matter velocity
 * magnitude over one real fixed step of `dtMs` milliseconds.
 * Derivation: dV_SI = a·(dtMs/1000); convert to Matter units ×(UNITS_PER_M/60)
 *   ⇒ a·(dtMs/1000)·(UNITS_PER_M/60) = a·dtMs·UNITS_PER_M/60000.
 */
export const siAccelToMatterStepDelta = (a: number, dtMs: number): number =>
  (a * dtMs * UNITS_PER_M) / 60000;
