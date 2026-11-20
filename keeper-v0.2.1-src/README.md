# Keeper

A narrative incremental game in the A Dark Room tradition. You wake in a lighthouse with a dying lamp, a torn logbook and a shore full of driftwood. The light is the only thing that brings people — and it brings the wrong people too.

```
npm install
npm run dev      # play
npm test         # content validation + simulated playthroughs
npm run build    # typecheck + production build
```

## Structure

| file | role |
|---|---|
| `src/sim.ts` | fixed-step simulation (0.1 s) and every player action; no DOM |
| `src/render.ts` | DOM rendering with string-diffed regions and one delegated click handler |
| `src/main.ts` | boot, game loop (fixed-step accumulator, 60 s catch-up cap), saving |
| `src/state.ts` | new game, save/load, v1 → v2 save migration |
| `src/util.ts` | shared helpers, injectable RNG |
| `src/content/*` | buildings, jobs, coast, story/coast events, random events, pages, endings, flavour |
| `src/content/validate.ts` | content checker (missing scenes, empty options, cost-only exits…) — runs at dev boot and in tests |
| `tests/` | vitest suite + `bot.ts`, a scripted player that completes the game |

## What changed from 0.1

**Blockers fixed**
- Signal event crashed the render loop (scenes without `options`) → every ending was unreachable. Fixed, and the validator now rejects such scenes.
- Fractional population + `Math.floor` workers soft-locked the economy at the first survivor and flooded the log (~50 lines/s). Population is now whole people with hunger (25 s) and darkness (40 s) grace timers.
- `phase` never reached 2, hiding food/fish/oil/people. Resources now reveal individually as they first appear.
- Frame-rate-dependent tick (auto-tend once per frame, all-or-nothing starvation on a 60 s frame) → fixed 0.1 s steps.
- `npm run build` failed (TS2353 ×2, unused local). Clean now; `flags` is a typed interface so typos fail at compile time.
- Options that cost resources the player didn't have were free (`Math.max(0, …)`). Options now declare `cost` and are disabled when unaffordable.
- Cave survivors exceeded the population cap → they now wait by the door until there are beds.
- v1 saves (including ones frozen on the broken scene) migrate instead of being wiped.

**New systems**
- **Lamp is the core resource.** The previous keeper's oil ran out; he rigged a driftwood brazier under the lens. Wood (+10 fuel) can only light the lamp to 60% — the mark on the lamp bar. Only oil (+40) brings it to full brightness, which is what draws people fastest. Feeding is refused when it would waste most of a log or jar. Starts dim (30%). Brightness drives how often people find you; a dark lamp makes people leave. Reservoir upgrades raise capacity.
- **Worker posts** (People tab): lamp keeper, gardener, fisher, woodcutter, presser, lookout; idle people gather driftwood. New buildings auto-staff one idle person. Net rates per second are shown.
- **Coast voyages** cost food and oil, take real time (10 s per distance unit each way), need a lit lamp to leave, and run slower if the lamp goes out behind you. Distance-3+ trips can hit a storm. The Far Lighthouse unlocks after 3 places; the Open Sea needs it plus 6 logbook pages.
- **Logbook**: 11 pages with a through-line about the previous keeper(s), found across shore events, arrivals and the coast. Viewable in the Logbook tab.
- **Village events** on a random scheduler: a ship running for the rocks, storms (lamp vs woodpile), an oil thief, a request to dim the light, raiders drawn by the light, a bottle on the tide, plus small windfalls/spoilage.
- **Endings** echo far more choices (ship, thief, dimming, first survivor, cave, far lighthouse, signal) and show a stats line.

## Balance knobs
`LAMP`, `GATHER` in `sim.ts`; `RATES` in `content/jobs.ts`; building costs/`costGrowth` in `content/buildings.ts`; `LEG_SECONDS`, `PAGES_FOR_OPEN_SEA`, `voyageCost` in `content/coast.ts`. The bot finishes in ~15 min game time on every tested seed; expect 18–25 min for a first human playthrough.

## 0.2.1
- Story and mechanics now agree on the lamp fuel: intro, margin note, page 8 and the first survivor explain the wood brazier; wood caps at 60%, oil reaches 100%. Bot playthroughs now take ~15 min.
