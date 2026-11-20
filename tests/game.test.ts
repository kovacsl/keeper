import { describe, it, expect, beforeEach, vi } from "vitest";
import { validateContent } from "../src/content/validate";
import { newState, migrateV1, load } from "../src/state";
import { setRng, addPeople, canAfford } from "../src/util";
import { advance, step, build, choose, currentScene, visibleOptions, assign, sail, gather, tend } from "../src/sim";
import { endings } from "../src/content/endings";
import { playBot, mulberry32 } from "./bot";
import type { GameState } from "../src/types";

function clearScenes(s: GameState, pick?: (labels: string[]) => number): void {
  let n = 0;
  while (s.scene && n++ < 30) {
    const opts = visibleOptions(s, currentScene(s)!);
    const firstAffordable = Math.max(0, opts.findIndex((o) => canAfford(s, o.cost)));
    const i = pick ? pick(opts.map((o) => o.label)) : firstAffordable;
    expect(choose(s, i)).toBe(true);
  }
}

beforeEach(() => setRng(mulberry32(42)));

describe("content", () => {
  it("is internally consistent", () => {
    expect(validateContent()).toEqual([]);
  });
});

describe("v1 blockers", () => {
  it("welcoming the first survivor does not soft-lock the economy", () => {
    const s = newState();
    s.res.wood = 200;
    step(s);
    clearScenes(s);
    build(s, "hut");
    step(s);
    expect(s.scene?.eventId).toBe("firstSurvivor");
    clearScenes(s); // wave them in
    expect(s.population).toBe(1);
    advance(s, 5);
    expect(build(s, "garden")).toBe(true); // auto-assigns the idle survivor
    expect(s.jobs.gardener).toBe(1);
    s.lamp.fuel = s.lamp.max;
    const before = s.logIdCounter;
    advance(s, 120);
    expect(s.population).toBeGreaterThanOrEqual(2);
    expect(s.logIdCounter - before).toBeLessThan(15); // no log flood
  });

  it("turning the first survivor away still lets others come", () => {
    const s = newState();
    s.res.wood = 200;
    step(s);
    clearScenes(s);
    build(s, "hut");
    step(s);
    clearScenes(s, (l) => Math.max(0, l.findIndex((x) => x.startsWith("Watch"))));
    expect(s.flags.turnedAwayFirst).toBe(true);
    for (let i = 0; i < 20; i++) {
      s.lamp.fuel = s.lamp.max;
      advance(s, 10);
      clearScenes(s);
    }
    expect(s.population).toBeGreaterThan(0);
    expect(s.pages).toContain(4); // the page still turns up
  });

  it("population is always a whole number", () => {
    const r = playBot({ seed: 3, maxSeconds: 900 });
    expect(Number.isInteger(r.s.population)).toBe(true);
  });

  it("the signal event can be completed and leads to the final choice", () => {
    const s = newState();
    s.seenEvents.intro = true;
    s.flags.openSeaAt = 0;
    s.t = 20;
    step(s);
    expect(s.scene?.eventId).toBe("signal");
    clearScenes(s);
    expect(s.flags.finalUnlocked).toBe(true);
    step(s);
    expect(s.scene?.eventId).toBe("finalChoice");
  });

  it("migrates a v1 save frozen on the broken signal scene", () => {
    const v1 = {
      version: 1, t: 900, phase: 3, location: "coast",
      res: { wood: 50, oil: 12, food: 30, fish: 4 },
      lamp: { fuel: 40, max: 100 }, population: 2.73,
      buildings: { hut: 2, woodcutter: 1, dock: 1, press: 1, lookout: 1, boat: 1 },
      items: { page_1: true, page_4: true, page_7: true }, flags: { openSeaAt: 850, relitNearest: true },
      log: [], scene: { eventId: "signal", sceneId: "answered" }, cooldowns: {},
      seenEvents: { intro: true, firstSurvivor: true, loc_open_sea: true, signal: true },
      ending: null, logIdCounter: 10, nextFlavor: 0,
    };
    const s = migrateV1(v1);
    expect(s.scene).toBeNull();
    expect(s.population).toBe(3);
    expect(s.buildings.woodshed).toBe(1);
    expect(s.pages).toEqual([1, 4, 7]);
    expect(s.seenEvents.signal).toBeUndefined(); // will replay correctly
    step(s);
    expect(s.scene?.eventId).toBe("signal");
  });
});

describe("lamp", () => {
  it("people leave when the lamp stays dark", () => {
    const s = newState();
    s.seenEvents.intro = true;
    s.seenEvents.lampOut = true;
    s.buildings.hut = 3;
    s.phase = 2;
    addPeople(s, 4);
    s.res.food = 1000;
    s.lamp.fuel = 0;
    advance(s, 100);
    expect(s.population).toBeLessThan(4);
  });

  it("a lamp keeper keeps the lamp lit with oil while you are away", () => {
    const s = newState();
    Object.assign(s.seenEvents, { intro: true, firstSurvivor: true });
    s.buildings = { hut: 2, boat: 1 };
    s.phase = 3;
    addPeople(s, 1);
    assign(s, "keeper", 1);
    s.res = { wood: 0, food: 200, fish: 0, oil: 60 };
    expect(sail(s, "loc_village")).toBe(true);
    advance(s, 300);
    expect(s.lamp.fuel).toBeGreaterThan(0);
  });

  it("oil burns four times longer than wood", () => {
    const s = newState();
    s.seenEvents.intro = true;
    s.res = { wood: 1, food: 0, fish: 0, oil: 1 };
    s.lamp.fuel = 0;
    gather(s); // no-op check that actions work when not in a scene
    s.lamp.fuel = 0;
    tend(s, "wood");
    expect(s.lamp.fuel).toBe(10);
    tend(s, "oil");
    expect(s.lamp.fuel).toBe(50);
  });
});

