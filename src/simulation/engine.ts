/**
 * The headless break simulation.
 *
 * `BreakSimulation` owns one Matter world and advances it with a FIXED timestep
 * until every remaining piece has stayed below the rest threshold for a short
 * window (or a safety time cap is hit). It records pocketing events, counts
 * collisions, and produces a fully deterministic `SimResult`.
 *
 * There is no rendering and no reference to wall-clock time in the physics: the
 * same `SimInput` always yields the same `SimResult` on a given machine/build.
 */

import Matter from "matter-js";
import {
  FIXED_DT,
  FIXED_DT_MS,
  MAX_SIM_TIME,
  POCKET_CENTERS,
  POCKET_CAPTURE_RADIUS,
  PLAY_AREA_SIZE,
  REST_DURATION,
  REST_SPEED_THRESHOLD,
} from "../constants/carrom.ts";
import { createWorld } from "../physics/world.ts";
import type { PhysicsWorld, BodyMeta } from "../physics/world.ts";
import { applyBoardFriction } from "../physics/friction.ts";
import { siSpeedToMatter, matterSpeedToSi, uToM } from "../physics/units.ts";
import { buildPack, buildStriker, resolveLaunchVelocity, resolveStrikerStart } from "./setup.ts";
import type { PieceSetup, PieceState, PocketEvent, SimInput, SimResult } from "./types.ts";

/** Distance a piece centre may stray outside the board before the safety net fires. */
const OUT_OF_BOUNDS_MARGIN = POCKET_CAPTURE_RADIUS;

/**
 * The full ordered list of pieces (pack + striker) for a given input, used both
 * to seed the world and to render the initial board before simulating.
 */
export function buildAllPieces(input: SimInput): PieceSetup[] {
  return [...buildPack(), buildStriker(input)];
}

/** Initial piece states (velocities zero) for rendering the pre-break board. */
export function getInitialPieceStates(input: SimInput): PieceState[] {
  return buildAllPieces(input).map((p) => ({
    id: p.id,
    kind: p.kind,
    x: p.x,
    y: p.y,
    vx: 0,
    vy: 0,
    radius: p.radius,
    pocketed: false,
  }));
}

export class BreakSimulation {
  private readonly input: SimInput;
  private readonly world: PhysicsWorld;
  private readonly orderedPieces: PieceSetup[];

  /** Dynamic bodies still in play (pocketed ones are spliced out). */
  private active: Matter.Body[];

  private readonly launchVelocity: { vx: number; vy: number };
  private readonly strikerStart: { x: number; y: number };

  private time = 0;
  private steps = 0;
  private collisions = 0;
  private restTimer = 0;
  private settled = false;
  private done = false;

  private readonly pocketEvents: PocketEvent[] = [];
  /** Final states of pocketed pieces, captured at the moment of capture. */
  private readonly pocketedStates = new Map<string, PieceState>();

  constructor(input: SimInput) {
    this.input = input;
    this.orderedPieces = buildAllPieces(input);
    this.world = createWorld(this.orderedPieces);
    this.active = this.orderedPieces
      .map((p) => this.world.bodyByPieceId.get(p.id)!)
      .filter((b): b is Matter.Body => Boolean(b));

    this.strikerStart = resolveStrikerStart(input);
    this.launchVelocity = resolveLaunchVelocity(input);

    // Launch the striker. Component conversion is linear, so we reuse the
    // scalar SI→Matter speed conversion per axis.
    const striker = this.world.bodyByPieceId.get("striker")!;
    Matter.Body.setVelocity(striker, {
      x: siSpeedToMatter(this.launchVelocity.vx),
      y: siSpeedToMatter(this.launchVelocity.vy),
    });

    // Count every new contact pair (piece-piece and piece-rail).
    Matter.Events.on(
      this.world.engine,
      "collisionStart",
      (evt: Matter.IEventCollision<Matter.Engine>) => {
        this.collisions += evt.pairs.length;
      },
    );
  }

  /** Advance exactly one fixed step. Returns true once the run is complete. */
  step(): boolean {
    if (this.done) return true;

    // 1. Board-surface resistance, then integrate + collision resolution.
    applyBoardFriction(this.active);
    Matter.Engine.update(this.world.engine, FIXED_DT_MS);
    this.time += FIXED_DT;
    this.steps += 1;

    // 2. Remove any pieces that fell into a pocket this step.
    this.detectPockets();

    // 3. Rest / termination bookkeeping.
    const maxSpeed = this.maxSpeedSi();
    if (this.active.length === 0 || maxSpeed < REST_SPEED_THRESHOLD) {
      this.restTimer += FIXED_DT;
    } else {
      this.restTimer = 0;
    }

    if (this.active.length === 0 || this.restTimer >= REST_DURATION) {
      this.settled = true;
      this.done = true;
    } else if (this.time >= MAX_SIM_TIME) {
      this.settled = false;
      this.done = true;
    }

    return this.done;
  }

