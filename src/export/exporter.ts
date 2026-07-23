/**
 * Delivery of run artifacts (results.json + board.png), organised as a
 * `run_xxx/` folder.
 *
 * Two backends, chosen automatically:
 *   1. File System Access API (Chromium): writes a REAL folder on disk, e.g.
 *      <chosen dir>/run_0001/{results.json, board.png}. Best match for the spec
 *      and ideal for batch mode (thousands of folders under one chosen parent).
 *   2. ZIP fallback (all browsers): bundles the folder(s) into a single
 *      downloadable .zip (store method, no external dependency).
 *
 * The renderer produces board.png; nothing here touches Matter.js.
 */

import { renderToCanvas, type AimIndicator } from "../render/renderer.ts";
import { buildZip, type ZipEntry } from "./zip.ts";
import type { PieceState } from "../simulation/types.ts";

// --- Minimal File System Access API typings (not in the default TS DOM lib) --
interface FSWritable {
  write(data: Blob | BufferSource | string): Promise<void>;
  close(): Promise<void>;
}
interface FSFileHandle {
  createWritable(): Promise<FSWritable>;
}
export interface FSDirHandle {
  name: string;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<FSDirHandle>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FSFileHandle>;
}

/** One named artifact within a run folder. */
export interface RunFile {
  /** File name within the run folder, e.g. "results.json". */
  name: string;
  blob: Blob;
}

/** Render the final board to a PNG blob at the given pixel size. */
export async function renderPngBlob(
  size: number,
  pieces: PieceState[],
  aim?: AimIndicator,
): Promise<Blob> {
  const canvas = renderToCanvas(size, pieces, aim);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png"),
  );
  if (!blob) throw new Error("Failed to encode board.png");
  return blob;
}

/** Whether the browser can write real folders to disk. */
export function supportsDirectoryPicker(): boolean {
  return typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";
}

/** Prompt the user to choose an output directory (File System Access API). */
export async function pickDirectory(): Promise<FSDirHandle> {
  const picker = (window as unknown as {
    showDirectoryPicker: (opts?: { mode?: string }) => Promise<FSDirHandle>;
  }).showDirectoryPicker;
  return picker({ mode: "readwrite" });
}

/** Write a run folder (runId/) with its files into a chosen directory handle. */
export async function writeRunToDirectory(
  dir: FSDirHandle,
  runId: string,
  files: RunFile[],
): Promise<void> {
  const runDir = await dir.getDirectoryHandle(runId, { create: true });
  for (const file of files) {
    const handle = await runDir.getFileHandle(file.name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(file.blob);
    await writable.close();
  }
}

/** Bundle one or more runs into a single ZIP blob (each run under runId/). */
export async function buildRunsZip(runs: { runId: string; files: RunFile[] }[]): Promise<Blob> {
  const entries: ZipEntry[] = [];
  for (const run of runs) {
    for (const file of run.files) {
      const data = new Uint8Array(await file.blob.arrayBuffer());
      entries.push({ name: `${run.runId}/${file.name}`, data });
    }
  }
  return buildZip(entries);
}

/** Trigger a browser download of a blob under the given filename. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke on the next tick so the download has a chance to start.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A short, filesystem-safe run ID from a numeric index (e.g. run_0007). */
export function runIdFromIndex(index: number): string {
  return `run_${String(index).padStart(4, "0")}`;
}

/** A timestamp-based run ID for one-off exports (e.g. run_20260723_141530). */
export function runIdFromTimestamp(date = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return (
    `run_${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}_` +
    `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  );
}
