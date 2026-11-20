import type { GameState, JobId, ResKey } from "./types";
import { RES_KEYS } from "./types";
import { endings, endingStats } from "./content/endings";
import { costOf } from "./content/buildings";
import { jobs } from "./content/jobs";
import { PAGES, PAGE_COUNT } from "./content/pages";
import { coastLocations, voyageCost, LEG_SECONDS, locationDef } from "./content/coast";
import { idle, jobCount } from "./state";
import { brightness, canAfford, formatCost, lampWord, maxPop } from "./util";
import {
  GATHER,
  lampHasRoomFor,
  arrivalRate,
  canAct,
  canAssign,
  canBuild,
  canTend,
  currentScene,
  jobSlots,
  rates,
  sailCheck,
  sceneText,
  visibleBuildings,
  visibleOptions,
} from "./sim";

export type View = "log" | "people" | "logbook" | "coast";
export const ui: { view: View } = { view: "log" };

let els: {
  subtitle: HTMLElement;
  lampFill: HTMLElement;
  resources: HTMLElement;
  tabs: HTMLElement;
  main: HTMLElement;
  actions: HTMLElement;
};

export function mount(app: HTMLElement): void {
  app.innerHTML = `
    <header class="header">
      <div class="title">KEEPER</div>
      <div class="subtitle" id="subtitle"></div>
      <button class="reset-btn" data-act="reset">reset</button>
    </header>
    <div class="lamp-bar" role="meter" aria-label="lamp"><div class="lamp-bar-fill" id="lamp-fill"></div><div class="lamp-bar-mark" title="wood can only reach this far"></div></div>
    <div class="resources" id="resources"></div>
    <nav class="tabs" id="tabs"></nav>
    <main class="main" id="main"></main>
    <footer class="actions" id="actions"></footer>`;
  const q = (id: string) => document.getElementById(id)!;
  els = {
    subtitle: q("subtitle"),
    lampFill: q("lamp-fill"),
    resources: q("resources"),
    tabs: q("tabs"),
    main: q("main"),
    actions: q("actions"),
  };
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const last: Record<string, string> = {};
function put(el: HTMLElement, key: string, html: string): boolean {
  if (last[key] === html) return false;
  last[key] = html;
  el.innerHTML = html;
  return true;
}
let lastView: View | "" = "";
export function invalidate(): void {
  lastView = "";
  for (const k of Object.keys(last)) delete last[k];
}

function btn(label: string, act: string, opts: { disabled?: boolean; primary?: boolean; cost?: string; bar?: string; small?: boolean } = {}): string {
  const cls = ["action", opts.primary ? "primary" : "", opts.small ? "small" : ""].filter(Boolean).join(" ");
  return `<button class="${cls}" data-act="${esc(act)}"${opts.disabled ? " disabled" : ""}>` +
    `<span>${esc(label)}</span>` +
    (opts.cost ? `<span class="cost">${esc(opts.cost)}</span>` : "") +
    (opts.bar ? `<div class="cooldown-fill" data-bar="${opts.bar}"></div>` : "") +
    `</button>`;
}

// ────────── regions ──────────

export function render(s: GameState): void {
  els.subtitle.textContent = subtitle(s);
  renderLamp(s);
  put(els.resources, "res", resourcesHtml(s));
  put(els.tabs, "tabs", tabsHtml(s));
  renderMain(s);
  put(els.actions, "actions", actionsHtml(s));
  updateBars(s);
}

function subtitle(s: GameState): string {
  if (s.ending) return "—";
  if (s.voyage) return "At sea";
  if (s.phase === 3) return "The Coast";
  if (s.phase === 2) return "The Settlement";
  return "The Lighthouse";
}

function renderLamp(s: GameState): void {
  const pct = Math.max(0, Math.min(100, brightness(s) * 100));
  els.lampFill.style.width = pct.toFixed(1) + "%";
  els.lampFill.classList.toggle("critical", pct < 20);
}

function resourcesHtml(s: GameState): string {
  if (s.ending) return "";
  const parts = [
    `<span class="res lamp-word ${s.lamp.fuel <= 0 ? "dark" : ""}"><span class="res-name">lamp</span><span class="res-val">${lampWord(s)}</span></span>`,
  ];
  for (const k of RES_KEYS as ResKey[]) {
    if (!s.seenRes[k]) continue;
    parts.push(`<span class="res"><span class="res-name">${k}</span><span class="res-val">${Math.floor(s.res[k])}</span></span>`);
  }
  if (s.phase >= 2) {
    const starving = s.flags.starving && s.population > 0;
    parts.push(
      `<span class="res${starving ? " warn" : ""}"><span class="res-name">people</span><span class="res-val">${s.population}/${maxPop(s)}${s.waiting ? ` +${s.waiting}` : ""}</span></span>`,
    );
  }
  return parts.join("");
}

function tabsHtml(s: GameState): string {
  if (s.ending || s.scene || s.phase < 2) return "";
  if (ui.view === "coast" && !s.buildings.boat) ui.view = "log";
  const idleN = idle(s);
  const tabs: [View, string][] = [
    ["log", "Log"],
    ["people", idleN > 0 && s.flags.hintPeople ? `People · ${idleN} idle` : "People"],
    ["logbook", `Logbook ${s.pages.length}/${PAGE_COUNT}`],
  ];
  if (s.buildings.boat) tabs.push(["coast", "Coast"]);
  return tabs
    .map(([v, label]) => `<button class="tab${ui.view === v ? " active" : ""}" data-act="view:${v}">${esc(label)}</button>`)
    .join("");
}

function renderMain(s: GameState): void {
  const main = els.main;
  if (s.ending) {
    const e = endings[s.ending];
    put(main, "main", `<div class="ending"><h2>${esc(e.title)}</h2><div class="ending-text">${esc(e.getText(s))}</div><div class="ending-stats">${esc(endingStats(s))}</div></div>`);
    return;
  }
  const sc = currentScene(s);
  if (sc && s.scene) {
    if (put(main, "main", `<div class="scene-text">${esc(sceneText(s, sc))}</div>`)) main.scrollTop = 0;
    return;
  }
  const view = s.phase < 2 ? "log" : ui.view;
  const switched = view !== lastView;
  lastView = view;
  if (view !== "log") {
    const html = view === "people" ? peopleHtml(s) : view === "logbook" ? logbookHtml(s) : coastHtml(s);
    if (put(main, "main", html) && switched) main.scrollTop = 0;
    return;
  }

  const wasAtBottom = main.scrollHeight - main.scrollTop - main.clientHeight < 40;
  const html = `<div class="log">${s.log
    .map((e) => `<div class="log-entry ${e.type || ""}">${esc(e.text)}</div>`)
    .join("")}</div>`;
  if (put(main, "main", html) && (switched || wasAtBottom || s.log.length < 6)) main.scrollTop = main.scrollHeight;
}

function fmtRate(v: number): string {
  const r = Math.round(v * 100) / 100;
  return (r > 0 ? "+" : "") + r + "/s";
}

function peopleHtml(s: GameState): string {
  const rows: string[] = [];
  const locked = !!s.voyage;
  rows.push(
    `<div class="panel-head">${s.population} of ${maxPop(s)} beds filled${s.waiting ? ` · ${s.waiting} waiting by the door` : ""}${s.flags.starving && s.population > 0 ? ` · <span class="warn">hungry</span>` : ""}</div>`,
  );
  rows.push(
    `<div class="job"><div class="job-name">gathering driftwood<div class="job-desc">anyone without a post · +0.15 wood/s</div></div><div class="job-count">${idle(s)}</div><div class="job-btns"></div></div>`,
  );
  for (const j of jobs) {
    const slots = jobSlots(s, j.id);
    if (slots === 0) continue;
    const n = jobCount(s, j.id);
    rows.push(
      `<div class="job"><div class="job-name">${esc(j.name)}<div class="job-desc">${esc(j.desc)}</div></div>` +
        `<div class="job-count">${n}/${slots}</div>` +
        `<div class="job-btns">${btn("−", `job:${j.id}:-1`, { small: true, disabled: !canAssign(s, j.id as JobId, -1) })}${btn("+", `job:${j.id}:1`, { small: true, disabled: !canAssign(s, j.id as JobId, 1) })}</div></div>`,
    );
  }
  const r = rates(s);
  const shown = RES_KEYS.filter((k) => s.seenRes[k]);
  rows.push(`<div class="panel-foot">${shown.map((k) => `${k} ${fmtRate(r[k])}`).join(" · ")}</div>`);
  const ar = arrivalRate(s);
  rows.push(
    `<div class="panel-foot dim">${
      s.lamp.fuel <= 0
        ? "The lamp is dark. Nobody can find you. People will start to leave."
        : ar > 0 && s.seenEvents.firstSurvivor
          ? `Someone finds the light about every ${Math.round(1 / ar)}s while there are free beds. A brighter lamp draws more.`
          : "Build a hut. Someone may see the light."
    }</div>`,
  );
  if (!jobCount(s, "keeper") && s.population > 0)
    rows.push(
      `<div class="panel-foot warn">Nobody is keeping the lamp.${s.buildings.boat ? " Assign a lamp keeper before you sail." : " It only burns while someone feeds it."}</div>`,
    );
  if (locked) rows.push(`<div class="panel-foot dim">You are at sea. Posts can be changed when you return.</div>`);
  return `<div class="panel">${rows.join("")}</div>`;
}

function logbookHtml(s: GameState): string {
  const out = [`<div class="panel-head">The keeper's logbook · ${s.pages.length} of ${PAGE_COUNT} pages</div>`];
  for (let i = 1; i <= PAGE_COUNT; i++) {
    const p = PAGES[i];
    out.push(
      s.pages.includes(i)
        ? `<div class="page"><div class="page-no">page ${i} · ${esc(p.where)}</div><div class="page-text">${esc(p.text)}</div></div>`
        : `<div class="page missing"><div class="page-no">page ${i}</div><div class="page-text">— torn out —</div></div>`,
    );
  }
  return `<div class="panel">${out.join("")}</div>`;
}

function coastHtml(s: GameState): string {
  const out = [`<div class="panel-head">The coast · the round trip takes time, and the lamp burns while you are gone</div>`];
  for (const loc of coastLocations) {
    const chk = sailCheck(s, loc.id);
    const visited = !!s.seenEvents[loc.id];
    const cost = voyageCost(loc.dist);
    const secs = loc.dist * LEG_SECONDS * 2;
    const info = visited
      ? "visited"
      : chk.reason && chk.reason !== "not enough supplies" && chk.reason !== "busy"
        ? chk.reason
        : `${formatCost(cost)} · ~${secs}s`;
    out.push(btn(visited ? `✓ ${loc.name}` : loc.name, `sail:${loc.id}`, { disabled: !chk.ok, cost: info, primary: chk.ok }));
  }
  return `<div class="panel coast">${out.join("")}</div>`;
}

function actionsHtml(s: GameState): string {
  if (s.ending) return btn("Play again", "again", { primary: true });

  const sc = currentScene(s);
  if (sc) {
    return visibleOptions(s, sc)
      .map((o, i) =>
        btn(o.label, `opt:${i}`, {
          primary: true,
          disabled: !canAfford(s, o.cost),
          cost: o.cost ? formatCost(o.cost) : undefined,
        }),
      )
      .join("");
  }

  if (s.voyage) {
    const loc = locationDef(s.voyage.dest);
    const where = loc ? loc.name.replace(/^The /, "the ") : "the coast";
    const label = s.voyage.leg === "out" ? `Sailing to ${where}…` : `Sailing home from ${where}…`;
    return `<div class="voyage"><span>${esc(label)}</span><div class="voyage-bar"><div class="voyage-fill" data-bar="voyage"></div></div></div>`;
  }

  const out: string[] = [];
  const cd = (s.cooldowns.gather || 0) > 0;
  out.push(btn("Gather driftwood", "gather", { disabled: cd || !canAct(s), bar: "gather", cost: `+${GATHER.amount} wood` }));
  const woodFull = !lampHasRoomFor(s, "wood");
  out.push(btn(woodFull ? "Brazier full — only oil burns brighter" : "Feed the brazier", "tend:wood", { primary: !woodFull, disabled: !canTend(s, "wood"), cost: "1 wood" }));
  if (s.seenRes.oil) out.push(btn(lampHasRoomFor(s, "oil") ? "Fill the reservoir" : "Reservoir is full", "tend:oil", { primary: true, disabled: !canTend(s, "oil"), cost: "1 oil" }));

  const builds = visibleBuildings(s).map((b) => {
    const n = s.buildings[b.id] || 0;
    return btn(`${b.name}${n ? ` ·${n}` : ""}`, `build:${b.id}`, { disabled: !canBuild(s, b), cost: formatCost(costOf(s, b)), small: false });
  });
  if (builds.length) out.push(`<div class="build-grid" aria-label="build">${builds.join("")}</div>`);
  return out.join("");
}

function updateBars(s: GameState): void {
  const g = document.querySelector<HTMLElement>('[data-bar="gather"]');
  if (g) g.style.width = Math.min(100, ((s.cooldowns.gather || 0) / GATHER.cooldown) * 100) + "%";
  const v = document.querySelector<HTMLElement>('[data-bar="voyage"]');
  if (v && s.voyage) v.style.width = Math.min(100, (s.voyage.elapsed / s.voyage.total) * 100) + "%";
}
