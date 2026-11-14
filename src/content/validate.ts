import { events } from "./events";
import { randomEvents } from "./random";
import { coastLocations } from "./coast";
import { buildings } from "./buildings";
import { PAGES, PAGE_COUNT } from "./pages";
import { endings } from "./endings";
import { RES_KEYS } from "../types";

/** Returns a list of content errors. Empty list = content is consistent. */
export function validateContent(): string[] {
  const errs: string[] = [];
  const all = [...events, ...randomEvents];
  const ids = new Set<string>();

  for (const ev of all) {
    if (ids.has(ev.id)) errs.push(`duplicate event id ${ev.id}`);
    ids.add(ev.id);
    if (!ev.scenes[ev.start]) errs.push(`${ev.id}: start scene "${ev.start}" missing`);
    if ((ev.kind === "story" || ev.kind === "random") && !ev.gate)
      errs.push(`${ev.id}: ${ev.kind} event needs a gate`);
    for (const [sid, sc] of Object.entries(ev.scenes)) {
      if (!Array.isArray(sc.options) || sc.options.length === 0)
        errs.push(`${ev.id}.${sid}: scene has no options`);
      if (sc.options?.length && sc.options.every((o) => o.show))
        errs.push(`${ev.id}.${sid}: every option is conditional — scene could have no buttons`);
      for (const o of sc.options ?? []) {
        if (o.goto && !ev.scenes[o.goto]) errs.push(`${ev.id}.${sid}: goto "${o.goto}" missing`);
        for (const k of Object.keys(o.cost ?? {}))
          if (!RES_KEYS.includes(k as never)) errs.push(`${ev.id}.${sid}: bad cost key ${k}`);
      }
      // a scene whose only options cost something can soft-lock a player who can't pay
      if (sc.options?.length && sc.options.every((o) => o.cost))
        errs.push(`${ev.id}.${sid}: every option has a cost — needs a free way out`);
    }
  }
  for (const loc of coastLocations) {
    const ev = all.find((e) => e.id === loc.id);
    if (!ev) errs.push(`location ${loc.id} has no event`);
    else if (ev.kind !== "location") errs.push(`location ${loc.id} event must be kind "location"`);
  }
  for (const b of buildings)
    for (const k of Object.keys(b.cost))
      if (!RES_KEYS.includes(k as never)) errs.push(`building ${b.id}: bad cost key ${k}`);
  for (let i = 1; i <= PAGE_COUNT; i++) if (!PAGES[i]) errs.push(`page ${i} missing text`);
  for (const id of ["keep", "let", "sail"] as const) if (!endings[id]) errs.push(`ending ${id} missing`);
  return errs;
}
