/**
 * Deterministic construction of the initial board: the 19-piece central pack
 * (1 queen + 9 white + 9 black) and the striker placement / launch velocity
 * derived from the user inputs.
 *
 * There is NO randomness anywhere. Given the constants and a `SimInput`, this
 * module always returns identical geometry.
 */

import {
  BOARD_CENTER,
  COIN_DIAMETER,
  COIN_MASS,
  COIN_RADIUS,
  PACK_GAP,
  QUEEN_MASS,
  QUEEN_RADIUS,
  STRIKER_MASS,
  STRIKER_RADIUS,
  BASELINE_X_MIN,
  BASELINE_X_MAX,
  BASELINE_Y,
  FORCE_PRESETS,
} from "../constants/carrom.ts";
import type { PieceKind, PieceSetup, SimInput } from "./types.ts";

/** Centre-to-centre distance between two touching pieces in the pack. */
const PACK_STEP = COIN_DIAMETER + PACK_GAP;

const DEG_TO_RAD = Math.PI / 180;

interface RingSlot {
  angleDeg: number;
  radius: number;
}

/**
 * The 18 coin slots around the queen, in hexagonal close packing:
 *   - inner ring: 6 slots at radius = step, every 60°
 *   - outer ring: 6 "corner" slots at radius = 2·step every 60° (offset 0°)
 *                 6 "edge"   slots at radius = √3·step every 60° (offset 30°)
 * Every neighbour pair is exactly one diameter apart, so the pack is tight.
 */
function buildRingSlots(): RingSlot[] {
  const slots: RingSlot[] = [];

  // Inner ring (6).
  for (let i = 0; i < 6; i++) {
    slots.push({ angleDeg: i * 60, radius: PACK_STEP });
  }
  // Outer ring corner coins (6) at radius 2·step.
  for (let i = 0; i < 6; i++) {
    slots.push({ angleDeg: i * 60, radius: 2 * PACK_STEP });
  }
  // Outer ring edge coins (6) at radius √3·step, offset by 30°.
  for (let i = 0; i < 6; i++) {
    slots.push({ angleDeg: 30 + i * 60, radius: Math.sqrt(3) * PACK_STEP });
  }

  return slots;
}

/**
 * Colour of a coin slot, producing the standard symmetric arrangement:
 *   - inner ring alternates black/white  → 3 black, 3 white
 *   - outer corners are white, outer edges are black → 6 white, 6 black
 * Totals: 9 white + 9 black, symmetric about the board centre.
 *
 * NOTE: Casual play and various regional bodies use slightly different colour
 * patterns; the geometry (hex packing) is universal. This single function is
 * the one place to change the colour convention for a study.
 */
function slotColor(index: number): PieceKind {
  if (index < 6) {
    // inner ring: even index = black, odd = white
    return index % 2 === 0 ? "black" : "white";
  }
  if (index < 12) {
    // outer corners: white
    return "white";
  }
  // outer edges: black
  return "black";
}

/**
 * Build the 19-piece central pack. Order is fully deterministic: queen first,
 * then the 18 coins in slot order. White/black IDs are numbered in the order
 * they are placed.
 */
export function buildPack(): PieceSetup[] {
  const pieces: PieceSetup[] = [];

  // Queen at the exact centre.
  pieces.push({
    id: "queen",
    kind: "queen",
    x: BOARD_CENTER.x,
    y: BOARD_CENTER.y,
    radius: QUEEN_RADIUS,
    mass: QUEEN_MASS,
  });

  const slots = buildRingSlots();
  let whiteCount = 0;
  let blackCount = 0;

  slots.forEach((slot, index) => {
    const kind = slotColor(index);
    const a = slot.angleDeg * DEG_TO_RAD;
    const x = BOARD_CENTER.x + slot.radius * Math.cos(a);
    const y = BOARD_CENTER.y + slot.radius * Math.sin(a);
    const id =
      kind === "white" ? `white-${whiteCount++}` : `black-${blackCount++}`;
    pieces.push({ id, kind, x, y, radius: COIN_RADIUS, mass: COIN_MASS });
  });

  return pieces;
}

/** Resolve the striker's start position (world metres) from the input slider. */
export function resolveStrikerStart(input: SimInput): { x: number; y: number } {
  const t = clamp01(input.strikerPosition);
  const x = BASELINE_X_MIN + t * (BASELINE_X_MAX - BASELINE_X_MIN);
  return { x, y: BASELINE_Y };
}

/**
 * Resolve the launch velocity (world metres/second) from the input.
 * Forward (aim 0°) is +y. Positive aim angle rotates toward +x (the player's
 * right); negative toward -x. So direction = (sinθ, cosθ).
 */
export function resolveLaunchVelocity(input: SimInput): { vx: number; vy: number } {
  const speed = FORCE_PRESETS[input.force];
  const theta = input.aimAngleDeg * DEG_TO_RAD;
  return { vx: speed * Math.sin(theta), vy: speed * Math.cos(theta) };
}

/** Build the striker as a placed piece from the input. */
export function buildStriker(input: SimInput): PieceSetup {
  const { x, y } = resolveStrikerStart(input);
  return {
    id: "striker",
    kind: "striker",
    x,
    y,
    radius: STRIKER_RADIUS,
    mass: STRIKER_MASS,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
