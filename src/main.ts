/**
 * Entry point. Grabs the DOM elements, builds the controls and the app
 * controller, and hands off. All behaviour lives in ui/app.ts.
 */

import { Controls } from "./ui/controls.ts";
import { App } from "./ui/app.ts";

function main(): void {
  const canvas = document.getElementById("board") as HTMLCanvasElement | null;
  const controlsRoot = document.getElementById("controls");
  const statusEl = document.getElementById("status");
  const resultsEl = document.getElementById("results");

  if (!canvas || !controlsRoot || !statusEl || !resultsEl) {
    throw new Error("Required DOM elements are missing from index.html");
  }

  const controls = new Controls(controlsRoot);
  new App(canvas, controls, statusEl, resultsEl);
}

main();
