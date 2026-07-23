/**
 * Canvas renderer for the board.
 *
 * This is intentionally simple (flat top-down, plain circles) — visual quality
 * is explicitly not a goal. It is used only to show the initial configuration
 * and the final configuration. It draws from a plain `PieceState[]` snapshot and
 * knows nothing about Matter.js.
 *
 * Besides the pieces it draws the standard ICF board markings (base lines on all
 * four sides with their red circles and arrows, corner crescents, and the centre
 * circles) and, optionally, an AIM VECTOR from the striker showing exactly how
 * the launch-angle control maps to a launch direction relative to "forward".
 *
 * Coordinate mapping: world metres → canvas pixels, flipping y so that world
 * +y (forward, away from the breaking player) is UP on screen and the player's
 * baseline sits along the bottom edge.
 */

import {
  PLAY_AREA_SIZE,
  POCKET_RADIUS,
  POCKET_CENTERS,
  POCKET_CAPTURE_RADIUS,
  BASELINE_Y,
  CENTER_CIRCLE_DIAMETER,
  CENTER_SMALL_CIRCLE_DIAMETER,
  BOARD_CENTER,
  BASE_LINE_LENGTH,
  BASE_LINE_STRAIGHT_LENGTH,
  BASE_LINE_GAP,
  BASE_CIRCLE_DIAMETER,
  DIAGONAL_ARROW_LENGTH,
  POCKET_ARC_OUTER_DIAMETER,
  POCKET_ARC_INNER_DIAMETER,
} from "../constants/carrom.ts";
import type { PieceState } from "../simulation/types.ts";

/** Optional aim overlay: origin (world m) and launch angle (deg from forward). */
export interface AimIndicator {
  x: number;
  y: number;
  angleDeg: number;
}

// Rendering-only palette (not physical constants).
const COLORS = {
  frame: "#7a4a1e",
  frameEdge: "#5a3514",
  surface: "#e8c98f",
  line: "#9a7b46",
  centerLine: "#8a6a38",
  pocket: "#1c130a",
  pocketRing: "#3a2a16",
  baseCircle: "#c0272d",
  white: "#f4efe2",
  whiteEdge: "#b8ac8e",
  black: "#26262a",
  blackEdge: "#050506",
  queen: "#c0272d",
  queenEdge: "#7d1418",
  striker: "#2f6fd6",
  strikerEdge: "#1c4a97",
  pieceShadow: "rgba(0,0,0,0.25)",
  aim: "#f5a623",
  aimForward: "rgba(40,40,40,0.55)",
} as const;

export interface Transform {
  scale: number;
  marginPx: number;
  toCanvasX(xM: number): number;
  toCanvasY(yM: number): number;
  len(m: number): number;
}

/** Build the world→canvas transform for a square canvas of `size` px. */
export function makeTransform(size: number, marginFraction = 0.06): Transform {
  const marginPx = size * marginFraction;
  const playPx = size - 2 * marginPx;
  const scale = playPx / PLAY_AREA_SIZE;
  return {
    scale,
    marginPx,
    toCanvasX: (xM: number) => marginPx + xM * scale,
    toCanvasY: (yM: number) => marginPx + (PLAY_AREA_SIZE - yM) * scale,
    len: (m: number) => m * scale,
  };
}

/**
 * Draw the complete board and all pieces onto `ctx`. `size` is the canvas edge
 * length in pixels (square). Pocketed pieces are not drawn. If `aim` is given,
 * the launch direction vector is overlaid on top of everything.
 */
export function renderBoard(
  ctx: CanvasRenderingContext2D,
  size: number,
  pieces: PieceState[],
  aim?: AimIndicator,
): void {
  const t = makeTransform(size);

  drawFrameAndSurface(ctx, size, t);
  drawSideMarkingsAllSides(ctx, t);
  drawCornerCrescents(ctx, t);
  drawCenterCircles(ctx, t);
  drawPockets(ctx, t);

  for (const p of pieces) {
    if (!p.pocketed) drawPiece(ctx, t, p);
  }

  if (aim) drawAimVector(ctx, t, aim);
}

function drawFrameAndSurface(ctx: CanvasRenderingContext2D, size: number, t: Transform): void {
  ctx.fillStyle = COLORS.frame;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = COLORS.frameEdge;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  const x0 = t.toCanvasX(0);
  const y0 = t.toCanvasY(PLAY_AREA_SIZE);
  const side = t.len(PLAY_AREA_SIZE);
  ctx.fillStyle = COLORS.surface;
  ctx.fillRect(x0, y0, side, side);
  ctx.strokeStyle = COLORS.frameEdge;
  ctx.lineWidth = 3;
  ctx.strokeRect(x0, y0, side, side);
  // Inner border line (marking "E").
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 1.5;
  const inset = t.len(0.01);
  ctx.strokeRect(x0 + inset, y0 + inset, side - 2 * inset, side - 2 * inset);
}

