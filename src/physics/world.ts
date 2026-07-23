/**
 * Builds and owns the Matter.js world for one break: the four corner-notched
 * rails and one dynamic disc per piece. All geometry comes from constants
 * (converted to working units); nothing physical is hard-coded here.
 *
 * The world is engine-only — it never touches the DOM — so it runs identically
 * in the browser and headless in Node.
 */

import Matter from "matter-js";
import {
  PLAY_AREA_SIZE,
  POCKET_CAPTURE_RADIUS,
  RAIL_THICKNESS,
  WALL_RESTITUTION,
  WALL_CONTACT_FRICTION,
  PIECE_RESTITUTION,
  PIECE_CONTACT_FRICTION,
  PIECE_CONTACT_FRICTION_STATIC,
  FIXED_DT_MS,
} from "../constants/carrom.ts";
import { mToU } from "./units.ts";
import type { PieceKind, PieceSetup } from "../simulation/types.ts";

// ---------------------------------------------------------------------------
// GLOBAL MATTER CONFIGURATION FOR DETERMINISM (applied once)
// ---------------------------------------------------------------------------
//
// `Body._timeCorrection` rescales carried-over velocity whenever the update
// delta changes between steps. Because we ALWAYS integrate with the same fixed
// delta, we disable it so `correction` is exactly 1 on every step (including
// the first), removing the only delta-dependent branch in the integrator.
// (This static is real in matter-js 0.20 but absent from @types/matter-js.)
(Matter.Body as unknown as { _timeCorrection: boolean })._timeCorrection = false;

/** Number of polygon sides used to approximate each disc (see units.ts note). */
const DISC_MAX_SIDES = 36;

/** Per-piece metadata carried alongside each Matter body. */
export interface BodyMeta {
  pieceId: string;
  kind: PieceKind;
  /** Radius in SI metres (for pocket tests and reporting). */
  radiusM: number;
}

export interface PhysicsWorld {
  engine: Matter.Engine;
  /** Piece ID → its dynamic body. */
  bodyByPieceId: Map<string, Matter.Body>;
  /** Matter body.id → metadata. */
  metaByBodyId: Map<number, BodyMeta>;
  rails: Matter.Body[];
}

/**
 * Create the engine, rails, and piece bodies from the given piece setups.
 * `pieces` should include the striker (as a normal dynamic disc); its launch
 * velocity is applied separately by the simulation engine.
 */
export function createWorld(pieces: PieceSetup[]): PhysicsWorld {
  const engine = Matter.Engine.create();

  // No gravity: this is a flat top-down world. Board-surface resistance is
  // modelled explicitly in friction.ts, not via Matter gravity/frictionAir.
  engine.gravity.x = 0;
  engine.gravity.y = 0;
  engine.gravity.scale = 0;

  // Sleeping is disabled: it would make the outcome depend on solver-internal
  // sleep heuristics. We detect rest ourselves with an explicit threshold.
  engine.enableSleeping = false;

  // More solver iterations ⇒ crisper resolution of the tightly-packed initial
  // cluster and multi-body break, at negligible cost for ~27 bodies.
  engine.positionIterations = 12;
  engine.velocityIterations = 10;
  engine.constraintIterations = 2;

  const bodyByPieceId = new Map<string, Matter.Body>();
  const metaByBodyId = new Map<number, BodyMeta>();

  const rails = buildRails();
  Matter.Composite.add(engine.world, rails);

  for (const p of pieces) {
    const body = Matter.Bodies.circle(
      mToU(p.x),
      mToU(p.y),
      mToU(p.radius),
      {
        label: p.id,
        restitution: PIECE_RESTITUTION,
        friction: PIECE_CONTACT_FRICTION,
        frictionStatic: PIECE_CONTACT_FRICTION_STATIC,
        // Board-surface drag is handled by our custom model; disable Matter's.
        frictionAir: 0,
        // Tiny slop keeps the resting pack from visibly overlapping.
        slop: 0.02,
      },
      DISC_MAX_SIDES,
    );

    // Set the true mass (kg). Only mass RATIOS affect collision response, and
    // setMass rescales inertia to stay consistent with the disc geometry.
    Matter.Body.setMass(body, p.mass);

    // Pre-set the body's reference delta so the very first setVelocity and the
    // first integration step use the correct fixed-timestep scaling. (`deltaTime`
    // exists on the body at runtime but is not in @types/matter-js.)
    (body as unknown as { deltaTime: number }).deltaTime = FIXED_DT_MS;

    Matter.Composite.add(engine.world, body);
    bodyByPieceId.set(p.id, body);
    metaByBodyId.set(body.id, {
      pieceId: p.id,
      kind: p.kind,
      radiusM: p.radius,
    });
  }

  return { engine, bodyByPieceId, metaByBodyId, rails };
}

/**
 * Four static rails, one per edge, each shortened at both ends by the pocket
 * capture radius so a square pocket mouth is left open at every corner. The
 * capture disc (radius = POCKET_CAPTURE_RADIUS, centred on the corner) exactly
 * fills that mouth, so any piece leaving the rails at a corner is captured
 * before it can exit the board.
 */
function buildRails(): Matter.Body[] {
  const L = mToU(PLAY_AREA_SIZE);
  const T = mToU(RAIL_THICKNESS);
  const gap = mToU(POCKET_CAPTURE_RADIUS);
  const span = L - 2 * gap; // length of each rail between the two corner mouths

  const opts = {
    isStatic: true,
    restitution: WALL_RESTITUTION,
    friction: WALL_CONTACT_FRICTION,
    frictionStatic: WALL_CONTACT_FRICTION,
    frictionAir: 0,
  };

  const rect = Matter.Bodies.rectangle;

  // Inner faces coincide with the playing-area boundary [0, L] x [0, L];
  // thickness extends outward.
  const bottom = rect(L / 2, -T / 2, span, T, opts); // y = 0 edge
  const top = rect(L / 2, L + T / 2, span, T, opts); // y = L edge
  const left = rect(-T / 2, L / 2, T, span, opts); // x = 0 edge
  const right = rect(L + T / 2, L / 2, T, span, opts); // x = L edge

  return [bottom, top, left, right];
}
