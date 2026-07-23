# Carrom Opening-Break Simulator

A deterministic, locally-runnable research tool for studying **opening-break
strategies** in international-standard carrom. It models only the break: the
striker is released, the physics runs headlessly to completion, and the final
resting state plus structured outcome data are produced. There is no gameplay
after the break.

The priorities are, in order: **physical accuracy, reproducibility, and
structured data collection** — not graphics or gameplay.

## Quick start

```bash
npm install
npm run dev
```

Then open the URL Vite prints (default http://localhost:5173).

Other scripts:

```bash
npm run sim:check   # headless physics + determinism validation (no build step)
npm run typecheck   # tsc --noEmit
npm run build       # type-check + production bundle into dist/
```

`npm run sim:check` runs a self-contained validation harness (Node's native
TypeScript type-stripping, no compile step) that verifies the friction unit
chain, pocket detection, initial-pack integrity, containment, and bit-for-bit
determinism.

## How it works

1. **Set up the break** with three controls: striker position along the
   baseline, aim direction (−45°…+45° from forward), and one of three force
   presets (Light / Medium / Heavy).
2. **Simulate.** The entire break is integrated headlessly with a fixed
   timestep, as fast as possible — no frame-by-frame animation. A typical break
   takes ~15–20 ms of compute.
3. The **final board** is drawn and the **outcome** is displayed: coins
   pocketed (white / black / queen), striker foul, pocket IDs, collision count,
   simulated duration, and the final positions of every remaining piece.
4. **Export** writes a `run_xxx/` folder containing `results.json` and
   `board.png` (see below).

Only the initial and final board states are rendered; the physics runs in the
background. This makes it feasible to run thousands of simulations in sequence
(batch mode) without rendering between runs.

## Determinism

Given identical inputs (striker position, aim angle, force preset) the simulator
always produces identical output. This is guaranteed by:

- A **fixed physics timestep** (600 Hz) — every run advances by exactly the same
  delta.
- **No randomness anywhere** — the initial pack, the launch, and the solver are
  all deterministic. Matter.js's per-delta velocity rescaling
  (`Body._timeCorrection`) is disabled so the integrator has no delta-dependent
  branch.
- Wall-clock time is used only for export metadata (run ID, timestamp), never in
  the physics.

`npm run sim:check` asserts that two runs of the same input are bit-identical,
including a case that pockets a piece (exercising mid-run body removal).

## Physics model

The simulation is a 2-D top-down rigid-body model built on **Matter.js 0.20**,
with a custom board-surface friction model layered on top.

- **Collisions** — restitution and tangential contact friction between pieces
  and rails, resolved by Matter's iterative solver (position/velocity iterations
  increased for the tight initial cluster). Discs are high-side-count polygons
  for accurate rebound angles.
- **Board-surface resistance** (`src/physics/friction.ts`) — Matter only models
  contact friction, so the force that actually stops a gliding coin is applied
  explicitly each step: Coulomb (kinetic) sliding friction + rolling resistance
  give a physically-correct *constant deceleration* (a coin stops after `v²/2a`,
  not asymptotically), plus optional viscous/angular damping. Because the
  Coulomb term is clamped at zero, pieces reach *exact* rest, which makes the
  end-of-simulation detection clean.
- **Units** — all constants are SI; the engine works internally in a scaled unit
  system (0.2 mm/unit) chosen so Matter's solver thresholds and disc fidelity
  behave well. Conversions live in `src/physics/units.ts`, with the velocity-
  frame derivation documented against the Matter.js 0.20 source.

The two most important calibration knobs are `BOARD_KINETIC_FRICTION` and
`PIECE_RESTITUTION` in the constants file; both are documented as tunable.

## Official measurements

All physical dimensions and material properties live in **one file**:
[`src/constants/carrom.ts`](src/constants/carrom.ts). Nothing physical is
hard-coded anywhere else. Values follow the International Carrom Federation (ICF)
equipment specification (playing area, pockets, baseline, centre circle, coin /
queen / striker diameter, thickness, and mass). Where the ICF publishes a
tolerance range the chosen value is noted, and any value that a 2-D model must
approximate is marked `(APPROX)` and is a single tunable constant.

## Initial setup

The 19 pieces (1 queen + 9 white + 9 black) are arranged in exact hexagonal
close packing: queen at the centre, an inner ring of 6, and an outer ring of 12,
every neighbour exactly one diameter apart. The colour pattern is symmetric
(9 white / 9 black); the geometry is universal and the single `slotColor`
function is the one place to change the colour convention. No randomness.

## Export format

Clicking **Export Results** produces a `run_xxx/` folder:

```
run_20260723_141530/
  results.json
  board.png
```

- On Chromium (File System Access API) you pick a destination folder and the
  folder is written to disk directly.
- On other browsers the same folder is delivered as a single downloadable
  `run_xxx.zip` (a small, dependency-free STORE-method ZIP writer).

`results.json` contains: run ID, timestamp, striker position, launch angle and
resolved velocity, force preset, simulated duration, step count, total
collisions, total coins pocketed (white / black / queen breakdown), whether the
striker fell (a foul), the pocket ID of each pocketed coin, the final position
and velocity of every remaining piece, and a snapshot of the physical parameters
used (so each run is self-describing and reproducible).

`board.png` is a screenshot of the final resting state.

## Batch mode

**Run Batch Sweep** sweeps a range of striker positions × aim angles × force
presets (default 11 × 19 × 3 = 627 runs), simulating each headlessly and
exporting `run_0001/`, `run_0002/`, … automatically (into a chosen folder, or a
single `.zip` on non-Chromium browsers). The default sweep runs in a few seconds
of compute. The ranges are defined in
[`src/simulation/batch.ts`](src/simulation/batch.ts).

## Project structure

```
src/
  constants/carrom.ts     single source of truth for all physical constants (SI)
  physics/
    units.ts              SI ↔ engine-unit conversions (documented derivations)
    world.ts              Matter world: corner-notched rails + piece discs
    friction.ts           custom board-surface resistance model
  simulation/
    types.ts              engine-agnostic shared types
    setup.ts              deterministic pack layout + striker/launch resolution
    engine.ts             headless fixed-step break simulation → SimResult
    batch.ts              batch enumeration + runner (pure)
  render/renderer.ts      canvas renderer (initial + final only; DOM-only)
  export/
    results.ts           results.json builder
    zip.ts               dependency-free STORE ZIP writer
    exporter.ts          folder (File System Access) / ZIP delivery + PNG
  ui/
    controls.ts          minimal control panel
    app.ts               app controller wiring everything together
    styles.css
  main.ts                 bootstrap
scripts/check.ts          headless validation harness (npm run sim:check)
```

The physics/simulation layer is completely independent of rendering and the DOM:
`src/simulation/*` and `src/physics/*` run identically in the browser and
headless under Node.

## Dependencies

Runtime: **Matter.js** only. Dev: TypeScript, Vite, and the Matter.js types.
No React, no backend, no database, no cloud APIs.
