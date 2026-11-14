import type { EndingDef, EndingId, GameState } from "../types";
import { PAGE_COUNT } from "./pages";

function days(s: GameState): number {
  // one in-game day ≈ one minute of play
  return Math.max(1, Math.round(s.t / 60));
}

function tail(s: GameState): string[] {
  return s.pages.length >= PAGE_COUNT ? ["The logbook is whole now. Every page in the same hand."] : [];
}

export function endingStats(s: GameState): string {
  return `${days(s)} days kept · ${s.stats.arrivals} came · ${s.stats.departures} left · ${s.stats.voyages} voyages · ${s.pages.length}/${PAGE_COUNT} pages`;
}

export const endings: Record<EndingId, EndingDef> = {
  keep: {
    title: "KEEP IT ON",
    getText: (s) => {
      const p = [
        "You tend the lamp. The oil is low, but it is enough. It is enough for tonight.",
        "You do not know who will see it. You do not know if anyone will.",
        "You keep it on.",
      ];
      if (s.flags.metFisher)
        p.push("The first one who came carries the oil up the stairs now. They do not need to be asked.");
      if (s.flags.relitNearest) p.push("On the horizon, another light burns. You are not the only one.");
      if (s.flags.rangBell) p.push("Below, on the shore, someone is looking up.");
      if (s.flags.savedShip) p.push("Sometimes, far out, a ship turns away from the rocks. You never learn their names.");
      if (s.flags.shipLost) p.push("There is still timber from the ship in the walls of the huts.");
      if (s.flags.thiefSpared) p.push("In the old house, a candle burns in the window. Two lights, then. One for everyone. One for him.");
      if (s.flags.dimmed) p.push("After midnight, you turn it low, as you promised. It is still on.");
      if (s.flags.turnedAwayFirst) p.push("The sea is quiet. You try not to think of the one you turned away.");
      p.push("You open the logbook to a clean page and write: Day one of my tenure.");
      p.push("— M.");
      return [...p, ...tail(s)].join("\n\n");
    },
  },
  let: {
    title: "LET IT GO",
    getText: (s) => {
      const p = [
        "You let the light go out.",
        "The sea is very dark. No one comes. Maybe no one was ever going to come.",
      ];
      if (s.population > 0)
        p.push(
          s.population === 1
            ? "The one who stayed watches you close the door. They do not ask where you are going."
            : `The ${s.population} who stayed watch you close the door. Some of them will try to light it again. You hope they do not. You hope they do.`,
        );
      p.push("In the morning, you leave. You do not look back.");
      if (s.flags.answer === "for_whoever")
        p.push("The lookout does not follow you. She stays at the base of the stairs, watching the dark.");
      if (s.flags.farWarm) p.push("Somewhere up the coast, a lamp is cooling. Now two are.");
      return [...p, ...tail(s)].join("\n\n");
    },
  },
  sail: {
    title: "SAIL OUT",
    getText: (s) => {
      const p = [
        "You leave the light burning behind you.",
        "You sail toward whatever it was you heard. You do not know if you will find it. You do not know if you will come back.",
      ];
      if ((s.jobs.keeper || 0) > 0 || s.population > 0)
        p.push("Someone else climbs the stairs now. The light is still on.");
      else p.push("The light is still on. For a while.");
      if (s.flags.answeredSignal)
        p.push("Behind you, the lamp answers. Long, long, long. Short, short. You do not turn to look.");
      if (s.flags.farWarm)
        p.push("You pass the far lighthouse. Its lamp is cold now. You understand, finally, who warmed it last.");
      if (s.flags.caveFled) p.push("Near the point, a fire in a cave mouth. You keep going.");
      return [...p, ...tail(s)].join("\n\n");
    },
  },
};
