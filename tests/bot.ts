import type { EndingId, GameState, JobId } from "../src/types";
import { newState, idle, jobCount } from "../src/state";
import { setRng } from "../src/util";
import {
  STEP, step, gather, tend, build, assign, sail, choose, currentScene,
  visibleOptions, sailCheck, coastLocations, jobSlots, canBuild,
} from "../src/sim";
import { buildingDef } from "../src/content/buildings";
import { canAfford } from "../src/util";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BotOptions {
  seed?: number;
  ending?: EndingId;
  welcomeFirst?: boolean;
  maxSeconds?: number;
  /** label substrings preferred when choosing scene options */
  prefer?: string[];
}

export interface BotResult {
  s: GameState;
  seconds: number;
  maxLogPerMinute: number;
  scenes: string[];
}

const BUILD_ORDER = ["hut", "garden", "hut", "dock", "woodshed", "press", "hut", "garden", "lookout", "hut", "dock", "boat", "reservoir", "hut", "garden"];
const JOB_PRIORITY: JobId[] = ["gardener", "keeper", "fisher", "presser", "woodcutter", "lookout"];

/** A reasonable, not optimal, player. Acts once per second of game time. */
export function playBot(o: BotOptions = {}): BotResult {
  setRng(mulberry32(o.seed ?? 1));
  const s = newState();
  const maxT = o.maxSeconds ?? 3600;
  const scenes: string[] = [];
  let lastMinute = 0;
  let logAtMinute = 0;
  let maxLogPerMinute = 0;
  let nextAct = 0;

  while (!s.ending && s.t < maxT) {
    if (s.scene) {
      scenes.push(`${s.scene.eventId}.${s.scene.sceneId}`);
      const sc = currentScene(s)!;
      const opts = visibleOptions(s, sc);
      let idx = -1;
      if (s.scene.eventId === "finalChoice") {
        const want = { keep: "Keep", let: "Let", sail: "Sail" }[o.ending ?? "keep"];
        idx = opts.findIndex((x) => x.label.startsWith(want));
      } else if (s.scene.eventId === "firstSurvivor" && s.scene.sceneId === "arrive") {
        idx = o.welcomeFirst === false ? 1 : 0;
      } else {
        for (const p of o.prefer ?? []) {
          idx = opts.findIndex((x) => x.label.includes(p) && canAfford(s, x.cost));
          if (idx >= 0) break;
        }
        if (idx < 0) idx = opts.findIndex((x) => canAfford(s, x.cost));
      }
      if (idx < 0) throw new Error(`stuck: no affordable option in ${s.scene.eventId}.${s.scene.sceneId}`);
      if (!choose(s, idx)) throw new Error(`choose failed in ${s.scene.eventId}.${s.scene.sceneId}`);
      if (scenes.length > 500) throw new Error("scene loop");
      continue;
    }

    step(s);

    if (s.t >= nextAct && !s.scene && !s.voyage) {
      nextAct = s.t + 1;
      act(s);
    }
    if (s.t - lastMinute >= 60) {
      maxLogPerMinute = Math.max(maxLogPerMinute, s.logIdCounter - logAtMinute);
      logAtMinute = s.logIdCounter;
      lastMinute = s.t;
    }
  }
  return { s, seconds: s.t, maxLogPerMinute, scenes };
}

function act(s: GameState): void {
  gather(s);
  const b = s.lamp.fuel / s.lamp.max;
  if (b < 0.7) {
    if (s.res.oil >= 3 && s.lamp.fuel <= s.lamp.max - 40) tend(s, "oil");
    else if (s.res.wood >= 1) tend(s, "wood");
  }

  // like a player watching the rates: stop pressing when fish is needed elsewhere
  const needFish = !s.buildings.boat && (s.buildings.lookout || 0) > 0 && s.res.fish < 25;
  if ((needFish || (s.res.fish < 2 && s.res.oil > 40)) && jobCount(s, "presser") > 0) assign(s, "presser", -1);

  // feed people first: if food is falling and there is a free garden post, use it
  for (const j of JOB_PRIORITY) {
    while (idle(s) > 0 && jobCount(s, j) < jobSlots(s, j)) {
      if (j === "presser" && (needFish || s.res.fish < 5)) break;
      if (!assign(s, j, 1)) break;
    }
  }

  for (const id of BUILD_ORDER) {
    const def = buildingDef(id)!;
    const have = s.buildings[id] || 0;
    const wanted = BUILD_ORDER.slice(0, BUILD_ORDER.indexOf(id) + 1).filter((x) => x === id).length;
    if (have >= BUILD_ORDER.filter((x) => x === id).length) continue;
    if (have >= wanted && id !== "hut") continue;
    if (canBuild(s, def)) {
      build(s, id);
      break;
    }
    if (def.requires?.(s) !== false && have < wanted) break; // save up for it
  }

  if (s.buildings.boat && jobCount(s, "keeper") > 0) {
    for (const loc of coastLocations) {
      if (sailCheck(s, loc.id).ok && s.lamp.fuel / s.lamp.max > 0.6) {
        sail(s, loc.id);
        break;
      }
    }
  }
}

export { STEP };
