/**
 * Board-surface resistance model.
 *
 * Matter.js only models contact friction between colliding bodies. The force
 * that actually brings a gliding coin to rest is friction against the BOARD
 * surface, which is not a collision. We apply it explicitly, once per fixed
 * step, to every dynamic body, as the sum of:
 *
 *   1. Coulomb (kinetic) sliding friction  — constant deceleration  mu_k · g
 *   2. Rolling resistance                   — constant deceleration  c_rr · g
 *   3. Viscous linear damping               — a small per-second speed decay
 *   4. Angular (spin) damping               — a small per-second spin decay
 *
 * (1)+(2) are the dominant, physically-correct term: a constant deceleration
 * that makes a coin stop crisply after gliding a finite distance (v²/2a),
 * unlike Matter's velocity-proportional `frictionAir` which only decays
 * asymptotically. Because the Coulomb term removes a fixed slice of speed each
 * step and is clamped at zero, bodies reach EXACT rest — which makes the
 * end-of-simulation detection clean and the whole run reproducible.
 *
 * All work is done in Matter's normalised velocity frame (units per 1/60 s);
 * conversions from SI live in units.ts.
 */

import Matter from "matter-js";
import {
  GRAVITY,
  BOARD_KINETIC_FRICTION,
  BOARD_ROLLING_RESISTANCE,
  LINEAR_DAMPING_PER_SECOND,
  ANGULAR_DAMPING_PER_SECOND,
  FIXED_DT,
  FIXED_DT_MS,
} from "../constants/carrom.ts";
import { siAccelToMatterStepDelta } from "./units.ts";

// Pre-compute the per-step constants (they never change during a run).

/** Constant deceleration from sliding + rolling resistance (m/s^2). */
const COULOMB_DECEL = GRAVITY * (BOARD_KINETIC_FRICTION + BOARD_ROLLING_RESISTANCE);

/** Matter-velocity decrement applied per fixed step for the Coulomb term. */
const COULOMB_STEP_DV = siAccelToMatterStepDelta(COULOMB_DECEL, FIXED_DT_MS);

/** Multiplicative viscous-damping factor applied to speed each step. */
const LINEAR_DAMP_FACTOR = Math.max(0, 1 - LINEAR_DAMPING_PER_SECOND * FIXED_DT);

/** Multiplicative spin-damping factor applied to angular velocity each step. */
const ANGULAR_DAMP_FACTOR = Math.max(0, 1 - ANGULAR_DAMPING_PER_SECOND * FIXED_DT);

/**
 * Apply one step of board-surface resistance to all dynamic bodies. Call this
 * immediately before `Engine.update` on every fixed step.
 */
export function applyBoardFriction(bodies: Matter.Body[]): void {
  for (const body of bodies) {
    if (body.isStatic) continue;

    const v = body.velocity;
    const speed = Math.sqrt(v.x * v.x + v.y * v.y);

    if (speed > 0) {
      // Viscous decay first, then subtract the constant Coulomb slice, clamped
      // at zero so a slow body stops exactly rather than reversing.
      let newSpeed = speed * LINEAR_DAMP_FACTOR - COULOMB_STEP_DV;
      if (newSpeed <= 0) {
        Matter.Body.setVelocity(body, { x: 0, y: 0 });
      } else {
        const scale = newSpeed / speed;
        Matter.Body.setVelocity(body, { x: v.x * scale, y: v.y * scale });
      }
    }

    if (body.angularVelocity !== 0) {
      Matter.Body.setAngularVelocity(body, body.angularVelocity * ANGULAR_DAMP_FACTOR);
    }
  }
}
