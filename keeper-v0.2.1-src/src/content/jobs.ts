import type { GameState, JobDef, JobId } from "../types";
import { buildings } from "./buildings";

function slotsFromBuildings(s: GameState, job: JobId): number {
  let n = 0;
  for (const b of buildings) {
    const per = b.jobs?.[job];
    if (per) n += per * (s.buildings[b.id] || 0);
  }
  return n;
}

/** Rates are per worker per second. Idle people gather driftwood. */
export const RATES = {
  gatherer: { wood: 0.15 },
  woodcutter: { wood: 0.5 },
  gardener: { food: 0.3 },
  fisher: { fish: 0.3 },
  presser: { fishIn: 0.4, oilOut: 0.2 },
  eat: 0.05,
};

export const jobs: JobDef[] = [
  {
    id: "keeper",
    name: "lamp keeper",
    desc: "tends the lamp — oil first; wood keeps the brazier going (dimmer)",
    slots: (s) => ((s.buildings.hut || 0) > 0 ? 1 : 0),
  },
  {
    id: "gardener",
    name: "gardener",
    desc: `+${RATES.gardener.food} food/s`,
    slots: (s) => slotsFromBuildings(s, "gardener"),
  },
  {
    id: "fisher",
    name: "fisher",
    desc: `+${RATES.fisher.fish} fish/s`,
    slots: (s) => slotsFromBuildings(s, "fisher"),
  },
  {
    id: "woodcutter",
    name: "woodcutter",
    desc: `+${RATES.woodcutter.wood} wood/s`,
    slots: (s) => slotsFromBuildings(s, "woodcutter"),
  },
  {
    id: "presser",
    name: "presser",
    desc: `${RATES.presser.fishIn} fish → ${RATES.presser.oilOut} oil /s`,
    slots: (s) => slotsFromBuildings(s, "presser"),
  },
  {
    id: "lookout",
    name: "lookout",
    desc: "more arrivals, warns of storms",
    slots: (s) => slotsFromBuildings(s, "lookout"),
  },
];

export function jobDef(id: JobId): JobDef {
  return jobs.find((j) => j.id === id)!;
}
