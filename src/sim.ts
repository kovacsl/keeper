import type { EventDef, GameState, JobId, Res, SceneDef, SceneOption, BuildingDef } from "./types";
import { RES_KEYS } from "./types";
import { events } from "./content/events";
import { randomEvents, randomLogs } from "./content/random";
import { buildings, buildingDef, costOf } from "./content/buildings";
import { jobDef, RATES } from "./content/jobs";
import { coastLocations, LEG_SECONDS, locationDef, voyageCost } from "./content/coast";
import { ARRIVAL_LINES, flavorPool } from "./content/flavors";
import { findPage } from "./content/events";
import { idle, jobCount } from "./state";
import {
  addLog,
  addPeople,
  addRes,
  between,
  brightness,
  canAfford,
  pay,
  pick,
  random,
  removePerson,
  room,
} from "./util";

/** Fixed simulation step in seconds. Everything is frame-rate independent. */
export const STEP = 0.1;

export const LAMP = {
  decay: 0.25, // fuel per second
  wood: 10, // fuel per wood
  oil: 40, // fuel per oil
  /** a driftwood brazier under the lens can only bring it this bright; full brightness needs oil */
  woodCap: 0.6,
  keeperInterval: 2,
};
export const GATHER = { amount: 3, cooldown: 4 };
const HUNGER_GRACE = 25;
const DARK_GRACE = 40;
const ARRIVAL_BASE = 1 / 35;

const ALL_EVENTS: EventDef[] = [...events, ...randomEvents];

export function findEvent(id: string): EventDef | undefined {
  return ALL_EVENTS.find((e) => e.id === id);
}

export function currentScene(s: GameState): SceneDef | undefined {
  if (!s.scene) return undefined;
  return findEvent(s.scene.eventId)?.scenes[s.scene.sceneId];
}

export function sceneText(s: GameState, sc: SceneDef): string {
  return typeof sc.text === "function" ? sc.text(s) : sc.text;
}

export function visibleOptions(s: GameState, sc: SceneDef): SceneOption[] {
  return sc.options.filter((o) => !o.show || o.show(s));
}

export function enterScene(s: GameState, eventId: string, sceneId: string): void {
  const sc = findEvent(eventId)?.scenes[sceneId];
  if (!sc) {
    // Content bug: never leave the game stuck on a missing scene.
    console.error(`missing scene ${eventId}.${sceneId}`);
    s.scene = null;
    return;
  }
  s.scene = { eventId, sceneId };
  sc.effect?.(s);
}

export function startEvent(s: GameState, ev: EventDef): void {
  s.seenEvents[ev.id] = true;
  s.lastFired[ev.id] = s.t;
  enterScene(s, ev.id, ev.start);
}

// ────────── simulation ──────────

/** Advance by one fixed step. The world pauses while a scene is open. */
export function step(s: GameState): void {
  if (s.ending) return;
  if (s.scene) return;
  checkStory(s);
  if (s.scene) return;

  const dt = STEP;
  s.t += dt;

  for (const k of Object.keys(s.cooldowns)) s.cooldowns[k] = Math.max(0, s.cooldowns[k] - dt);

  stepLamp(s, dt);
  stepProduction(s, dt);
  stepPeople(s, dt);
  stepVoyage(s, dt);
  if (s.scene) return;

  if (s.t >= s.timers.nextFlavor) {
    addLog(s, pick(flavorPool(s)), "info");
    s.timers.nextFlavor = s.t + between(45, 90);
  }
  if (s.phase >= 2 && !s.voyage && s.t >= s.timers.nextRandom) {
    s.timers.nextRandom = s.t + between(70, 130);
    fireRandom(s);
  }
}

/** Run whole steps for `seconds` (used for catch-up and tests). */
export function advance(s: GameState, seconds: number): void {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n && !s.scene && !s.ending; i++) step(s);
}