/**
 * Draw the base-line markings for all four sides by rotating the "bottom" side
 * about the board centre in 90° steps. Each side gets: the double base line,
 * a red base circle at each end, arrowheads, and the two diagonal aim arrows
 * that fan in toward the centre (these cross at the corners, as on a real board).
 */
function drawSideMarkingsAllSides(ctx: CanvasRenderingContext2D, t: Transform): void {
  forEachOrientation(ctx, t, () => drawBottomSideMarkings(ctx, t));
}

function drawBottomSideMarkings(ctx: CanvasRenderingContext2D, t: Transform): void {
  const y = BASELINE_Y;
  const half = BASE_LINE_LENGTH / 2;
  const xL = BOARD_CENTER.x - half;
  const xR = BOARD_CENTER.x + half;
  const halfStraight = BASE_LINE_STRAIGHT_LENGTH / 2;
  const xSL = BOARD_CENTER.x - halfStraight;
  const xSR = BOARD_CENTER.x + halfStraight;
  const gapPx = t.len(BASE_LINE_GAP) / 2;
  const yc = t.toCanvasY(y);

  // Double base line (two parallel lines) across the full span.
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 2;
  for (const dy of [-gapPx, gapPx]) {
    ctx.beginPath();
    ctx.moveTo(t.toCanvasX(xL), yc + dy);
    ctx.lineTo(t.toCanvasX(xR), yc + dy);
    ctx.stroke();
  }

  // Arrowheads at the ends of the straight portion, pointing outward.
  drawArrowhead(ctx, t.toCanvasX(xSL), yc, Math.PI, t.len(0.012));
  drawArrowhead(ctx, t.toCanvasX(xSR), yc, 0, t.len(0.012));

  // Red base circles at both ends.
  ctx.fillStyle = COLORS.baseCircle;
  for (const x of [xL, xR]) {
    ctx.beginPath();
    ctx.arc(t.toCanvasX(x), yc, t.len(BASE_CIRCLE_DIAMETER / 2), 0, Math.PI * 2);
    ctx.fill();
  }

  // Diagonal aim arrows from each base circle toward the board centre.
  for (const x of [xL, xR]) {
    drawDiagonalArrow(ctx, t, x, y);
  }
}

function drawDiagonalArrow(ctx: CanvasRenderingContext2D, t: Transform, x: number, y: number): void {
  const dx = BOARD_CENTER.x - x;
  const dy = BOARD_CENTER.y - y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const ex = x + ux * DIAGONAL_ARROW_LENGTH;
  const ey = y + uy * DIAGONAL_ARROW_LENGTH;

  const sxPx = t.toCanvasX(x);
  const syPx = t.toCanvasY(y);
  const exPx = t.toCanvasX(ex);
  const eyPx = t.toCanvasY(ey);

  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sxPx, syPx);
  ctx.lineTo(exPx, eyPx);
  ctx.stroke();

  const angle = Math.atan2(eyPx - syPx, exPx - sxPx);
  drawArrowhead(ctx, exPx, eyPx, angle, t.len(0.012));
}

/** A crescent (double arc) hook next to each corner pocket, as on the board. */
function drawCornerCrescents(ctx: CanvasRenderingContext2D, t: Transform): void {
  forEachOrientation(ctx, t, () => {
    // Crescent for the bottom-LEFT pocket (corner 0); rotation covers the rest.
    const pocket = POCKET_CENTERS[0];
    // Centre the crescent a little in along the diagonal from the pocket.
    const off = 0.055;
    const cx = t.toCanvasX(pocket.x + off);
    const cy = t.toCanvasY(pocket.y + off);
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1.5;
    // Open toward the pocket (i.e. toward lower-left in world = toward corner).
    const start = Math.PI * 0.15;
    const end = Math.PI * 1.15;
    for (const dia of [POCKET_ARC_OUTER_DIAMETER, POCKET_ARC_INNER_DIAMETER]) {
      ctx.beginPath();
      ctx.arc(cx, cy, t.len(dia / 2), start, end);
      ctx.stroke();
    }
  });
}

function drawCenterCircles(ctx: CanvasRenderingContext2D, t: Transform): void {
  const cx = t.toCanvasX(BOARD_CENTER.x);
  const cy = t.toCanvasY(BOARD_CENTER.y);

  ctx.strokeStyle = COLORS.centerLine;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, t.len(CENTER_CIRCLE_DIAMETER / 2), 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, t.len(CENTER_SMALL_CIRCLE_DIAMETER / 2), 0, Math.PI * 2);
  ctx.stroke();
}

