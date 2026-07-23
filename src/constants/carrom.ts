/**
 * ============================================================================
 *  CARROM — SINGLE SOURCE OF TRUTH FOR ALL PHYSICAL CONSTANTS
 * ============================================================================
 *
 * Every physical dimension, mass, and material property used anywhere in the
 * simulator lives in this file. Nothing physical is hard-coded elsewhere.
 *
 * UNITS: All values in this file are strict SI — metres (m), kilograms (kg),
 * seconds (s), radians. The physics layer converts to its internal working
 * units (millimetres) via `src/physics/units.ts`. Keeping the source of truth
 * in SI makes the numbers directly checkable against published standards.
 *
 * STANDARD: Values follow the International Carrom Federation (ICF) "Laws of
 * Carrom" equipment specification. Where the ICF publishes a tolerance range,
 * the chosen value is noted. Values marked (APPROX) are reasonable engineering
 * choices where the standard does not pin an exact figure or where a 2-D
 * top-down model must approximate a 3-D reality; every such value is a single
 * tunable constant here so a researcher can recalibrate in one place.
 *
 * COORDINATE FRAME (world frame, used everywhere except the renderer):
 *   - Origin at the bottom-left corner of the square PLAYING AREA.
 *   - +x points right, +y points "up"/forward (away from the breaking player).
 *   - The breaking player's baseline sits near y = 0 (bottom edge).
 *   - "Forward" (aim angle 0) is +y, straight toward the central pack.
 * The renderer flips y for canvas display; physics never depends on screen y.
 * ============================================================================
 */

// ---------------------------------------------------------------------------
// BOARD & PLAYING AREA
// ---------------------------------------------------------------------------

/**
 * Interior playing surface — a square. ICF specifies 73.5–74.0 cm per side.
 * We use 74.0 cm. This is the region bounded by the wooden frame rails and is
 * the coordinate box [0, PLAY_AREA_SIZE] x [0, PLAY_AREA_SIZE].
 */
export const PLAY_AREA_SIZE = 0.74; // m

/**
 * Width of the wooden frame border surrounding the playing area. Rendering
 * only (the physics rails coincide with the playing-area edges). ICF frame
 * width is 6.35–7.62 cm. (APPROX for rendering.)
 */
export const FRAME_WIDTH = 0.07; // m

/**
 * Thickness of the collision rails placed just outside each playing-area edge.
 * Their inner face coincides with the playing-area boundary. Must exceed the
 * per-step displacement of the fastest piece to prevent tunnelling; 20 mm is
 * far larger than the ~11 mm worst-case step at 600 Hz. (APPROX.)
 */
export const RAIL_THICKNESS = 0.02; // m

// ---------------------------------------------------------------------------
// POCKETS
// ---------------------------------------------------------------------------

/**
 * Pocket (corner hole) diameter. ICF: the pocket must comfortably pass a coin;
 * standard boards use ~4.45–4.5 cm. We use 4.5 cm. A piece is pocketed when its
 * CENTRE passes within POCKET_CAPTURE_RADIUS of a pocket centre.
 */
export const POCKET_DIAMETER = 0.045; // m
export const POCKET_RADIUS = POCKET_DIAMETER / 2; // m

// POCKET_CAPTURE_RADIUS is defined in the COINS section below, because it is
// derived from the coin radius. See the note there.

/**
 * Pocket centres — one at each corner of the playing area. Order defines the
 * canonical pocket IDs (0..3) recorded in results.
 *   0: bottom-left   (near player, left)
 *   1: bottom-right  (near player, right)
 *   2: top-right     (far, right)
 *   3: top-left      (far, left)
 */
export const POCKET_CENTERS: ReadonlyArray<{ id: number; x: number; y: number }> = [
  { id: 0, x: 0, y: 0 },
  { id: 1, x: PLAY_AREA_SIZE, y: 0 },
  { id: 2, x: PLAY_AREA_SIZE, y: PLAY_AREA_SIZE },
  { id: 3, x: 0, y: PLAY_AREA_SIZE },
];

// ---------------------------------------------------------------------------
// BASELINE (striker placement line for the break)
// ---------------------------------------------------------------------------

