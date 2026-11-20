import type { GameState, LocationDef, Res } from "../types";

/** Seconds per unit of distance, each way. */
export const LEG_SECONDS = 10;
export const PAGES_FOR_OPEN_SEA = 6;

export const coastLocations: LocationDef[] = [
  { id: "loc_village", name: "The Village", dist: 1 },
  { id: "loc_nearest", name: "The Nearest Lighthouse", dist: 2 },
  { id: "loc_wreck", name: "The Wreck", dist: 2 },
  { id: "loc_cave", name: "The Cave", dist: 2 },
  { id: "loc_ruin", name: "The Ruin", dist: 3 },
  {
    id: "loc_far",
    name: "The Far Lighthouse",
    dist: 4,
    unlock: (s) => visitedCount(s) >= 3,
    lockedText: "too far — learn the coast first (3 places)",
  },
  {
    id: "loc_open_sea",
    name: "The Open Sea",
    dist: 5,
    unlock: (s) => !!s.seenEvents.loc_far && s.pages.length >= PAGES_FOR_OPEN_SEA,
    lockedText: `needs the far lighthouse and ${PAGES_FOR_OPEN_SEA} logbook pages`,
  },
];

export function visitedCount(s: GameState): number {
  return coastLocations.filter((l) => s.seenEvents[l.id]).length;
}

/** Food for the crew and oil for the boat's lantern. */
export function voyageCost(dist: number): Partial<Res> {
  return { food: 4 * dist, oil: 2 * dist };
}

export function locationDef(id: string): LocationDef | undefined {
  return coastLocations.find((l) => l.id === id);
}
