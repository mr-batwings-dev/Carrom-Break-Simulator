/**
 * Application controller: wires the controls, renderer, headless simulation
 * engine, exporter, and batch runner together.
 *
 * Rendering happens only twice per run (initial preview + final state); the
 * physics runs headless in between. This keeps the app fast enough to drive
 * large batches without animating anything.
 */

import { Controls } from "./controls.ts";
import { renderBoard, type AimIndicator } from "../render/renderer.ts";
import { getInitialPieceStates, runSimulation } from "../simulation/engine.ts";
import { resolveStrikerStart } from "../simulation/setup.ts";
import type { SimInput, SimResult } from "../simulation/types.ts";
import {
  batchSize,
  defaultBatchConfig,
  runBatch,
  type BatchRun,
} from "../simulation/batch.ts";
import { buildRunResults, resultsToJsonText } from "../export/results.ts";
import {
  buildRunsZip,
  downloadBlob,
  pickDirectory,
  renderPngBlob,
  runIdFromIndex,
  runIdFromTimestamp,
  supportsDirectoryPicker,
  writeRunToDirectory,
  type FSDirHandle,
  type RunFile,
} from "../export/exporter.ts";

const EXPORT_PNG_SIZE = 1000; // crisp single-run screenshot
const BATCH_PNG_SIZE = 480; // smaller PNGs keep large batches fast

export class App {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly renderSize: number;
  private input: SimInput;
  private lastResult: SimResult | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly controls: Controls,
    private readonly statusEl: HTMLElement,
    private readonly resultsEl: HTMLElement,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
    this.renderSize = canvas.width;
    this.input = controls.getInput();

    controls.onChange((input) => this.handleInputChange(input));
    controls.onSimulate(() => void this.simulate());
    controls.onReset(() => this.reset());
    controls.onExport(() => void this.exportSingle());
    controls.onBatch(() => void this.runBatchMode());

