import type { GameState, JobId, Flags } from "./types";

export const VERSION = 2;
const KEY = "keeper_save_v2";
const LEGACY_KEY = "keeper_save_v1";

export function newState(): GameState {
  return {
    version: VERSION,
    t: 0,
    phase: 1,
    res: { wood: 0, food: 0, fish: 0, oil: 0 },
    seenRes: { wood: true },
    lamp: { fuel: 30, max: 100 },
    population: 0,
    waiting: 0,
    jobs: {},
    buildings: {},
    pages: [],
    flags: {},
    timers: {
      hunger: 0,
      dark: 0,
      arrival: 0,
      keeper: 0,
      nextFlavor: 45,
      nextRandom: 90,
    },
    log: [],
    logIdCounter: 0,
    scene: null,
    voyage: null,
    cooldowns: {},
    seenEvents: {},
    lastFired: {},
    ending: null,
    stats: { arrivals: 0, departures: 0, maxPop: 0, voyages: 0 },
  };
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function save(s: GameState): void {
  try {
    storage()?.setItem(KEY, JSON.stringify(s));
  } catch {
    /* quota / private mode — the game keeps running */
  }
}

export function load(): GameState | null {
  const st = storage();
  if (!st) return null;
  try {
    const raw = st.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s?.version === VERSION) return { ...newState(), ...s };
    }
    const legacy = st.getItem(LEGACY_KEY);
    if (legacy) {
      const migrated = migrateV1(JSON.parse(legacy));
      st.removeItem(LEGACY_KEY);
      save(migrated);
      return migrated;
    }
  } catch {
    /* corrupt save: fall through to a new game */
  }
  return null;
}

export function reset(): void {
  try {
    storage()?.removeItem(KEY);
    storage()?.removeItem(LEGACY_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * v1 saves: fractional population, buildings "woodcutter", pages in items,
 * and possibly a save frozen on the broken signal scene. Keep progress, drop the
 * things that can't be translated.
 */
export function migrateV1(o: any): GameState {
  const s = newState();
  if (!o || typeof o !== "object") return s;
  const num = (v: unknown, d = 0) =>
    typeof v === "number" && isFinite(v) ? v : d;

  s.t = num(o.t);
  s.res.wood = num(o.res?.wood);
  s.res.food = num(o.res?.food);
  s.res.fish = num(o.res?.fish);
  s.res.oil = num(o.res?.oil);
  for (const k of ["food", "fish", "oil"] as const)
    if (s.res[k] > 0) s.seenRes[k] = true;
  s.lamp.fuel = num(o.lamp?.fuel, 30);
  s.population = Math.max(0, Math.round(num(o.population)));

  const rename: Record<string, string> = { woodcutter: "woodshed" };
  for (const [id, n] of Object.entries(o.buildings ?? {})) {
    if (typeof n === "number" && n > 0) s.buildings[rename[id] ?? id] = n;
  }
  for (const k of Object.keys(o.items ?? {})) {
    const m = /^page_(\d+)$/.exec(k);
    if (m) s.pages.push(Number(m[1]));
  }
  s.pages.sort((a, b) => a - b);

  const keepFlags: (keyof Flags)[] = [
    "metFisher",
    "turnedAwayFirst",
    "answer",
    "relitNearest",
    "rangBell",
    "caveFled",
    "farWarm",
    "answeredSignal",
  ];
  for (const k of keepFlags)
    if (o.flags?.[k] !== undefined) (s.flags as any)[k] = o.flags[k];
  if (o.flags?.openSeaAt !== undefined) s.flags.openSeaAt = num(o.flags.openSeaAt);

  s.seenEvents = { ...(o.seenEvents ?? {}) };
  // signal used to crash mid-scene; let it play again properly
  if (!s.pages.includes(11)) delete s.seenEvents.signal;
  else s.flags.finalUnlocked = true;
  delete s.seenEvents.finalChoice;

  s.phase = s.buildings.boat ? 3 : s.buildings.hut ? 2 : 1;
  s.log = Array.isArray(o.log) ? o.log.slice(-200) : [];
  s.logIdCounter = num(o.logIdCounter, s.log.length);
  s.ending = o.ending ?? null;
  s.stats.maxPop = s.population;
  s.timers.nextFlavor = s.t + 30;
  s.timers.nextRandom = s.t + 60;
  s.log.push({
    id: s.logIdCounter++,
    text: "The logbook has been rebound. Some pages moved.",
    type: "info",
  });
  return s;
}

export function assignedTotal(s: GameState): number {
  let n = 0;
  for (const v of Object.values(s.jobs)) n += v ?? 0;
  return n;
}

export function idle(s: GameState): number {
  return Math.max(0, s.population - assignedTotal(s));
}

export function jobCount(s: GameState, j: JobId): number {
  return s.jobs[j] ?? 0;
}
