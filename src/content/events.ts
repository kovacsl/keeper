import type { EventDef, GameState } from "../types";
import { addLog, addPeople, addRes, givePage, room } from "../util";
import { PAGE_COUNT } from "./pages";

export function findPage(s: GameState, n: number): void {
  if (givePage(s, n))
    addLog(s, `A logbook page. Page ${n}. (${s.pages.length}/${PAGE_COUNT})`, "story");
}

function joinText(s: GameState, n: number, verb = "follow you home"): string {
  const r = room(s);
  if (r >= n) return `${n === 1 ? "One of them" : `${n} of them`} ${verb}.`;
  if (r === 0) return `${n} of them ${verb}. There are no beds. They will sleep by the door until you build more.`;
  return `${n} of them ${verb}. There are beds for ${r}. The others will wait by the door.`;
}

export const events: EventDef[] = [
  // ════════════ SHORE STORY ════════════
  {
    id: "intro",
    kind: "story",
    once: true,
    gate: () => true,
    start: "wake",
    scenes: {
      wake: {
        text: "You wake at the base of the lighthouse.\n\nYou do not remember arriving.\n\nAbove you, the lamp is burning. It is very dim.",
        options: [{ label: "Climb the stairs", goto: "lamp" }],
      },
      lamp: {
        text: "The lamp is old. The oil reservoir is bone dry.\n\nSomeone has wedged an iron brazier under the lens and fed it driftwood. A few embers are still glowing. That is all the light there is.\n\nThere is a desk. There is a logbook. There is a window.\n\nBeyond the window, the sea. Below it, a shore full of driftwood.",
        options: [{ label: "Read the logbook", goto: "desk" }],
      },
      desk: {
        text: 'The handwriting is careful. Most of the pages have been torn out.\n\n"Day one of my tenure. The lamp is old but it burns. I have oil for six months. I will need to find more."\n\nSix months were a long time ago. Lower down, in a hurried hand, someone has written in the margin: "Oil gone. Burning wood under the lens. It is not the same."\n\nYou close the book. The embers are fading.',
        effect: (s) => {
          givePage(s, 1);
        },
        options: [
          {
            label: "Go down to the shore",
            effect: (s) => addLog(s, "The brazier needs wood. There is driftwood on the shore. A wood fire will keep the lamp alive, but only oil will make it bright.", "story"),
          },
        ],
      },
    },
  },
  {
    id: "lampOut",
    kind: "story",
    once: true,
    gate: (s) => s.lamp.fuel <= 0 && !s.voyage,
    start: "dark",
    scenes: {
      dark: {
        text: "The lamp goes out.\n\nThe room is dark. The sea is dark. Everything is dark.",
        options: [{ label: "Find the flint", goto: "relight" }],
      },
      relight: {
        text: "You find the flint. The wick is dry. You coax it back.\n\nThe light returns. It is smaller than before.\n\nNext time there may be no flint. Next time, people may not wait for it.",
        effect: (s) => {
          s.lamp.fuel = 15;
        },
        options: [{ label: "Keep it burning" }],
      },
    },
  },
  {
    id: "firstSurvivor",
    kind: "story",
    once: true,
    gate: (s) => (s.buildings.hut || 0) >= 1 && s.lamp.fuel > 0,
    start: "arrive",
    scenes: {
      arrive: {
        text: "A figure stumbles up the path from the water.\n\nThey are soaked. They are shaking.\n\nThey saw the light.",
        options: [
          {
            label: "Wave them in",
            effect: (s) => {
              s.flags.metFisher = true;
              addPeople(s, 1);
              addRes(s, { food: 12 });
            },
            goto: "welcomed",
          },
          {
            label: "Watch from the window",
            effect: (s) => {
              s.flags.turnedAwayFirst = true;
            },
            goto: "watched",
          },
        ],
      },
      welcomed: {
        text: '"I saw the light," they say. "I rowed toward it. My boat is gone. I have a little dried fish and two hands. Put me to work. If you want it brighter, you need oil. Fish oil burns. Get a dock and a press."\n\nA page falls from their coat. "Found it in a boat. Thought it might matter."',
        effect: (s) => findPage(s, 4),
        options: [
          {
            label: "Show them where to sleep",
            effect: (s) => {
              s.flags.hintPeople = true;
              addLog(s, "They wait to be told what to do. (People)", "info");
            },
          },
        ],
      },
      watched: {
        text: "They stand at the door for a long time.\n\nThen they turn and walk back toward the water.\n\nThe light stays on. Others will see it.",
        options: [{ label: "Return to work" }],
      },
    },
  },
  {
    id: "lookoutQuestion",
    kind: "story",
    once: true,
    gate: (s) => (s.jobs.lookout || 0) >= 1,
    start: "ask",
    scenes: {
      ask: {
        text: 'The lookout finds you at the top of the stairs.\n\n"Why are we doing this? The light, I mean. Who is it for?"',
        options: [
          {
            label: '"For whoever sees it."',
            effect: (s) => {
              s.flags.answer = "for_whoever";
            },
            goto: "a",
          },
          {
            label: '"For the ships that used to come."',
            effect: (s) => {
              s.flags.answer = "for_ships";
            },
            goto: "b",
          },
          {
            label: '"I don\'t know."',
            effect: (s) => {
              s.flags.answer = "dont_know";
            },
            goto: "c",
          },
        ],
      },
      a: {
        text: '"That\'s a good answer," she says. She does not sound sure.\n\nShe hands you a page. "This was in the wall of the tower."',
        effect: (s) => findPage(s, 9),
        options: [{ label: "Return to work" }],
      },
      b: {
        text: '"There are no ships," she says. "There haven\'t been for years."\n\nShe leaves a page on the stairs. She found it in the tower wall.',
        effect: (s) => findPage(s, 9),
        options: [{ label: "Return to work" }],
      },
      c: {
        text: 'She nods slowly. "That\'s honest," she says. "I can work with honest."\n\nShe gives you a page. "Someone else said the same thing."',
        effect: (s) => findPage(s, 9),
        options: [{ label: "Return to work" }],
      },
    },
  },
  {
    id: "signal",
    kind: "story",
    once: true,
    gate: (s) =>
      s.flags.openSeaAt !== undefined && s.t > s.flags.openSeaAt + 15 && !s.voyage,
    start: "hear",
    scenes: {
      hear: {
        text: "In the middle of the night, you wake.\n\nThere is a signal. It is faint. It is coming from the sea.\n\nThree long. Two short. Then nothing.\n\nYou do not know if it was real.",
        options: [
          {
            label: "Answer with the lamp",
            show: (s) => s.lamp.fuel > 0,
            effect: (s) => {
              s.flags.answeredSignal = true;
            },
            goto: "answered",
          },
          {
            label: "Do nothing",
            effect: (s) => {
              s.flags.answeredSignal = false;
            },
            goto: "silent",
          },
        ],
      },
      answered: {
        text: "You climb the stairs. You work the shutter.\n\nLong, long, long. Short, short.\n\nThere is no reply.\n\nBut there is something. You are sure there is something.",
        options: [{ label: "Stay by the lamp", goto: "page" }],
      },
      silent: {
        text: "You lie awake. In the morning, the sea is flat and grey.",
        options: [{ label: "Climb the stairs", goto: "page" }],
      },
      page: {
        text: 'Under the lamp, where a keeper would keep the things they did not want anyone to find, there is a page. It is the last page.\n\n"If no one comes back, keep it on anyway."',
        effect: (s) => {
          findPage(s, 11);
          s.flags.finalUnlocked = true;
        },
        options: [{ label: "Fold it into the logbook" }],
      },
    },
  },
  {
    id: "finalChoice",
    kind: "story",
    once: true,
    gate: (s) => !!s.flags.finalUnlocked && !s.voyage,
    start: "choice",
    scenes: {
      choice: {
        text: (s) =>
          `The lamp is ${s.lamp.fuel > 0 ? "burning" : "dark"}. The night is long.\n\nThere is a boat at the dock. There are ${s.pages.length} pages in the logbook. There ${s.population === 1 ? "is one person" : `are ${s.population} people`} asleep below.\n\nThere is a light above you.`,
        options: [
          {
            label: "Keep it on.",
            effect: (s) => {
              s.ending = "keep";
            },
          },
          {
            label: "Let it go.",
            effect: (s) => {
              s.ending = "let";
            },
          },
          {
            label: "Sail out.",
            effect: (s) => {
              s.ending = "sail";
            },
          },
        ],
      },
    },
  },

  // ════════════ COAST (started by voyages) ════════════
  {
    id: "loc_village",
    kind: "location",
    once: true,
    start: "arrive",
    scenes: {
      arrive: {
        text: 'A village, abandoned. Doors open. Nothing taken.\n\nA note pinned to the church door, dated years ago:\n\n"We saw the light. We\'re coming."\n\nThey never came.',
        options: [{ label: "Search the houses", goto: "houses" }],
      },
      houses: {
        text: "Cups on tables. Beds made. In the last house, a sack of seed potatoes, still good, and a logbook page weighted under a cup.",
        effect: (s) => {
          addRes(s, { food: 15 });
          findPage(s, 2);
        },
        options: [{ label: "Return to the boat" }],
      },
    },
  },
  {
    id: "loc_nearest",
    kind: "location",
    once: true,
    start: "arrive",
    scenes: {
      arrive: {
        text: "The lighthouse is dark. The door is open.\n\nAt the base of the stairs, a shape. A person, once. They have been here a long time.",
        options: [{ label: "Look closer", goto: "desk" }],
      },
      desk: {
        text: 'A logbook on the desk. The handwriting is the same as yours.\n\n"Day one of my tenure..."\n\nThe rest is torn away.',
        effect: (s) => findPage(s, 7),
        options: [{ label: "Climb the stairs", goto: "lamp" }],
      },
      lamp: {
        text: "The lamp is intact. The reservoir is dry.\n\nWith your own oil it would burn for a while.\n\nThen it would go out again.",
        options: [
          {
            label: "Relight it",
            cost: { oil: 5 },
            effect: (s) => {
              s.flags.relitNearest = true;
            },
            goto: "relit",
          },
          {
            label: "Leave it dark",
            effect: (s) => {
              s.flags.relitNearest = false;
            },
            goto: "dark",
          },
        ],
      },
      relit: {
        text: "The flame catches. The room fills with light.\n\nThe shape at the stairs is illuminated. You do not look.\n\nOn the way home, you look back. Two lights on the coast now.",
        options: [{ label: "Return to the boat" }],
      },
      dark: {
        text: "You leave it as you found it.",
        options: [{ label: "Return to the boat" }],
      },
    },
  },
  {
    id: "loc_wreck",
    kind: "location",
    once: true,
    start: "arrive",
    scenes: {
      arrive: {
        text: 'A ship, half-sunk on the rocks below a headland. Supplies in the hold.\n\nA body in the cabin. A letter in the coat:\n\n"— if you are reading this, the light is still on. Keep it on."\n\nFolded inside the letter, a logbook page.',
        effect: (s) => findPage(s, 3),
        options: [
          {
            label: "Take what you can carry",
            effect: (s) => {
              addRes(s, { oil: 12, food: 10, wood: 25 });
              addLog(s, "From the wreck: 12 oil, 10 food, 25 wood.", "info");
            },
          },
        ],
      },
    },
  },
  {
    id: "loc_cave",
    kind: "location",
    once: true,
    start: "encounter",
    scenes: {
      encounter: {
        text: "Figures in the cave mouth. They hold something sharp.\n\nThey think you are a raider. They are afraid.",
        options: [
          {
            label: "Hold up the food",
            cost: { food: 8 },
            goto: "deescalate",
          },
          {
            label: "Run",
            effect: (s) => {
              s.flags.caveFled = true;
            },
            goto: "flee",
          },
        ],
      },
      deescalate: {
        text: `They lower the sharp thing. One of them steps forward.\n\n"We saw the light. We didn't know if it was real. We found this on the point."\n\nShe gives you a page. Three of them follow you home.`,
        effect: (s) => {
          s.flags.caveJoined = true;
          addLog(s, joinText(s, 3), "story");
          addPeople(s, 3);
          findPage(s, 5);
        },
        options: [{ label: "Return to the boat" }],
      },
      flee: {
        text: "You run. They do not follow. You do not see them again.",
        options: [{ label: "Return to the boat" }],
      },
    },
  },
  {
    id: "loc_ruin",
    kind: "location",
    once: true,
    start: "arrive",
    scenes: {
      arrive: {
        text: "A town, picked clean. A church with a bell.\n\nPinned under the bell rope, a logbook page.\n\nThe bell is heavy. It would ring across the water.",
        effect: (s) => findPage(s, 6),
        options: [
          {
            label: "Ring the bell",
            effect: (s) => {
              s.flags.rangBell = true;
            },
            goto: "ring",
          },
          { label: "Leave it silent", goto: "silent" },
        ],
      },
      ring: {
        text: "You ring the bell. The sound carries.\n\nSomewhere, far off, something answers. Or you imagine it.",
        options: [{ label: "Return to the boat" }],
      },
      silent: {
        text: "You leave the bell. The town is quiet again.",
        options: [{ label: "Return to the boat" }],
      },
    },
  },
  {
    id: "loc_far",
    kind: "location",
    once: true,
    start: "arrive",
    scenes: {
      arrive: {
        text: "A lighthouse. Dark. Empty.\n\nThe lamp is still warm.\n\nSomeone was here recently. There is no sign of who.",
        effect: (s) => {
          s.flags.farWarm = true;
        },
        options: [{ label: "Search the tower", goto: "search" }],
      },
      search: {
        text: "No body. No letter. No logbook.\n\nUnder the lamp, one page, folded once.\n\nThe warmth is slowly fading.",
        effect: (s) => findPage(s, 10),
        options: [{ label: "Return to the boat" }],
      },
    },
  },
  {
    id: "loc_open_sea",
    kind: "location",
    once: true,
    start: "sail",
    scenes: {
      sail: {
        text: "You sail past the last headland and keep going.\n\nThere is no land. There is no ship.\n\nThere is only the water, and the light behind you, getting smaller.",
        effect: (s) => {
          s.flags.openSeaAt = s.t;
        },
        options: [{ label: "Turn back", goto: "return" }],
      },
      return: {
        text: "When the light is almost gone, you turn back.",
        options: [{ label: "Follow the light home" }],
      },
    },
  },

  // ════════════ TRIGGERED BY THE SIMULATION ════════════
  {
    id: "seaStorm",
    kind: "triggered",
    start: "storm",
    scenes: {
      storm: {
        text: "The sky closes. The sea stands up.\n\nThe boat takes water over the side.",
        options: [
          {
            label: "Push through and patch the hull",
            cost: { wood: 10 },
          },
          {
            label: "Shelter in a cove",
            effect: (s) => {
              if (s.voyage) s.voyage.total *= 1.6;
              addLog(s, "You wait out the storm. Home will have to manage without you a while longer.", "warn");
            },
          },
        ],
      },
    },
  },
];

export function eventDef(id: string): EventDef | undefined {
  return events.find((e) => e.id === id);
}