  /** Run to completion and return the deterministic result. */
  run(): SimResult {
    while (!this.step()) {
      /* advance until done */
    }
    return this.result();
  }

  /** Current live states of all pieces (for rendering at any moment). */
  getStates(): PieceState[] {
    return this.orderedPieces.map((p) => {
      const pocketed = this.pocketedStates.get(p.id);
      if (pocketed) return pocketed;
      const body = this.world.bodyByPieceId.get(p.id)!;
      return this.bodyToState(body, p);
    });
  }

  // --- internals ----------------------------------------------------------

  private detectPockets(): void {
    // Iterate a snapshot because we mutate `active` while scanning.
    for (const body of [...this.active]) {
      const meta = this.world.metaByBodyId.get(body.id)!;
      const x = uToM(body.position.x);
      const y = uToM(body.position.y);

      const pocketId = this.pocketHit(x, y);
      if (pocketId === null) continue;

      // Record the capture and remove the body from play permanently.
      this.pocketEvents.push({
        pieceId: meta.pieceId,
        kind: meta.kind,
        pocketId,
        time: this.time,
      });
      this.pocketedStates.set(meta.pieceId, {
        id: meta.pieceId,
        kind: meta.kind,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: meta.radiusM,
        pocketed: true,
      });

      Matter.Composite.remove(this.world.engine.world, body);
      this.active = this.active.filter((b) => b !== body);
    }
  }

  /**
   * Returns the pocket ID a piece centre falls into, or null. A piece is
   * pocketed if its centre is within the capture radius of a corner, OR (safety
   * net) if it has somehow strayed outside the board — in which case it is
   * attributed to the nearest pocket so nothing is ever silently lost.
   */
  private pocketHit(x: number, y: number): number | null {
    for (const pocket of POCKET_CENTERS) {
      const dx = x - pocket.x;
      const dy = y - pocket.y;
      if (dx * dx + dy * dy <= POCKET_CAPTURE_RADIUS * POCKET_CAPTURE_RADIUS) {
        return pocket.id;
      }
    }

    const outside =
      x < -OUT_OF_BOUNDS_MARGIN ||
      y < -OUT_OF_BOUNDS_MARGIN ||
      x > PLAY_AREA_SIZE + OUT_OF_BOUNDS_MARGIN ||
      y > PLAY_AREA_SIZE + OUT_OF_BOUNDS_MARGIN;
    if (outside) return this.nearestPocketId(x, y);

    return null;
  }

  private nearestPocketId(x: number, y: number): number {
    let best = POCKET_CENTERS[0].id;
    let bestD = Infinity;
    for (const pocket of POCKET_CENTERS) {
      const dx = x - pocket.x;
      const dy = y - pocket.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = pocket.id;
      }
    }
    return best;
  }

  private maxSpeedSi(): number {
    let max = 0;
    for (const body of this.active) {
      const s = matterSpeedToSi(
        Math.sqrt(body.velocity.x * body.velocity.x + body.velocity.y * body.velocity.y),
      );
      if (s > max) max = s;
    }
    return max;
  }

  private bodyToState(body: Matter.Body, p: PieceSetup): PieceState {
    const meta: BodyMeta | undefined = this.world.metaByBodyId.get(body.id);
    return {
      id: p.id,
      kind: p.kind,
      x: uToM(body.position.x),
      y: uToM(body.position.y),
      vx: matterSpeedToSi(body.velocity.x),
      vy: matterSpeedToSi(body.velocity.y),
      radius: meta ? meta.radiusM : p.radius,
      pocketed: false,
    };
  }

  private result(): SimResult {
    const allPieces = this.getStates();
    const remaining = allPieces.filter((s) => !s.pocketed);
    return {
      input: this.input,
      strikerStart: this.strikerStart,
      launchVelocity: this.launchVelocity,
      durationSeconds: this.time,
      steps: this.steps,
      collisions: this.collisions,
      settled: this.settled,
      pocketEvents: this.pocketEvents,
      remaining,
      allPieces,
    };
  }
}

/** Convenience: build, run, and return the result for one input. */
export function runSimulation(input: SimInput): SimResult {
  return new BreakSimulation(input).run();
}