/**
 * Distance from the player's edge (y = 0) to the line on which the striker is
 * placed, measured to the striker CENTRE. On a real board the striker rests in
 * the base-line channel a few centimetres in from the frame. (APPROX ~3 in.)
 */
export const BASELINE_DISTANCE_FROM_EDGE = 0.0762; // m

/**
 * Horizontal clearance from each side edge to the ends of the base line. The
 * striker centre may travel only between these ends (the base-line red circles
 * sit near the side pockets). Set so the base line spans 47 cm between the two
 * base circles (marking "D" on the ICF board diagram): (74 - 47)/2 = 13.5 cm.
 */
export const BASELINE_END_MARGIN = 0.135; // m

/** World-frame y of the striker centre while on the baseline. */
export const BASELINE_Y = BASELINE_DISTANCE_FROM_EDGE;

/** Inclusive world-frame x-range of the striker centre on the baseline. */
export const BASELINE_X_MIN = BASELINE_END_MARGIN;
export const BASELINE_X_MAX = PLAY_AREA_SIZE - BASELINE_END_MARGIN;

// ---------------------------------------------------------------------------
// CENTRE CIRCLE (coin arrangement region)
// ---------------------------------------------------------------------------

/** Centre of the board / centre of the coin pack. */
export const BOARD_CENTER = {
  x: PLAY_AREA_SIZE / 2,
  y: PLAY_AREA_SIZE / 2,
};

/**
 * Diameter of the large central decorative circle inside which the 19 pieces
 * are arranged (marking "L", 17 cm). Rendering only; the pack geometry is
 * derived from coin size (hexagonal close packing), not from this circle.
 */
export const CENTER_CIRCLE_DIAMETER = 0.17; // m  (L)

/** Small central circle at the exact centre (marking "K", 3.18 cm dia). */
export const CENTER_SMALL_CIRCLE_DIAMETER = 0.0318; // m  (K)

// ---------------------------------------------------------------------------
// BOARD SURFACE MARKINGS (decorative, but official — used only for rendering)
// ---------------------------------------------------------------------------
//
// These reproduce the printed markings of a standard ICF board. They do NOT
// affect the physics; they are kept here because they are official measured
// dimensions and belong with the other board constants. Letters refer to the
// ICF board diagram.

/** Base line span between the two base circles (marking "D", 47 cm). */
export const BASE_LINE_LENGTH = 0.47; // m  (D)

/** Straight (double-line) portion of the base line (marking "I", 26.70 cm). */
export const BASE_LINE_STRAIGHT_LENGTH = 0.267; // m  (I)

/** Gap between the two parallel lines of the base line (marking "N", 1.27 cm). */
export const BASE_LINE_GAP = 0.0127; // m  (N)

/** Diameter of the red base circles at the base-line ends (marking "G", 3.18 cm). */
export const BASE_CIRCLE_DIAMETER = 0.0318; // m  (G)

/** Length of the diagonal aim arrows at the base-line ends (marking "F", 10.15 cm). */
export const DIAGONAL_ARROW_LENGTH = 0.1015; // m  (F)

/** Length of the short diagonal line across each corner (marking "J", 5 cm). */
export const CORNER_DIAGONAL_LENGTH = 0.05; // m  (J)

/** Outer diameter of the crescent loop next to each pocket (marking "M", 6.35 cm). */
export const POCKET_ARC_OUTER_DIAMETER = 0.0635; // m  (M)

/** Inner diameter of the crescent loop next to each pocket (marking "H", 2.45 cm). */
export const POCKET_ARC_INNER_DIAMETER = 0.0245; // m  (H)

/** Thickness of the printed frame/border lines (marking "E", 0.50–0.65 cm). */
export const FRAME_LINE_THICKNESS = 0.006; // m  (E)

// ---------------------------------------------------------------------------
// COINS (carrom men) & QUEEN
// ---------------------------------------------------------------------------

/**
 * Coin (carrom man) diameter. ICF: 3.02–3.18 cm. We use 3.18 cm (upper bound,
 * the most common commercial size).
 */
export const COIN_DIAMETER = 0.0318; // m
export const COIN_RADIUS = COIN_DIAMETER / 2;

