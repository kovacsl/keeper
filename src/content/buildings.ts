import type { BuildingDef, GameState, Res } from "../types";
import { RES_KEYS } from "../types";
import { addLog } from "../util";

export const buildings: BuildingDef[] = [
  {
    id: "hut",
    name: "Hut",
    desc: "Two beds. People only stay if there is somewhere to sleep.",
    cost: { wood: 10 },
    costGrowth: 0.5,
    cap: 10,
    onBuild: (s) => {
      if (s.phase < 2) s.phase = 2;
    },
  },
  {
    id: "garden",
    name: "Garden",
    desc: "Grow what the salt did not kill. 2 gardener posts.",
    cost: { wood: 15 },
    costGrowth: 0.5,
    cap: 4,
    requires: (s) => (s.buildings.hut || 0) >= 1,
    jobs: { gardener: 2 },
  },
  {
    id: "dock",
    name: "Fishing Dock",
    desc: "Fish from the shallows. 2 fisher posts.",
    cost: { wood: 15 },
    costGrowth: 0.5,
    cap: 4,
    requires: (s) => (s.buildings.hut || 0) >= 1,
    jobs: { fisher: 2 },
  },
  {
    id: "woodshed",
    name: "Woodshed",
    desc: "Someone to drag the big timber up from the tide line. 2 woodcutter posts.",
    cost: { wood: 20 },
    costGrowth: 0.5,
    cap: 3,
    requires: (s) => (s.buildings.hut || 0) >= 1,
    jobs: { woodcutter: 2 },
  },
  {
    id: "press",
    name: "Oil Press",
    desc: "Renders fish into lamp oil. Only oil makes the lamp truly bright, and it burns four times longer than wood. 2 presser posts.",
    cost: { wood: 30, fish: 10 },
    costGrowth: 0.5,
    cap: 2,
    requires: (s) => (s.buildings.dock || 0) >= 1,
    jobs: { presser: 2 },
  },
  {
    id: "lookout",
    name: "Lookout Tower",
    desc: "A watcher sees boats and weather early. More people find the light.",
    cost: { wood: 30, oil: 5 },
    cap: 1,
    requires: (s) => s.population >= 2,
    jobs: { lookout: 1 },
  },
  {
    id: "reservoir",
    name: "Lamp Reservoir",
    desc: "A bigger tank for the lamp. +50 capacity.",
    cost: { wood: 40, oil: 10 },
    costGrowth: 0.5,
    cap: 2,
    requires: (s) => (s.buildings.press || 0) >= 1,
    onBuild: (s) => {
      s.lamp.max += 50;
    },
  },
  {
    id: "boat",
    name: "Boat",
    desc: "Something sturdy enough to follow the coast.",
    cost: { wood: 60, fish: 20, oil: 20 },
    cap: 1,
    requires: (s) => (s.buildings.lookout || 0) >= 1,
    onBuild: (s) => {
      s.phase = 3;
      addLog(s, "The boat sits low in the water. The coast is waiting.", "story");
    },
  },
];

export function buildingDef(id: string): BuildingDef | undefined {
  return buildings.find((b) => b.id === id);
}

export function costOf(s: GameState, b: BuildingDef): Partial<Res> {
  const n = s.buildings[b.id] || 0;
  const g = 1 + (b.costGrowth ?? 0) * n;
  const out: Partial<Res> = {};
  for (const k of RES_KEYS) {
    const v = b.cost[k];
    if (v) out[k] = Math.round(v * g);
  }
  return out;
}