function stepLamp(s: GameState, dt: number): void {
  const wasLit = s.lamp.fuel > 0;
  const decay = LAMP.decay * (s.flags.dimmed ? 0.8 : 1);
  s.lamp.fuel = Math.max(0, s.lamp.fuel - decay * dt);

  if (jobCount(s, "keeper") > 0) {
    s.timers.keeper += dt;
    if (s.timers.keeper >= LAMP.keeperInterval) {
      s.timers.keeper = 0;
      if (s.lamp.fuel <= s.lamp.max - LAMP.oil && s.res.oil >= 1) {
        s.res.oil -= 1;
        s.lamp.fuel += LAMP.oil;
        noteFirstOil(s);
      } else if (s.lamp.fuel <= s.lamp.max * LAMP.woodCap - LAMP.wood && s.res.wood >= 1 && s.res.oil < 1) {
        s.res.wood -= 1;
        s.lamp.fuel += LAMP.wood;
      }
    }
  }

  if (wasLit && s.lamp.fuel <= 0 && s.seenEvents.lampOut)
    addLog(s, "The lamp goes out.", "warn");

  const b = brightness(s);
  if (b < 0.2 && s.lamp.fuel > 0 && !s.flags.warnedLamp) {
    addLog(s, "The lamp is guttering. It needs feeding.", "warn");
    s.flags.warnedLamp = true;
  }
  if (b > 0.5) s.flags.warnedLamp = false;
}

function stepProduction(s: GameState, dt: number): void {
  const gatherers = idle(s);
  const r = s.res;
  r.wood += (gatherers * RATES.gatherer.wood + jobCount(s, "woodcutter") * RATES.woodcutter.wood) * dt;
  r.food += jobCount(s, "gardener") * RATES.gardener.food * dt;
  r.fish += jobCount(s, "fisher") * RATES.fisher.fish * dt;

  const pressers = jobCount(s, "presser");
  if (pressers > 0) {
    const need = pressers * RATES.presser.fishIn * dt;
    const k = need > 0 ? Math.min(1, r.fish / need) : 0;
    r.fish -= need * k;
    r.oil += pressers * RATES.presser.oilOut * dt * k;
  }

  // eat: food first, then fish
  let need = s.population * RATES.eat * dt;
  const fromFood = Math.min(need, r.food);
  r.food -= fromFood;
  need -= fromFood;
  const fromFish = Math.min(need, r.fish);
  r.fish -= fromFish;
  need -= fromFish;

  const starving = need > 1e-9;
  if (starving && !s.flags.starving)
    addLog(s, "The food is gone. People are hungry.", "warn");
  if (!starving && s.flags.starving) addLog(s, "There is food again.", "info");
  s.flags.starving = starving;

  for (const k of RES_KEYS) {
    if (r[k] < 1e-6) r[k] = 0;
    if (r[k] > 0) s.seenRes[k] = true;
  }
}

function stepPeople(s: GameState, dt: number): void {
  // hunger: someone leaves after a grace period, not instantly
  if (s.flags.starving && s.population > 0) {
    s.timers.hunger += dt;
    if (s.timers.hunger >= HUNGER_GRACE) {
      s.timers.hunger = 0;
      if (removePerson(s)) addLog(s, "Someone walks down to the water and does not come back.", "warn");
    }
  } else s.timers.hunger = 0;

  // darkness: people lose faith in a dead light
  if (s.lamp.fuel <= 0 && s.population > 0) {
    s.timers.dark += dt;
    if (s.timers.dark >= DARK_GRACE) {
      s.timers.dark = 0;
      if (removePerson(s)) addLog(s, '"The dark is worse than the sea," someone says. They leave.', "warn");
    }
  } else s.timers.dark = 0;

  // people waiting outside move in when there are beds
  const r = room(s);
  if (s.waiting > 0 && r > 0) {
    const n = Math.min(s.waiting, r);
    s.waiting -= n;
    s.population += n;
    s.stats.maxPop = Math.max(s.stats.maxPop, s.population);
    addLog(s, n === 1 ? "Someone who was sleeping by the door moves into a hut." : `${n} people move in from the door.`, "info");
  }

  // the light draws people in
  if (!s.seenEvents.firstSurvivor || s.lamp.fuel <= 0 || room(s) <= 0 || s.waiting > 0) return;
  s.timers.arrival += dt * arrivalRate(s);
  if (s.timers.arrival >= 1) {
    s.timers.arrival = 0;
    addPeople(s, 1);
    addRes(s, { food: 5 });
    addLog(s, pick(ARRIVAL_LINES), "story");
    if (!s.pages.includes(4)) {
      addLog(s, '"Found this in a boat," they say, and hand you a page.', "story");
      findPage(s, 4);
    }
  }
}

export function arrivalRate(s: GameState): number {
  if (s.lamp.fuel <= 0) return 0;
  const b = brightness(s);
  const light = b >= 0.6 ? 1 : b >= 0.25 ? 0.5 : 0.2;
  const watch = jobCount(s, "lookout") > 0 ? 1.5 : 1;
  const dim = s.flags.dimmed ? 0.5 : 1;
  return ARRIVAL_BASE * light * watch * dim;
}

