import "./style.css";
import type { GameState, JobId } from "./types";
import { newState, load, save, reset } from "./state";
import { validateContent } from "./content/validate";
import { STEP, step, gather, tend, build, assign, sail, choose } from "./sim";
import { mount, render, invalidate, ui, type View } from "./render";

if (import.meta.env.DEV) {
  const errs = validateContent();
  if (errs.length) console.error("Content errors:\n" + errs.join("\n"));
}

const app = document.getElementById("app")!;
mount(app);

let state: GameState = load() ?? newState();

function newGame(): void {
  reset();
  state = newState();
  ui.view = "log";
  invalidate();
  render(state);
}

// ────────── input: one delegated handler ──────────
app.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
  if (!el || el.disabled) return;
  const [act, a, b] = el.dataset.act!.split(":");
  let changed = false;
  switch (act) {
    case "gather":
      changed = gather(state);
      break;
    case "tend":
      changed = tend(state, a as "wood" | "oil");
      break;
    case "build":
      changed = build(state, a);
      break;
    case "job":
      changed = assign(state, a as JobId, Number(b) as 1 | -1);
      break;
    case "sail":
      changed = sail(state, a);
      if (changed) ui.view = "log";
      break;
    case "opt":
      changed = choose(state, Number(a));
      break;
    case "view":
      ui.view = a as View;
      render(state);
      return;
    case "reset":
      if (confirm("Reset the game? This cannot be undone.")) newGame();
      return;
    case "again":
      if (confirm("Start a new game?")) newGame();
      return;
  }
  if (changed) {
    save(state);
    render(state);
  }
});

// ────────── loop: fixed-step simulation, render once per frame ──────────
const MAX_CATCHUP = 60; // seconds simulated after the tab was hidden
let acc = 0;
let lastTime = performance.now();

function frame(now: number): void {
  acc += Math.min((now - lastTime) / 1000, MAX_CATCHUP);
  lastTime = now;
  while (acc >= STEP) {
    step(state);
    acc -= STEP;
    if (state.scene || state.ending) {
      acc = 0; // the world waits while a scene is open
      break;
    }
  }
  render(state);
  requestAnimationFrame(frame);
}

render(state);
requestAnimationFrame((t) => {
  lastTime = t;
  requestAnimationFrame(frame);
});

setInterval(() => save(state), 10_000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) save(state);
});
window.addEventListener("pagehide", () => save(state));
