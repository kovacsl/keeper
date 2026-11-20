import type { GameState, LogEntry, JobId, Res, ResKey } from "./types";
import { RES_KEYS } from "./types";

// Injectable RNG so tests can be deterministic.
let rand: () => number = Math.random;
export function setRng(fn: () => number): void {
  rand = fn;
}
export function random(): number {
  return rand();
}
export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}
export function between(a: number, b: number): number {
  return a + rand() * (b - a);
}

export function addLog(s: GameState, text: string, type?: LogEntry["type"]): void {
  s.log.push({ id: s.logIdCounter++, text, type });
  if (s.log.length > 200) s.log = s.log.slice(-200);
}

export function addRes(s: GameState, delta: Partial<Res>): void {
  for (const k of RES_KEYS) {
    const v = delta[k];
    if (!v) continue;
    s.res[k] = Math.max(0, s.res[k] + v);
    if (s.res[k] > 0) s.seenRes[k] = true;
  }
}

export function canAfford(s: GameState, cost: Partial<Res> | undefined): boolean {
  if (!cost) return true;
  for (const k of RES_KEYS) if ((cost[k] ?? 0) > s.res[k] + 1e-9) return false;
  return true;
}

export function pay(s: GameState, cost: Partial<Res> | undefined): void {
  if (!cost) return;
  for (const k of RES_KEYS) if (cost[k]) s.res[k] = Math.max(0, s.res[k] - cost[k]!);
}

export function formatCost(cost: Partial<Res>): string {
  return (Object.entries(cost) as [ResKey, number][])
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${v} ${k}`)
    .join(" · ");
}

export function maxPop(s: GameState): number {
  return (s.buildings.hut || 0) * 2;
}

export function room(s: GameState): number {
  return Math.max(0, maxPop(s) - s.population);
}

/** Adds people; those without a bed wait outside and move in when a hut is built. */
export function addPeople(s: GameState, n: number): { housed: number; waiting: number } {
  const housed = Math.min(n, room(s));
  s.population += housed;
  s.waiting += n - housed;
  s.stats.arrivals += n;
  s.stats.maxPop = Math.max(s.stats.maxPop, s.population);
  return { housed, waiting: n - housed };
}

// Who leaves first when someone has to go: idle people, then the least critical jobs.
const LEAVE_ORDER: JobId[] = ["lookout", "woodcutter", "presser", "fisher", "gardener", "keeper"];

export function removePerson(s: GameState): boolean {
  if (s.population <= 0) return false;
  s.population -= 1;
  s.stats.departures += 1;
  reconcileJobs(s);
  return true;
}

export function reconcileJobs(s: GameState): void {
  let assigned = 0;
  for (const v of Object.values(s.jobs)) assigned += v ?? 0;
  let over = assigned - s.population;
  for (const j of LEAVE_ORDER) {
    if (over <= 0) break;
    const have = s.jobs[j] ?? 0;
    const take = Math.min(have, over);
    s.jobs[j] = have - take;
    over -= take;
  }
}

export function givePage(s: GameState, n: number): boolean {
  if (s.pages.includes(n)) return false;
  s.pages.push(n);
  s.pages.sort((a, b) => a - b);
  return true;
}

export function brightness(s: GameState): number {
  return s.lamp.max > 0 ? s.lamp.fuel / s.lamp.max : 0;
}

export function lampWord(s: GameState): string {
  const b = brightness(s);
  if (s.lamp.fuel <= 0) return "dark";
  if (b < 0.25) return "guttering";
  if (b < 0.6) return "dim";
  if (b < 0.85) return "steady";
  return "bright";
}
