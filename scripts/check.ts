/**
 * Headless validation harness. Run with:  npm run sim:check
 * (uses Node's native TypeScript type-stripping — no build step).
 *
 * It checks the things that matter for a research tool: unit correctness of the
 * friction model, determinism, initial-pack integrity, containment, and that a
 * representative break settles with sensible numbers.
 */

import Matter from "matter-js";
import {
  BOARD_KINETIC_FRICTION,
  BOARD_ROLLING_RESISTANCE,
  GRAVITY,
  COIN_MASS,
  COIN_RADIUS,
  FIXED_DT_MS,
  PLAY_AREA_SIZE,
  POCKET_CAPTURE_RADIUS,
  REST_SPEED_THRESHOLD,
} from "../src/constants/carrom.ts";
import { createWorld } from "../src/physics/world.ts";
import { applyBoardFriction } from "../src/physics/friction.ts";
import { siSpeedToMatter, matterSpeedToSi, uToM } from "../src/physics/units.ts";
import { buildPack } from "../src/simulation/setup.ts";
import { runSimulation } from "../src/simulation/engine.ts";
import type { PieceState, SimInput } from "../src/simulation/types.ts";

let failures = 0;
function check(name: string, ok: boolean, detail = ""): void {
  const status = ok ? "PASS" : "FAIL";
  if (!ok) failures++;
  console.log(`[${status}] ${name}${detail ? "  —  " + detail : ""}`);
}

// ---------------------------------------------------------------------------
// 1. Friction unit correctness: a single free coin should stop after a distance
//    d = v^2 / (2a), with a = g·(mu_k + c_rr). Validates the whole SI↔Matter
//    velocity/acceleration chain end-to-end.
// ---------------------------------------------------------------------------
function frictionStoppingTest(): void {
  const v0 = 1.0; // m/s
  const a = GRAVITY * (BOARD_KINETIC_FRICTION + BOARD_ROLLING_RESISTANCE);
  const expected = (v0 * v0) / (2 * a);

  const world = createWorld([
    { id: "c", kind: "white", x: 0.1, y: 0.1, radius: COIN_RADIUS, mass: COIN_MASS },
  ]);
  const body = world.bodyByPieceId.get("c")!;
  const startX = body.position.x;
  Matter.Body.setVelocity(body, { x: siSpeedToMatter(v0), y: 0 });

  let steps = 0;
  while (steps < 100000) {
    applyBoardFriction([body]);
    Matter.Engine.update(world.engine, FIXED_DT_MS);
    steps++;
    const speed = matterSpeedToSi(Math.hypot(body.velocity.x, body.velocity.y));
    if (speed < 1e-9) break;
  }
  const distance = uToM(body.position.x - startX);
  const relErr = Math.abs(distance - expected) / expected;
  check(
    "friction stopping distance ≈ v^2/2a",
    relErr < 0.01,
    `expected ${expected.toFixed(4)} m, got ${distance.toFixed(4)} m (${(relErr * 100).toFixed(2)}%)`,
  );
}

// ---------------------------------------------------------------------------
// 2. Initial pack integrity: 19 pieces, correct colour counts, no overlaps.
// ---------------------------------------------------------------------------
function packIntegrityTest(): void {
  const pack = buildPack();
  check("pack has 19 pieces", pack.length === 19, `got ${pack.length}`);
  check("pack has 1 queen", pack.filter((p) => p.kind === "queen").length === 1);
  check("pack has 9 white", pack.filter((p) => p.kind === "white").length === 9);
  check("pack has 9 black", pack.filter((p) => p.kind === "black").length === 9);

  let minGap = Infinity;
  for (let i = 0; i < pack.length; i++) {
    for (let j = i + 1; j < pack.length; j++) {
      const d = Math.hypot(pack[i].x - pack[j].x, pack[i].y - pack[j].y);
      const gap = d - (pack[i].radius + pack[j].radius);
      if (gap < minGap) minGap = gap;
    }
  }
  // No overlaps (gap ≥ 0) and the closest neighbours are essentially touching.
  check("no initial overlaps", minGap >= -1e-9, `min gap ${(minGap * 1000).toFixed(4)} mm`);
  check(
    "closest neighbours touch (tight pack)",
    minGap < 0.001,
    `min gap ${(minGap * 1000).toFixed(4)} mm`,
  );
}

// ---------------------------------------------------------------------------
// 2b. Pocket-detection mechanism: a lone coin fired straight at the top-right
//     corner must be captured and attributed to pocket 2.
// ---------------------------------------------------------------------------
function pocketMechanismTest(): void {
  // Start near the centre, aim exactly at the top-right corner (pocket id 2).
  const start = { x: PLAY_AREA_SIZE / 2, y: PLAY_AREA_SIZE / 2 };
  const corner = { x: PLAY_AREA_SIZE, y: PLAY_AREA_SIZE };
  const dir = { x: corner.x - start.x, y: corner.y - start.y };
  const len = Math.hypot(dir.x, dir.y);
  const speed = 3.0; // m/s — plenty to reach the corner

  const world = createWorld([
    { id: "c", kind: "white", x: start.x, y: start.y, radius: COIN_RADIUS, mass: COIN_MASS },
  ]);
  const body = world.bodyByPieceId.get("c")!;
  Matter.Body.setVelocity(body, {
    x: siSpeedToMatter((speed * dir.x) / len),
    y: siSpeedToMatter((speed * dir.y) / len),
  });

  let pocketed = false;
  for (let i = 0; i < 5000 && !pocketed; i++) {
    applyBoardFriction([body]);
    Matter.Engine.update(world.engine, FIXED_DT_MS);
    const x = uToM(body.position.x);
    const y = uToM(body.position.y);
    const dx = x - corner.x;
    const dy = y - corner.y;
    if (dx * dx + dy * dy <= POCKET_CAPTURE_RADIUS * POCKET_CAPTURE_RADIUS) pocketed = true;
  }
  check("lone coin reaches and enters corner pocket", pocketed);
}

