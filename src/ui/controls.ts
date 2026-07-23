/**
 * Builds the minimal control panel and owns the current input state. Emits
 * simple callbacks; all simulation/export logic lives in app.ts.
 *
 * Controls, per spec: striker position (baseline slider), aim direction slider
 * (-45°..+45°), three force presets (Light/Medium/Heavy), and the Simulate /
 * Reset / Export buttons. A Batch card is added for the optional batch mode.
 */

import {
  AIM_ANGLE_MAX_DEG,
  AIM_ANGLE_MIN_DEG,
  BASELINE_X_MIN,
  BASELINE_X_MAX,
  FORCE_PRESETS,
  FORCE_PRESET_NAMES,
} from "../constants/carrom.ts";
import type { ForcePreset } from "../constants/carrom.ts";
import type { SimInput } from "../simulation/types.ts";

type Handler = () => void;
type InputHandler = (input: SimInput) => void;

export class Controls {
  private strikerPosition = 0.5;
  private aimAngleDeg = 0;
  private force: ForcePreset = "Medium";

  private changeHandler: InputHandler = () => {};
  private simulateHandler: Handler = () => {};
  private resetHandler: Handler = () => {};
  private exportHandler: Handler = () => {};
  private batchHandler: Handler = () => {};

  private posValueEl!: HTMLElement;
  private angleValueEl!: HTMLElement;
  private forceButtons: HTMLButtonElement[] = [];
  private actionButtons: HTMLButtonElement[] = [];
  private exportBtn!: HTMLButtonElement;
  private batchBtn!: HTMLButtonElement;
  private batchProgressEl!: HTMLElement;

  constructor(private readonly root: HTMLElement) {
    this.build();
  }

  getInput(): SimInput {
    return {
      strikerPosition: this.strikerPosition,
      aimAngleDeg: this.aimAngleDeg,
      force: this.force,
    };
  }

  onChange(cb: InputHandler): void {
    this.changeHandler = cb;
  }
  onSimulate(cb: Handler): void {
    this.simulateHandler = cb;
  }
  onReset(cb: Handler): void {
    this.resetHandler = cb;
  }
  onExport(cb: Handler): void {
    this.exportHandler = cb;
  }
  onBatch(cb: Handler): void {
    this.batchHandler = cb;
  }

  /** Enable/disable inputs and action buttons while a run is in progress. */
  setBusy(busy: boolean): void {
    for (const b of this.actionButtons) b.disabled = busy;
    for (const b of this.forceButtons) b.disabled = busy;
    this.batchBtn.disabled = busy;
    this.root.querySelectorAll("input").forEach((i) => ((i as HTMLInputElement).disabled = busy));
  }

  setExportEnabled(enabled: boolean): void {
    this.exportBtn.disabled = !enabled;
  }

  setBatchProgress(text: string): void {
    this.batchProgressEl.textContent = text;
  }

  // --- DOM construction ---------------------------------------------------

  private build(): void {
    this.root.appendChild(this.buildInputsCard());
    this.root.appendChild(this.buildActionsCard());
    this.root.appendChild(this.buildBatchCard());
  }

  private buildInputsCard(): HTMLElement {
    const card = el("div", "card");
    card.appendChild(el("h2", "", "Break Setup"));

    // Striker position slider.
    const posCtl = el("div", "control");
    const posLabel = el("label");
    posLabel.appendChild(el("span", "", "Striker position (baseline)"));
    this.posValueEl = el("span", "value");
    posLabel.appendChild(this.posValueEl);
    const posInput = rangeInput(0, 1, 0.005, this.strikerPosition);
    posInput.addEventListener("input", () => {
      this.strikerPosition = parseFloat(posInput.value);
      this.refreshValues();
      this.changeHandler(this.getInput());
    });
    posCtl.append(posLabel, posInput);
    card.appendChild(posCtl);

    // Aim direction slider.
    const angleCtl = el("div", "control");
    const angleLabel = el("label");
    angleLabel.appendChild(el("span", "", "Aim direction"));
    this.angleValueEl = el("span", "value");
    angleLabel.appendChild(this.angleValueEl);
    const angleInput = rangeInput(AIM_ANGLE_MIN_DEG, AIM_ANGLE_MAX_DEG, 1, this.aimAngleDeg);
    angleInput.addEventListener("input", () => {
      this.aimAngleDeg = parseFloat(angleInput.value);
      this.refreshValues();
      this.changeHandler(this.getInput());
    });
    angleCtl.append(angleLabel, angleInput);
    card.appendChild(angleCtl);

    // Force presets.
    const forceCtl = el("div", "control");
    const forceLabel = el("label");
    forceLabel.appendChild(el("span", "", "Initial force"));
    forceCtl.appendChild(forceLabel);
    const seg = el("div", "segmented");
    for (const name of FORCE_PRESET_NAMES) {
      const b = document.createElement("button");
      b.textContent = `${name} (${FORCE_PRESETS[name].toFixed(1)} m/s)`;
      b.dataset.force = name;
      if (name === this.force) b.classList.add("active");
      b.addEventListener("click", () => {
        this.force = name;
        for (const fb of this.forceButtons) fb.classList.toggle("active", fb === b);
        this.changeHandler(this.getInput());
      });
      this.forceButtons.push(b);
      seg.appendChild(b);
    }
    forceCtl.appendChild(seg);
    card.appendChild(forceCtl);

    this.refreshValues();
    return card;
  }