describe("coast", () => {
  it("sailing costs supplies and needs a lit lamp", () => {
    const s = newState();
    s.seenEvents.intro = true;
    s.buildings = { hut: 1, boat: 1 };
    s.res = { wood: 0, food: 0, fish: 0, oil: 0 };
    expect(sail(s, "loc_village")).toBe(false);
    s.res = { wood: 0, food: 4, fish: 0, oil: 2 };
    s.lamp.fuel = 0;
    expect(sail(s, "loc_village")).toBe(false);
    s.lamp.fuel = 50;
    expect(sail(s, "loc_village")).toBe(true);
    expect(s.res.food).toBe(0);
  });

  it("the open sea is locked until the far lighthouse and enough pages", () => {
    const s = newState();
    s.buildings = { hut: 1, boat: 1 };
    s.res = { wood: 0, food: 100, fish: 0, oil: 100 };
    s.lamp.fuel = 100;
    s.seenEvents.intro = true;
    expect(sail(s, "loc_open_sea")).toBe(false);
    expect(sail(s, "loc_far")).toBe(false);
  });
});

describe("full playthroughs", () => {
  for (const ending of ["keep", "let", "sail"] as const) {
    it(`a reasonable player reaches "${ending}"`, () => {
      const r = playBot({ seed: 7, ending, prefer: ["Hold up", "Relight", "Burn the lamp", "Push through", "Ask", "Let them keep", "Guard the lamp", "Hide", "Douse"] });
      expect(r.s.ending).toBe(ending);
      expect(r.seconds).toBeLessThan(45 * 60);
      expect(r.maxLogPerMinute).toBeLessThan(40);
      expect(endings[ending].getText(r.s).length).toBeGreaterThan(100);
    });
  }

  it("completes across many seeds and both first-survivor choices", () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const r = playBot({ seed, welcomeFirst: seed % 2 === 0 });
      expect(r.s.ending, `seed ${seed}`).toBeTruthy();
      times.push(r.seconds);
    }
    times.sort((a, b) => a - b);
    // eslint-disable-next-line no-console
    console.log("playthrough minutes: min", (times[0] / 60).toFixed(1), "median", (times[10] / 60).toFixed(1), "max", (times[19] / 60).toFixed(1));
  });
});

describe("lamp fuel story", () => {
  it("wood only lights the lamp to 60%; oil goes to full", () => {
    const s = newState();
    s.seenEvents.intro = true;
    s.res = { wood: 50, food: 0, fish: 0, oil: 5 };
    s.lamp.fuel = 0;
    while (tend(s, "wood")) {}
    expect(s.lamp.fuel).toBe(60);
    expect(s.res.wood).toBe(44);
    expect(tend(s, "oil")).toBe(true);
    expect(s.lamp.fuel).toBe(100);
    expect(s.flags.firstOil).toBe(true);
  });
  it("preserves existing v2 saves and applies the new fuel rules", () => {
    const old = newState();
    old.seenEvents.intro = true;
    old.lamp.fuel = 85;
    old.res.wood = 5;
    old.res.oil = 1;
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "keeper_save_v2" ? JSON.stringify(old) : null });
    try {
      const restored = load();
      expect(restored).not.toBeNull();
      expect(restored!.lamp.fuel).toBe(85); // Existing fuel above the new wood ceiling is preserved.
      expect(tend(restored!, "wood")).toBe(false);
      expect(restored!.lamp.fuel).toBe(85);
      restored!.lamp.fuel = 75;
      expect(tend(restored!, "oil")).toBe(true);
      expect(restored!.lamp.fuel).toBe(100);
      expect(restored!.flags.firstOil).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("the assigned keeper respects the wood cap and records first oil", () => {
    const s = newState();
    Object.assign(s.seenEvents, { intro: true, firstSurvivor: true, lampOut: true });
    s.buildings.hut = 1;
    s.population = 1;
    s.jobs.keeper = 1;
    s.res = { wood: 2, food: 10, fish: 0, oil: 0 };
    s.lamp.fuel = 50;
    s.timers.keeper = 2;
    step(s);
    expect(s.res.wood).toBe(1);
    expect(s.lamp.fuel).toBeLessThanOrEqual(60);
    s.timers.keeper = 2;
    step(s);
    expect(s.res.wood).toBe(1);
    s.res.oil = 1;
    s.lamp.fuel = 40;
    s.timers.keeper = 2;
    step(s);
    expect(s.res.oil).toBe(0);
    expect(s.lamp.fuel).toBeGreaterThan(60);
    expect(s.flags.firstOil).toBe(true);
    expect(s.log.filter((entry) => entry.text.startsWith("Oil in the reservoir.")).length).toBe(1);
  });

});