/**
 * Radius (from the corner) within which a piece CENTRE is considered pocketed.
 *
 * A physical pocket hole cannot sit centred on the corner apex (half of it
 * would fall outside the frame); on a real board the round hole sits tangent to
 * both rails, so a coin drops once it has moved far enough into the corner to
 * overlap the hole. We fold that into a single corner-centred capture disc of
 * radius (pocket radius + coin radius): a piece is captured when it has entered
 * the corner far enough for its edge to reach a pocket-sized hole.
 *
 * IMPORTANT: the corner rails are cut back by EXACTLY this radius (see the rail
 * geometry in the physics layer), so the capture disc exactly fills the pocket
 * mouth. Any piece that leaves the rails at a corner is therefore within the
 * capture radius and is removed before it can escape the board — the model is
 * both escape-proof and deterministic. (Tunable.)
 *
 * (Declared here, in the COINS section, because it depends on COIN_RADIUS; it
 * belongs conceptually with the POCKETS section above.)
 */
export const POCKET_CAPTURE_RADIUS = POCKET_RADIUS + COIN_RADIUS; // m

/** Coin thickness. ICF 7–9 mm. Used for mass/inertia reference only (2-D sim). */
export const COIN_THICKNESS = 0.008; // m

/** Coin mass. ICF ~5.0–5.5 g. We use 5.5 g. */
export const COIN_MASS = 0.0055; // kg

/** The queen shares the carrom-man dimensions and mass, per ICF. */
export const QUEEN_DIAMETER = COIN_DIAMETER;
export const QUEEN_RADIUS = COIN_RADIUS;
export const QUEEN_THICKNESS = COIN_THICKNESS;
export const QUEEN_MASS = COIN_MASS;

// ---------------------------------------------------------------------------
// STRIKER
// ---------------------------------------------------------------------------

/** Striker diameter. ICF maximum 4.13 cm. */
export const STRIKER_DIAMETER = 0.0413; // m
export const STRIKER_RADIUS = STRIKER_DIAMETER / 2;

/** Striker thickness. (APPROX ~9 mm.) */
export const STRIKER_THICKNESS = 0.009; // m

/** Striker mass. ICF maximum 15 g. */
export const STRIKER_MASS = 0.015; // kg

// ---------------------------------------------------------------------------
// MATERIAL PROPERTIES (collision response)
// ---------------------------------------------------------------------------
//
// NOTE ON MATTER.JS COMBINATION RULES (verified against matter-js 0.20 source,
// Pair.update):
//   - pair restitution = MAX(a.restitution, b.restitution)
//   - pair friction    = MIN(a.friction, b.friction)   (tangential contact)
//   - pair frictionStatic = MAX(a, b)
// Because restitution uses MAX, a coin-vs-wall collision uses whichever of the
// two is larger. Values below are chosen with that rule in mind; the effective
// restitution for each collision type is documented at RESTITUTION_* below.

/**
 * Coefficient of restitution for a coin/striker (acrylic-like) piece. Measured
 * COR for carrom pieces is roughly 0.6–0.8; 0.7 gives a lively but not perfectly
 * elastic break. This is the effective coin-coin and coin-striker restitution.
 * (Tunable — the second most important calibration knob after board friction.)
 */
export const PIECE_RESTITUTION = 0.7;

/**
 * Wall (frame cushion) restitution. Effective coin-wall restitution is
 * MAX(PIECE_RESTITUTION, WALL_RESTITUTION) = 0.6 given the values below, so the
 * cushions are treated as equally lively. (Tunable; raise above PIECE_RESTITUTION
 * to make cushions livelier than piece-piece impacts.)
 */
export const WALL_RESTITUTION = 0.5;

/** Tangential (surface) contact friction between touching pieces. Smooth ⇒ low. */
export const PIECE_CONTACT_FRICTION = 0.1;
export const PIECE_CONTACT_FRICTION_STATIC = 0.2;

/** Tangential contact friction of the rails. */
export const WALL_CONTACT_FRICTION = 0.1;