  private buildActionsCard(): HTMLElement {
    const card = el("div", "card");
    card.appendChild(el("h2", "", "Run"));

    const buttons = el("div", "buttons");
    const simulate = actionButton("Simulate", "primary", () => this.simulateHandler());
    const reset = actionButton("Reset", "", () => this.resetHandler());
    this.exportBtn = actionButton("Export Results", "success", () => this.exportHandler());
    this.exportBtn.disabled = true;

    this.actionButtons = [simulate, reset, this.exportBtn];
    buttons.append(simulate, reset, this.exportBtn);
    card.appendChild(buttons);

    const hint = el(
      "div",
      "hint",
      "Simulate runs the full break headlessly, then draws the final board. " +
        "Export writes run_xxx/ (results.json + board.png) to a folder you pick, " +
        "or downloads it as a .zip if your browser can't write folders.",
    );
    card.appendChild(hint);
    card.appendChild(this.buildLegend());
    return card;
  }

  private buildBatchCard(): HTMLElement {
    const card = el("div", "card");
    card.appendChild(el("h2", "", "Batch Mode (optional)"));

    const buttons = el("div", "buttons");
    this.batchBtn = actionButton("Run Batch Sweep", "", () => this.batchHandler());
    buttons.appendChild(this.batchBtn);
    card.appendChild(buttons);

    this.batchProgressEl = el("div", "hint", "");
    card.appendChild(this.batchProgressEl);

    const hint = el(
      "div",
      "hint",
      "Sweeps 11 striker positions × 19 angles × 3 forces (627 runs) and exports " +
        "each automatically. Choose a folder when prompted (Chromium), otherwise a " +
        "single .zip of all runs is downloaded at the end.",
    );
    card.appendChild(hint);
    return card;
  }

  private buildLegend(): HTMLElement {
    const legend = el("div", "legend");
    legend.appendChild(dot("#f4efe2", "White"));
    legend.appendChild(dot("#26262a", "Black"));
    legend.appendChild(dot("#c0272d", "Queen"));
    legend.appendChild(dot("#2f6fd6", "Striker"));
    return legend;
  }

  private refreshValues(): void {
    const xCm = (BASELINE_X_MIN + this.strikerPosition * (BASELINE_X_MAX - BASELINE_X_MIN)) * 100;
    this.posValueEl.textContent = `${this.strikerPosition.toFixed(2)}  (x = ${xCm.toFixed(1)} cm)`;
    const sign = this.aimAngleDeg > 0 ? "+" : "";
    this.angleValueEl.textContent = `${sign}${this.aimAngleDeg.toFixed(0)}°`;
  }
}

// --- tiny DOM helpers ------------------------------------------------------

function el(tag: string, className = "", text = ""): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function rangeInput(min: number, max: number, step: number, value: number): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "range";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  return input;
}

function actionButton(
  label: string,
  variant: string,
  onClick: () => void,
): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = `btn ${variant}`.trim();
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

function dot(color: string, label: string): HTMLElement {
  const span = document.createElement("span");
  const d = document.createElement("span");
  d.className = "dot";
  d.style.background = color;
  span.append(d, document.createTextNode(label));
  return span;
}