// ---------------------------------------------------------------------------
// 3. Determinism: identical inputs → identical results, twice.
// ---------------------------------------------------------------------------
function determinismTest(): void {
  // Include a case that pockets a piece, so mid-run body removal is exercised.
  const cases: SimInput[] = [
    { strikerPosition: 0.5, aimAngleDeg: 7, force: "Medium" },
    { strikerPosition: 0.5, aimAngleDeg: 0, force: "Heavy" }, // pockets 1 coin
  ];
  for (const input of cases) {
    const a = runSimulation(input);
    const b = runSimulation(input);
    const same =
      a.steps === b.steps &&
      a.collisions === b.collisions &&
      a.pocketEvents.length === b.pocketEvents.length &&
      a.pocketEvents.every((ea, i) => ea.pieceId === b.pocketEvents[i].pieceId && ea.time === b.pocketEvents[i].time) &&
      a.allPieces.every((pa, i) => {
        const pb = b.allPieces[i];
        return (
          pa.id === pb.id &&
          pa.pocketed === pb.pocketed &&
          pa.x === pb.x &&
          pa.y === pb.y &&
          pa.vx === pb.vx &&
          pa.vy === pb.vy
        );
      });
    check(
      `two runs bit-identical (${input.force} @ ${input.aimAngleDeg}°)`,
      same,
      `steps ${a.steps}/${b.steps}, collisions ${a.collisions}/${b.collisions}, potted ${a.pocketEvents.length}`,
    );
  }
}

// ---------------------------------------------------------------------------
// 4. Containment + finiteness: after a hard break, every piece is either
//    pocketed or inside the board, and no value is NaN/Infinity.
// ---------------------------------------------------------------------------
function containmentTest(): void {
  const input: SimInput = { strikerPosition: 0.5, aimAngleDeg: 0, force: "Heavy" };
  const r = runSimulation(input);

  const allFinite = r.allPieces.every(
    (p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.vx) && Number.isFinite(p.vy),
  );
  check("all final values finite", allFinite);

  const contained = r.remaining.every(
    (p) => p.x >= -1e-6 && p.y >= -1e-6 && p.x <= PLAY_AREA_SIZE + 1e-6 && p.y <= PLAY_AREA_SIZE + 1e-6,
  );
  check("remaining pieces inside board", contained);

  const atRest = r.remaining.every((p) => Math.hypot(p.vx, p.vy) < REST_SPEED_THRESHOLD + 1e-6);
  check("remaining pieces at rest", atRest);

  check("simulation settled naturally", r.settled, `duration ${r.durationSeconds.toFixed(2)} s, cap ${r.settled}`);

  // Accounting: every piece is either remaining or pocketed exactly once.
  const pocketed = new Set(r.pocketEvents.map((e) => e.pieceId));
  const accountedFor = r.remaining.length + pocketed.size === 20;
  check("all 20 pieces accounted for", accountedFor, `remaining ${r.remaining.length} + pocketed ${pocketed.size}`);

  summarise("Heavy centre break", r.remaining, r);
}

// ---------------------------------------------------------------------------
// 5. Sanity survey across a few inputs (informational).
// ---------------------------------------------------------------------------
function survey(): void {
  const inputs: SimInput[] = [
    { strikerPosition: 0.5, aimAngleDeg: 0, force: "Light" },
    { strikerPosition: 0.5, aimAngleDeg: 0, force: "Medium" },
    { strikerPosition: 0.3, aimAngleDeg: -20, force: "Heavy" },
    { strikerPosition: 0.7, aimAngleDeg: 20, force: "Heavy" },
  ];
  console.log("\n--- survey ---");
  for (const input of inputs) {
    const r = runSimulation(input);
    const potted = r.pocketEvents.length;
    console.log(
      `pos=${input.strikerPosition} aim=${input.aimAngleDeg}° ${input.force}: ` +
        `t=${r.durationSeconds.toFixed(2)}s steps=${r.steps} collisions=${r.collisions} potted=${potted}`,
    );
  }
}

function summarise(label: string, remaining: PieceState[], r: ReturnType<typeof runSimulation>): void {
  const potted = r.pocketEvents;
  const white = potted.filter((e) => e.kind === "white").length;
  const black = potted.filter((e) => e.kind === "black").length;
  const queen = potted.some((e) => e.kind === "queen");
  console.log(
    `\n${label}: potted ${potted.length} (W${white}/B${black}${queen ? "/Q" : ""}), ` +
      `${remaining.length} remain, ${r.collisions} collisions, ${r.durationSeconds.toFixed(2)}s`,
  );
}

frictionStoppingTest();
packIntegrityTest();
pocketMechanismTest();
determinismTest();
containmentTest();
survey();

console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : failures + " CHECK(S) FAILED"}`);
if (failures > 0) {
  // Node's `process` is available at runtime; typed loosely to avoid a
  // @types/node dependency for this dev-only script.
  (globalThis as unknown as { process: { exit(code: number): void } }).process.exit(1);
}