    this.renderInitial();
    this.showEmptyResults();
  }

  // --- input / preview ----------------------------------------------------

  private handleInputChange(input: SimInput): void {
    this.input = input;
    // Any input change invalidates the previous result and returns to preview.
    this.lastResult = null;
    this.controls.setExportEnabled(false);
    this.renderInitial();
    this.showEmptyResults();
    this.setStatus("Ready. Adjust the break and press Simulate.");
  }

  private renderInitial(): void {
    const start = resolveStrikerStart(this.input);
    const aim: AimIndicator = { x: start.x, y: start.y, angleDeg: this.input.aimAngleDeg };
    renderBoard(this.ctx, this.renderSize, getInitialPieceStates(this.input), aim);
  }

  /** Aim overlay for a completed result: launch vector from the striker start. */
  private aimFor(result: SimResult): AimIndicator {
    return {
      x: result.strikerStart.x,
      y: result.strikerStart.y,
      angleDeg: result.input.aimAngleDeg,
    };
  }

  // --- single run ---------------------------------------------------------

  private async simulate(): Promise<void> {
    this.controls.setBusy(true);
    this.setStatus("Simulating break (headless)…");
    await paint(); // let the status/spinner text render before the compute

    const t0 = performance.now();
    const result = runSimulation(this.input);
    const elapsed = performance.now() - t0;

    this.lastResult = result;
    renderBoard(this.ctx, this.renderSize, result.allPieces, this.aimFor(result));
    this.showResults(result, elapsed);

    this.controls.setExportEnabled(true);
    this.controls.setBusy(false);
    this.setStatus(
      `Done in ${elapsed.toFixed(1)} ms of compute · ${result.steps} steps · ` +
        `${result.durationSeconds.toFixed(2)} s simulated${result.settled ? "" : " (time cap)"}.`,
    );
  }

  private reset(): void {
    this.lastResult = null;
    this.controls.setExportEnabled(false);
    this.renderInitial();
    this.showEmptyResults();
    this.setStatus("Reset. Showing initial board.");
  }

  // --- export -------------------------------------------------------------

  private async exportSingle(): Promise<void> {
    if (!this.lastResult) return;
    const result = this.lastResult;
    const runId = runIdFromTimestamp();
    const files = await this.buildRunFiles(runId, result, EXPORT_PNG_SIZE);

    try {
      if (supportsDirectoryPicker()) {
        const dir = await pickDirectory();
        await writeRunToDirectory(dir, runId, files);
        this.setStatus(`Exported ${runId}/ (results.json + board.png) to the chosen folder.`);
      } else {
        const zip = await buildRunsZip([{ runId, files }]);
        downloadBlob(zip, `${runId}.zip`);
        this.setStatus(`Downloaded ${runId}.zip (results.json + board.png).`);
      }
    } catch (err) {
      this.setStatus(exportErrorMessage(err));
    }
  }

  private async buildRunFiles(
    runId: string,
    result: SimResult,
    pngSize: number,
  ): Promise<RunFile[]> {
    const json = resultsToJsonText(buildRunResults(runId, result));
    const png = await renderPngBlob(pngSize, result.allPieces, this.aimFor(result));
    return [
      { name: "results.json", blob: new Blob([json], { type: "application/json" }) },
      { name: "board.png", blob: png },
    ];
  }

  // --- batch --------------------------------------------------------------

  private async runBatchMode(): Promise<void> {
    const cfg = defaultBatchConfig();
    const total = batchSize(cfg);

    // Pick the output folder up front (Chromium); otherwise we accumulate a zip.
    let dir: FSDirHandle | null = null;
    if (supportsDirectoryPicker()) {
      try {
        dir = await pickDirectory();
      } catch (err) {
        this.setStatus(exportErrorMessage(err));
        return;
      }
    }

    this.controls.setBusy(true);
    this.setStatus(`Running batch of ${total} simulations…`);
    const zipRuns: { runId: string; files: RunFile[] }[] = [];
    const t0 = performance.now();

    const runs = await runBatch(cfg, async (run, totalRuns) => {
      const runId = runIdFromIndex(run.index + 1);
      const files = await this.buildRunFiles(runId, run.result, BATCH_PNG_SIZE);
      if (dir) await writeRunToDirectory(dir, runId, files);
      else zipRuns.push({ runId, files });

      if (run.index % 5 === 0 || run.index === totalRuns - 1) {
        this.controls.setBatchProgress(`Simulated ${run.index + 1} / ${totalRuns}…`);
        await paint();
      }
    });

    if (!dir) {
      this.setStatus("Bundling batch into a .zip…");
      await paint();
      const zip = await buildRunsZip(zipRuns);
      downloadBlob(zip, `carrom_batch_${runIdFromTimestamp().replace("run_", "")}.zip`);
    }

    const elapsed = performance.now() - t0;
    // Show the last run's final board and a batch summary.
    const last = runs[runs.length - 1];
    if (last) {
      this.input = last.input;
      renderBoard(this.ctx, this.renderSize, last.result.allPieces, this.aimFor(last.result));
    }
    this.showBatchSummary(runs, elapsed, dir ? "folder" : "zip");
    this.controls.setBatchProgress(`Completed ${runs.length} runs in ${(elapsed / 1000).toFixed(1)} s.`);
    this.controls.setBusy(false);
    this.controls.setExportEnabled(false);
    this.lastResult = null;
  }

  // --- results panel ------------------------------------------------------

  private showEmptyResults(): void {
    this.resultsEl.innerHTML = "";
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML =
      '<h2>Result</h2><div class="empty">No simulation yet. Press <b>Simulate</b>.</div>';
    this.resultsEl.appendChild(card);
  }

  private showResults(result: SimResult, elapsedMs: number): void {
    const coins = result.pocketEvents.filter((e) => e.kind !== "striker");
    const white = coins.filter((e) => e.kind === "white").length;
    const black = coins.filter((e) => e.kind === "black").length;
    const queen = coins.some((e) => e.kind === "queen");
    const striker = result.pocketEvents.some((e) => e.kind === "striker");

    const rows: [string, string][] = [
      ["Coins pocketed", String(coins.length)],
      ["White pocketed", String(white)],
      ["Black pocketed", String(black)],
      ["Queen pocketed", queen ? "yes" : "no"],
      ["Striker pocketed (foul)", striker ? "yes" : "no"],
      ["Pocket IDs", coins.length ? coins.map((e) => e.pocketId).join(", ") : "—"],
      ["Collisions", String(result.collisions)],
      ["Simulated duration", `${result.durationSeconds.toFixed(2)} s`],
      ["Physics steps", String(result.steps)],
      ["Compute time", `${elapsedMs.toFixed(1)} ms`],
      ["Settled naturally", result.settled ? "yes" : "no (cap)"],
      ["Pieces remaining", String(result.remaining.length)],
    ];

    this.resultsEl.innerHTML = "";
    const card = document.createElement("div");
    card.className = "card results";
    card.appendChild(makeHeading("Result"));
    card.appendChild(makeGrid(rows));

    // Final positions of remaining coins (spec: display final positions).
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = `Final positions of ${result.remaining.length} remaining pieces`;
    summary.style.cursor = "pointer";
    summary.style.margin = "10px 0 6px";
    details.appendChild(summary);
    details.appendChild(
      makeGrid(
        result.remaining.map(
          (p) =>
            [
              `${p.id}`,
              `(${(p.x * 100).toFixed(1)}, ${(p.y * 100).toFixed(1)}) cm`,
            ] as [string, string],
        ),
      ),
    );
    card.appendChild(details);
    this.resultsEl.appendChild(card);
  }

  private showBatchSummary(runs: BatchRun[], elapsedMs: number, mode: "folder" | "zip"): void {
    let withPot = 0;
    let totalCoins = 0;
    let queenPots = 0;
    let strikerFouls = 0;
    let maxPot = 0;
    for (const r of runs) {
      const coins = r.result.pocketEvents.filter((e) => e.kind !== "striker");
      if (coins.length > 0) withPot++;
      totalCoins += coins.length;
      if (coins.length > maxPot) maxPot = coins.length;
      if (coins.some((e) => e.kind === "queen")) queenPots++;
      if (r.result.pocketEvents.some((e) => e.kind === "striker")) strikerFouls++;
    }

    const rows: [string, string][] = [
      ["Runs", String(runs.length)],
      ["Exported as", mode === "folder" ? "folder on disk" : "single .zip"],
      ["Breaks with ≥1 coin", `${withPot} (${((100 * withPot) / runs.length).toFixed(1)}%)`],
      ["Total coins pocketed", String(totalCoins)],
      ["Max coins in one break", String(maxPot)],
      ["Breaks potting the queen", String(queenPots)],
      ["Breaks with striker foul", String(strikerFouls)],
      ["Total compute", `${(elapsedMs / 1000).toFixed(1)} s`],
    ];

    this.resultsEl.innerHTML = "";
    const card = document.createElement("div");
    card.className = "card results";
    card.appendChild(makeHeading("Batch Summary"));
    card.appendChild(makeGrid(rows));
    this.resultsEl.appendChild(card);
  }

  private setStatus(text: string): void {
    this.statusEl.textContent = text;
  }
}

// --- helpers ---------------------------------------------------------------

function makeHeading(text: string): HTMLElement {
  const h = document.createElement("h2");
  h.textContent = text;
  return h;
}

function makeGrid(rows: [string, string][]): HTMLElement {
  const grid = document.createElement("div");
  grid.className = "grid";
  for (const [k, v] of rows) {
    const kEl = document.createElement("div");
    kEl.className = "k";
    kEl.textContent = k;
    const vEl = document.createElement("div");
    vEl.className = "v";
    vEl.textContent = v;
    grid.append(kEl, vEl);
  }
  return grid;
}

/** Resolve after the browser has had a chance to paint. */
function paint(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

function exportErrorMessage(err: unknown): string {
  if (err instanceof DOMException && err.name === "AbortError") {
    return "Export cancelled.";
  }
  return `Export failed: ${err instanceof Error ? err.message : String(err)}`;
}