function drawPockets(ctx: CanvasRenderingContext2D, t: Transform): void {
  for (const pocket of POCKET_CENTERS) {
    const cx = t.toCanvasX(pocket.x);
    const cy = t.toCanvasY(pocket.y);

    // Faint capture region (research aid): shows the effective pocket size.
    ctx.fillStyle = COLORS.pocketRing;
    ctx.beginPath();
    ctx.arc(cx, cy, t.len(POCKET_CAPTURE_RADIUS), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.pocket;
    ctx.beginPath();
    ctx.arc(cx, cy, t.len(POCKET_RADIUS), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPiece(ctx: CanvasRenderingContext2D, t: Transform, p: PieceState): void {
  const cx = t.toCanvasX(p.x);
  const cy = t.toCanvasY(p.y);
  const r = t.len(p.radius);

  ctx.fillStyle = COLORS.pieceShadow;
  ctx.beginPath();
  ctx.arc(cx + r * 0.12, cy + r * 0.12, r, 0, Math.PI * 2);
  ctx.fill();

  const { fill, edge } = pieceStyle(p.kind);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.stroke();
}

/**
 * Overlay the launch direction. Draws the "forward" reference (straight ahead,
 * +y), the actual launch vector rotated by the aim angle, an arc between them,
 * and the angle label — making it visually explicit that the launch direction
 * is `forward` rotated by the chosen angle.
 */
function drawAimVector(ctx: CanvasRenderingContext2D, t: Transform, aim: AimIndicator): void {
  const ox = t.toCanvasX(aim.x);
  const oy = t.toCanvasY(aim.y);
  const theta = (aim.angleDeg * Math.PI) / 180;

  const forwardLen = t.len(0.15);
  const vecLen = t.len(0.22);

  // Forward reference (straight up on screen = world +y), dashed.
  ctx.strokeStyle = COLORS.aimForward;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox, oy - forwardLen);
  ctx.stroke();
  ctx.setLineDash([]);

  // Launch vector. World dir = (sinθ, cosθ); canvas dir = (sinθ, -cosθ).
  const ex = ox + Math.sin(theta) * vecLen;
  const ey = oy - Math.cos(theta) * vecLen;
  ctx.strokeStyle = COLORS.aim;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  drawArrowhead(ctx, ex, ey, Math.atan2(ey - oy, ex - ox), t.len(0.02), COLORS.aim);

  // Angle arc from forward (canvas -90°) to the launch direction.
  const arcR = t.len(0.06);
  const forwardAng = -Math.PI / 2;
  const launchAng = Math.atan2(ey - oy, ex - ox);
  ctx.strokeStyle = COLORS.aim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox, oy, arcR, Math.min(forwardAng, launchAng), Math.max(forwardAng, launchAng));
  ctx.stroke();

  // Angle label near the arc mid-angle.
  const midAng = (forwardAng + launchAng) / 2;
  const labelR = arcR + t.len(0.03);
  const sign = aim.angleDeg > 0 ? "+" : "";
  ctx.fillStyle = COLORS.aim;
  ctx.font = `bold ${Math.round(t.len(0.028))}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${sign}${aim.angleDeg.toFixed(0)}°`, ox + Math.cos(midAng) * labelR, oy + Math.sin(midAng) * labelR);
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
}

function pieceStyle(kind: PieceState["kind"]): { fill: string; edge: string } {
  switch (kind) {
    case "white":
      return { fill: COLORS.white, edge: COLORS.whiteEdge };
    case "black":
      return { fill: COLORS.black, edge: COLORS.blackEdge };
    case "queen":
      return { fill: COLORS.queen, edge: COLORS.queenEdge };
    case "striker":
      return { fill: COLORS.striker, edge: COLORS.strikerEdge };
  }
}

/** Run `draw` four times, rotated 90° about the board centre each time. */
function forEachOrientation(
  ctx: CanvasRenderingContext2D,
  t: Transform,
  draw: () => void,
): void {
  const cx = t.toCanvasX(BOARD_CENTER.x);
  const cy = t.toCanvasY(BOARD_CENTER.y);
  for (let s = 0; s < 4; s++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((s * Math.PI) / 2);
    ctx.translate(-cx, -cy);
    draw();
    ctx.restore();
  }
}

/** Filled triangular arrowhead with its tip at (x,y), pointing along `angle`. */
function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string = COLORS.line,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * Math.cos(angle - 0.4), y - size * Math.sin(angle - 0.4));
  ctx.lineTo(x - size * Math.cos(angle + 0.4), y - size * Math.sin(angle + 0.4));
  ctx.closePath();
  ctx.fill();
}

/**
 * Render the given pieces (and optional aim overlay) to a fresh offscreen
 * canvas. Used by the exporter to produce board.png at an arbitrary resolution.
 */
export function renderToCanvas(
  size: number,
  pieces: PieceState[],
  aim?: AimIndicator,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable");
  renderBoard(ctx, size, pieces, aim);
  return canvas;
}