// ---------------------------------------------------------------------------
// BOARD SURFACE RESISTANCE (custom top-down friction model)
// ---------------------------------------------------------------------------
//
// Matter.js models only body-vs-body contact friction. The dominant force that
// brings a sliding coin to rest on a carrom board is friction against the BOARD
// SURFACE itself, which is not a collision. We model it explicitly in
// src/physics/friction.ts as, per fixed step and per moving piece:
//
//   1. Coulomb (kinetic) sliding friction  -> constant deceleration  mu_k * g
//   2. Rolling resistance                   -> constant deceleration  c_rr * g
//   3. Viscous linear damping               -> velocity-proportional decay
//   4. Angular (spin) damping               -> angular-velocity decay
//
// (1)+(2) give the physically correct near-constant deceleration of a coin
// gliding on a powdered board (it stops crisply rather than asymptotically).
// (3)+(4) are small stabilising terms. The friction coefficient is the single
// most important calibration knob for a research study and is intentionally a
// lone constant here. Real, boric-powdered boards are quite slippery.

export const GRAVITY = 9.81; // m/s^2

/**
 * Kinetic (sliding) friction coefficient between piece and board. THE single
 * most important calibration knob for a break study. Real boards dusted with
 * boric powder are quite slippery (coins glide well over a board length); a
 * moderate 0.10 is used here. (Tunable.)
 */
export const BOARD_KINETIC_FRICTION = 0.1;

/** Rolling-resistance coefficient (adds a small constant deceleration). (Tunable.) */
export const BOARD_ROLLING_RESISTANCE = 0.01;

/**
 * Viscous (velocity-proportional) linear damping, as a fraction of speed
 * removed per second. Real board resistance is Coulomb-dominated, so this is
 * left at 0 by default; it is kept as a tunable knob for experimentation.
 */
export const LINEAR_DAMPING_PER_SECOND = 0.0;

/** Angular (spin) damping, as a fraction of spin removed per second. (Tunable.) */
export const ANGULAR_DAMPING_PER_SECOND = 3.0;

// ---------------------------------------------------------------------------
// LAUNCH CONTROLS
// ---------------------------------------------------------------------------

/** Force presets → striker launch speed (m/s). Exactly three, per spec. (Tunable.) */
export const FORCE_PRESETS = {
  Light: 1.8,
  Medium: 3.0,
  Heavy: 4.5,
} as const;

export type ForcePreset = keyof typeof FORCE_PRESETS;
export const FORCE_PRESET_NAMES: ForcePreset[] = ["Light", "Medium", "Heavy"];

/** Aim angle limits relative to forward (+y). Slider range, per spec. */
export const AIM_ANGLE_MIN_DEG = -45;
export const AIM_ANGLE_MAX_DEG = 45;

// ---------------------------------------------------------------------------
// SIMULATION / DETERMINISM PARAMETERS
// ---------------------------------------------------------------------------

/**
 * Fixed physics timestep. The simulation ALWAYS advances by exactly this delta;
 * this (plus the absence of any RNG) is what makes runs bit-for-bit reproducible.
 * 600 Hz keeps per-step displacement well under a coin radius even for the
 * fastest striker (Heavy 4.5 m/s → 7.5 mm/step vs 15.9 mm radius), preventing
 * tunnelling without continuous collision detection.
 */
export const PHYSICS_HZ = 600;
export const FIXED_DT = 1 / PHYSICS_HZ; // s
export const FIXED_DT_MS = 1000 / PHYSICS_HZ; // ms (passed to Engine.update)

/** A body slower than this is considered momentarily at rest. */
export const REST_SPEED_THRESHOLD = 0.02; // m/s

/** All bodies must stay below the rest threshold for this long to end the sim. */
export const REST_DURATION = 0.3; // s

/** Hard safety cap on simulated time, in case something never settles. */
export const MAX_SIM_TIME = 25; // s

// ---------------------------------------------------------------------------
// INITIAL PACK ARRANGEMENT
// ---------------------------------------------------------------------------

/**
 * Clearance between neighbouring pieces in the initial pack. Officially the
 * pieces touch (gap = 0); a tiny positive gap avoids initial-overlap jitter in
 * the constraint solver. (APPROX, sub-millimetre.)
 */
export const PACK_GAP = 0.0002; // m

/** Counts of each colour, per the official break setup. */
export const NUM_WHITE = 9;
export const NUM_BLACK = 9;