function stepVoyage(s: GameState, dt: number): void {
  const v = s.voyage;
  if (!v) return;
  const loc = locationDef(v.dest);
  if (!loc) {
    s.voyage = null;
    return;
  }
  if (v.leg === "at") {
    v.leg = "back";
    v.elapsed = 0;
    v.total = loc.dist * LEG_SECONDS;
    v.lostLight = false;
    return;
  }
  v.elapsed += dt;
  if (s.lamp.fuel <= 0 && !v.lostLight) {
    v.lostLight = true;
    v.total *= 1.5;
    addLog(s, "Behind you, the light goes out. You steer by the stars. It is slower.", "warn");
  }
  if (v.leg === "out" && !v.stormChecked && v.elapsed >= v.total / 2) {
    v.stormChecked = true;
    if (loc.dist >= 3 && random() < 0.4) {
      const storm = findEvent("seaStorm")!;
      enterScene(s, storm.id, storm.start);
      return;
    }
  }
  if (v.elapsed < v.total) return;
  if (v.leg === "out") {
    v.leg = "at";
    const ev = findEvent(v.dest)!;
    startEvent(s, ev);
  } else {
    s.voyage = null;
    addLog(s, `You tie up at the dock. The lamp is ${s.lamp.fuel > 0 ? "still burning" : "dark"}.`, "info");
  }
}

function checkStory(s: GameState): void {
  if (s.scene || s.ending) return;
  for (const ev of events) {
    if (ev.kind !== "story") continue;
    if (s.seenEvents[ev.id]) continue;
    if (!ev.gate?.(s)) continue;
    startEvent(s, ev);
    return;
  }
}

function fireRandom(s: GameState): void {
  type Cand = { w: number; run: () => void };
  const cands: Cand[] = [];
  for (const ev of randomEvents) {
    if (ev.once && s.seenEvents[ev.id]) continue;
    const last = s.lastFired[ev.id];
    if (last !== undefined && ev.cooldown && s.t - last < ev.cooldown) continue;
    if (!ev.gate?.(s)) continue;
    cands.push({ w: ev.weight ?? 1, run: () => startEvent(s, ev) });
  }
  for (const rl of randomLogs) {
    if (!rl.gate(s)) continue;
    cands.push({ w: rl.weight ?? 1, run: () => addLog(s, rl.run(s), "info") });
  }
  if (!cands.length) return;
  let roll = random() * cands.reduce((a, c) => a + c.w, 0);
  for (const c of cands) {
    roll -= c.w;
    if (roll <= 0) return c.run();
  }
  cands[cands.length - 1].run();
}

// ────────── player actions (return true if state changed) ──────────

export function canAct(s: GameState): boolean {
  return !s.scene && !s.ending && !s.voyage;
}

export function gather(s: GameState): boolean {
  if (!canAct(s) || (s.cooldowns.gather || 0) > 0) return false;
  addRes(s, { wood: GATHER.amount });
  s.cooldowns.gather = GATHER.cooldown;
  addLog(s, "You drag driftwood up from the tide line.", "info");
  return true;
}

function noteFirstOil(s: GameState): void {
  if (s.flags.firstOil) return;
  s.flags.firstOil = true;
  addLog(s, "Oil in the reservoir. The wick takes it, and the lens wakes up. The beam reaches farther than it has in years.", "story");
}

export function fuelCeiling(s: GameState, fuel: "wood" | "oil"): number {
  return fuel === "wood" ? s.lamp.max * LAMP.woodCap : s.lamp.max;
}

export function canTend(s: GameState, fuel: "wood" | "oil"): boolean {
  // no wasting a whole log (or jar) on a nearly full lamp
  return canAct(s) && s.res[fuel] >= 1 && lampHasRoomFor(s, fuel);
}

export function lampHasRoomFor(s: GameState, fuel: "wood" | "oil"): boolean {
  return s.lamp.fuel <= fuelCeiling(s, fuel) - LAMP[fuel] / 2;
}

export function tend(s: GameState, fuel: "wood" | "oil"): boolean {
  if (!canTend(s, fuel)) return false;
  s.res[fuel] -= 1;
  s.lamp.fuel = Math.min(fuelCeiling(s, fuel), s.lamp.fuel + LAMP[fuel]);
  if (fuel === "oil") noteFirstOil(s);
  return true;
}

