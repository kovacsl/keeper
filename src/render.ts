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
  lampIndicator: HTMLElement;
  lampFill: HTMLElement;
  lampStatus: HTMLElement;
  lampValue: HTMLElement;
  resources: HTMLElement;
  tabs: HTMLElement;
  main: HTMLElement;
  actions: HTMLElement;
};

export function mount(app: HTMLElement): void {
  app.innerHTML = `
    <header class="header">
      <div class="masthead"><span class="masthead-kicker">A story of the coast</span><div class="title">KEEPER<span class="title-mark">.</span></div></div>
      <div class="header-meta"><div class="subtitle" id="subtitle"></div><button class="reset-btn" data-act="reset">Start over</button></div>
    </header>
    <div class="resources" id="resources"><section class="lamp-indicator" id="lamp-indicator" aria-label="Lamp status">
      <div class="lamp-indicator-head"><span class="lamp-indicator-label">Lamp</span><span class="lamp-indicator-status" id="lamp-status"></span><span class="lamp-indicator-value" id="lamp-value"></span></div>
      <div class="lamp-bar" role="meter" aria-label="Lamp brightness" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="lamp-bar-fill" id="lamp-fill"></div></div>
    </section><div class="resource-list" id="resource-list"></div></div>
    <nav class="tabs" id="tabs" aria-label="Game sections"></nav>
    <main class="main" id="main"></main>
    <footer class="actions" id="actions"></footer>`;
  const q = (id: string) => document.getElementById(id)!;
  els = {
    subtitle: q("subtitle"),
    lampIndicator: q("lamp-indicator"),
    lampFill: q("lamp-fill"),
    lampStatus: q("lamp-status"),
    lampValue: q("lamp-value"),
    resources: q("resource-list"),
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
function illustration(name: string, caption: string): string {
  return `<figure class="illustration"><img src="${import.meta.env.BASE_URL}art/book-${name}.webp" alt=""><figcaption class="illustration-caption">${esc(caption)}</figcaption></figure>`;
}

function sceneArt(eventId: string): [string, string] {
  const scenes: Record<string, [string, string]> = {
    intro: ["lighthouse", "The lighthouse · A beginning"],
    lampOut: ["lighthouse", "The lighthouse · The lamp"],
    firstSurvivor: ["survivor", "The shore · An arrival"],
    lookoutQuestion: ["lighthouse", "The lighthouse · The lookout"],
    signal: ["lighthouse", "The lighthouse · A signal"],
    finalChoice: ["lighthouse", "The lighthouse · A choice"],
    loc_village: ["village", "The coast · The village"],
    loc_nearest: ["distant-lighthouse", "The coast · The nearest lighthouse"],
    loc_wreck: ["wreck", "The coast · The wreck"],
    loc_cave: ["cave", "The coast · The cave"],
    loc_ruin: ["ruin", "The coast · The ruin"],
    loc_far: ["distant-lighthouse", "The coast · The far lighthouse"],
    loc_open_sea: ["coast", "The coast · The open sea"],
    seaStorm: ["storm", "At sea · The storm"],
    bottle: ["coast", "The shore · A discovery"],
    ship: ["coast", "The coast · A ship"],
    storm: ["storm", "The settlement · A storm"],
    thief: ["lighthouse", "The lighthouse · A visitor"],
    dimRequest: ["settlement", "The settlement · A request"],
    raiders: ["coast", "The coast · Boats"],
  };
  return scenes[eventId] || ["lighthouse", "The lighthouse · An account"];
}

let lastView: View | "" = "";
export function invalidate(): void {
  lastView = "";
  for (const k of Object.keys(last)) delete last[k];
}

function btn(label: string, act: string, opts: { disabled?: boolean; primary?: boolean; cost?: string; bar?: string; small?: boolean; ariaLabel?: string } = {}): string {
  const cls = ["action", opts.primary ? "primary" : "", opts.small ? "small" : ""].filter(Boolean).join(" ");
  return `<button class="${cls}" data-act="${esc(act)}"${opts.ariaLabel ? ` aria-label="${esc(opts.ariaLabel)}"` : ""}${opts.disabled ? " disabled" : ""}>` +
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
  const value = Math.round(pct);
  const status = lampWord(s);
  els.lampIndicator.hidden = !!s.ending;
  els.lampStatus.textContent = status;
  els.lampValue.textContent = `${value}%`;
  els.lampFill.parentElement?.setAttribute("aria-valuenow", String(value));
  els.lampFill.parentElement?.setAttribute("aria-valuetext", `${status}, ${value} percent`);
  els.lampFill.style.width = pct.toFixed(1) + "%";
  els.lampIndicator.classList.toggle("critical", pct < 25);
  els.lampIndicator.classList.toggle("dark", s.lamp.fuel <= 0);
}

function resourcesHtml(s: GameState): string {
  if (s.ending) return "";
  const parts: string[] = [];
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
    .map(([v, label]) => `<button class="tab${ui.view === v ? " active" : ""}" data-act="view:${v}"${ui.view === v ? ' aria-current="page"' : ""}>${esc(label)}</button>`)
    .join("");
}

function renderMain(s: GameState): void {
  const main = els.main;
  if (s.ending) {
    const e = endings[s.ending];
    put(main, "main", `<div class="ending">${illustration(s.ending === "sail" ? "coast" : "lighthouse", "The keeper's account · The end")}<div class="ending-content"><h2>${esc(e.title)}</h2><div class="ending-text">${esc(e.getText(s))}</div><div class="ending-stats">${esc(endingStats(s))}</div></div></div>`);
    return;
  }
  const sc = currentScene(s);
  if (sc && s.scene) {
    const [art, caption] = sceneArt(s.scene.eventId);
    if (put(main, "main", `<div class="scene-layout">${illustration(art, caption)}<div class="scene-text">${esc(sceneText(s, sc))}</div></div>`)) main.scrollTop = 0;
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

  const html = `<div class="log-layout">${illustration(s.voyage ? "coast" : s.phase >= 2 ? "settlement" : "lighthouse", s.voyage ? `At sea · ${s.voyage.leg === "out" ? "Sailing to" : "Returning from"} ${locationDef(s.voyage.dest)?.name ?? "the coast"}` : s.phase >= 2 ? "The settlement · The daily record" : "The lighthouse · The daily record")}<div class="log-content"><div class="log-heading">From the keeper's log <span>—</span></div><div class="log" aria-label="Keeper's log, newest entries first">${s.log
    .slice().reverse()
    .map((e) => `<div class="log-entry ${e.type || ""}">${esc(e.text)}</div>`)
    .join("")}</div></div></div>`;
  if (put(main, "main", html) && switched) main.scrollTop = 0;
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
        `<div class="job-btns">${btn("−", `job:${j.id}:-1`, { small: true, ariaLabel: `Remove ${j.name}`, disabled: !canAssign(s, j.id as JobId, -1) })}${btn("+", `job:${j.id}:1`, { small: true, ariaLabel: `Assign ${j.name}`, disabled: !canAssign(s, j.id as JobId, 1) })}</div></div>`,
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
  return `<div class="panel-illustrated">${illustration("settlement", "The settlement · Its people")}<div class="panel-content">${rows.join("")}</div></div>`;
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
  return `<div class="panel-illustrated coast">${illustration("coast", "The coast · Places beyond the light")}<div class="panel-content">${out.join("")}</div></div>`;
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

  const out: string[] = ['<div class="actions-heading"><span>At the lighthouse</span><span>Daily work</span></div>'];
  const cd = (s.cooldowns.gather || 0) > 0;
  out.push(btn("Gather driftwood", "gather", { disabled: cd || !canAct(s), bar: "gather", cost: `+${GATHER.amount} wood` }));
  out.push(btn("Feed the lamp", "tend:wood", { primary: true, disabled: !canTend(s, "wood"), cost: "1 wood" }));
  if (s.seenRes.oil) out.push(btn("Fill with oil", "tend:oil", { primary: true, disabled: !canTend(s, "oil"), cost: "1 oil" }));

  const builds = visibleBuildings(s).map((b) => {
    const n = s.buildings[b.id] || 0;
    return `<div class="build-item">${btn(`${b.name}${n ? ` ·${n}` : ""}`, `build:${b.id}`, { disabled: !canBuild(s, b), cost: formatCost(costOf(s, b)), small: false })}<div class="build-desc">${esc(b.desc)}</div></div>`;
  });
  if (builds.length) out.push(`<div class="build-heading"><span>Build &amp; tend</span><img src="${import.meta.env.BASE_URL}art/keeper-settlement.webp" alt=""></div><div class="build-grid" aria-label="Buildings">${builds.join("")}</div>`);
  return out.join("");
}

function updateBars(s: GameState): void {
  const g = document.querySelector<HTMLElement>('[data-bar="gather"]');
  if (g) g.style.width = Math.min(100, ((s.cooldowns.gather || 0) / GATHER.cooldown) * 100) + "%";
  const v = document.querySelector<HTMLElement>('[data-bar="voyage"]');
  if (v && s.voyage) v.style.width = Math.min(100, (s.voyage.elapsed / s.voyage.total) * 100) + "%";
}