export function visibleBuildings(s: GameState): BuildingDef[] {
  return buildings.filter(
    (b) => (!b.requires || b.requires(s)) && !(b.cap && (s.buildings[b.id] || 0) >= b.cap),
  );
}

export function canBuild(s: GameState, b: BuildingDef): boolean {
  if (!canAct(s)) return false;
  if (b.cap && (s.buildings[b.id] || 0) >= b.cap) return false;
  if (b.requires && !b.requires(s)) return false;
  return canAfford(s, costOf(s, b));
}

export function build(s: GameState, id: string): boolean {
  const b = buildingDef(id);
  if (!b || !canBuild(s, b)) return false;
  pay(s, costOf(s, b));
  s.buildings[b.id] = (s.buildings[b.id] || 0) + 1;
  b.onBuild?.(s);
  addLog(s, `You build a ${b.name.toLowerCase()}.`, "info");
  // put an idle person to work in the new building straight away
  const job = b.jobs && (Object.keys(b.jobs)[0] as JobId | undefined);
  if (job && idle(s) > 0 && assign(s, job, 1))
    addLog(s, `Someone starts work as a ${jobDef(job).name}.`, "info");
  return true;
}

export function jobSlots(s: GameState, j: JobId): number {
  return jobDef(j).slots(s);
}

export function canAssign(s: GameState, j: JobId, delta: 1 | -1): boolean {
  if (s.ending || s.scene || s.voyage) return false;
  if (delta > 0) return idle(s) > 0 && jobCount(s, j) < jobSlots(s, j);
  return jobCount(s, j) > 0;
}

export function assign(s: GameState, j: JobId, delta: 1 | -1): boolean {
  if (!canAssign(s, j, delta)) return false;
  s.jobs[j] = jobCount(s, j) + delta;
  return true;
}

export function sailCheck(s: GameState, id: string): { ok: boolean; reason?: string } {
  const loc = locationDef(id);
  if (!loc) return { ok: false, reason: "unknown" };
  if (!s.buildings.boat) return { ok: false, reason: "no boat" };
  if (s.seenEvents[id]) return { ok: false, reason: "visited" };
  if (loc.unlock && !loc.unlock(s)) return { ok: false, reason: loc.lockedText };
  if (!canAct(s)) return { ok: false, reason: "busy" };
  if (s.lamp.fuel <= 0) return { ok: false, reason: "light the lamp first — you need it to find your way home" };
  if (!canAfford(s, voyageCost(loc.dist))) return { ok: false, reason: "not enough supplies" };
  return { ok: true };
}

export function sail(s: GameState, id: string): boolean {
  const loc = locationDef(id);
  if (!loc || !sailCheck(s, id).ok) return false;
  pay(s, voyageCost(loc.dist));
  s.voyage = {
    dest: id,
    leg: "out",
    elapsed: 0,
    total: loc.dist * LEG_SECONDS,
    stormChecked: false,
    lostLight: false,
  };
  s.stats.voyages += 1;
  const keeper = jobCount(s, "keeper") > 0;
  addLog(s, `You push off toward ${loc.name.replace(/^The /, "the ")}.${keeper ? "" : " Nobody is minding the lamp."}`, keeper ? "info" : "warn");
  return true;
}

export function choose(s: GameState, index: number): boolean {
  const sc = currentScene(s);
  if (!sc || !s.scene) return false;
  const opt = visibleOptions(s, sc)[index];
  if (!opt || !canAfford(s, opt.cost)) return false;
  const eventId = s.scene.eventId;
  pay(s, opt.cost);
  opt.effect?.(s);
  if (s.ending) {
    s.scene = null;
    return true;
  }
  if (opt.goto) enterScene(s, eventId, opt.goto);
  else s.scene = null;
  return true;
}

/** Net production per second for display (excludes the lamp keeper). */
export function rates(s: GameState): Res {
  const g = idle(s);
  const press = jobCount(s, "presser");
  const eat = s.population * RATES.eat;
  return {
    wood: g * RATES.gatherer.wood + jobCount(s, "woodcutter") * RATES.woodcutter.wood,
    food: jobCount(s, "gardener") * RATES.gardener.food - eat,
    fish: jobCount(s, "fisher") * RATES.fisher.fish - press * RATES.presser.fishIn,
    oil: press * RATES.presser.oilOut,
  };
}

export { coastLocations, voyageCost };
