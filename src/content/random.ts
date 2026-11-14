import type { EventDef, GameState, RandomLogDef } from "../types";
import { addLog, addPeople, addRes, between, brightness, removePerson } from "../util";
import { findPage } from "./events";

const lookoutOn = (s: GameState) => (s.jobs.lookout || 0) > 0;

/** Scene events picked by the random scheduler (village life, lamp consequences). */
export const randomEvents: EventDef[] = [
  {
    id: "bottle",
    kind: "random",
    once: true,
    weight: 3,
    gate: (s) => s.phase >= 2 && s.t > 240,
    start: "find",
    scenes: {
      find: {
        text: "A bottle on the tide line, stoppered with wax.\n\nInside, rolled tight, a page in a hand you know.",
        effect: (s) => findPage(s, 8),
        options: [{ label: "Put it with the others" }],
      },
    },
  },
  {
    id: "ship",
    kind: "random",
    once: true,
    weight: 2,
    gate: (s) => s.population >= 2 && brightness(s) >= 0.5,
    start: "sight",
    scenes: {
      sight: {
        text: (s) =>
          `${lookoutOn(s) ? "The lookout shouts down the stairs." : "You see it from the window."}\n\nA ship, far out, running before the wind. It has seen the light. It is coming straight for it — and straight for the rocks.`,
        options: [
          {
            label: "Burn the lamp brighter so they see the rocks",
            cost: { oil: 6 },
            effect: (s) => {
              s.flags.savedShip = true;
              addPeople(s, 2);
              addRes(s, { fish: 15 });
              addLog(s, "The ship turns. In the morning two sailors row ashore with a barrel of salt fish. They stay.", "story");
            },
          },
          {
            label: "Do nothing",
            effect: (s) => {
              s.flags.shipLost = true;
              addRes(s, { wood: 30 });
              addLog(s, "The ship finds the rocks. In the morning the shore is covered in timber. Nobody comes ashore.", "warn");
            },
          },
        ],
      },
    },
  },
  {
    id: "storm",
    kind: "random",
    weight: 2,
    cooldown: 300,
    gate: (s) => s.phase >= 2 && s.t > 300,
    start: "wind",
    scenes: {
      wind: {
        text: (s) =>
          `${lookoutOn(s) ? "The lookout saw it coming. There is a little time.\n\n" : ""}A storm comes in off the sea. Wind tears at the shutters and the woodpile at once.`,
        options: [
          {
            label: "Guard the lamp",
            effect: (s) => {
              const loss = lookoutOn(s) ? 0.2 : 0.4;
              const lost = Math.floor(s.res.wood * loss);
              s.res.wood -= lost;
              addLog(s, `The lamp holds. The sea takes ${lost} wood.`, "warn");
            },
          },
          {
            label: "Guard the woodpile",
            effect: (s) => {
              const loss = lookoutOn(s) ? 0.25 : 0.5;
              s.lamp.fuel = Math.max(0, s.lamp.fuel - s.lamp.max * loss);
              addLog(s, "The wood is safe. The wind gets into the lamp room and the flame shrinks.", "warn");
            },
          },
        ],
      },
    },
  },
  {
    id: "thief",
    kind: "random",
    once: true,
    weight: 2,
    gate: (s) => s.population >= 3 && s.res.oil >= 10,
    start: "notice",
    scenes: {
      notice: {
        text: "The oil is lower than it should be. Every morning, a little lower.\n\nYou wait up. Near dawn, someone comes up the stairs with a jar.",
        options: [
          {
            label: "Confront them",
            effect: (s) => {
              s.flags.thiefConfronted = true;
              removePerson(s);
              addLog(s, "They do not argue. They take nothing and walk away along the shore.", "warn");
            },
          },
          { label: "Ask them why", goto: "why" },
          {
            label: "Pretend you did not see",
            effect: (s) => {
              s.res.oil = Math.floor(s.res.oil * 0.7);
            },
          },
        ],
      },
      why: {
        text: '"My brother went out in a boat," they say. "I keep a candle in the window of the old house for him. This light is for everyone. That one is for him."',
        options: [
          {
            label: "Let them keep their candle",
            cost: { oil: 5 },
            effect: (s) => {
              s.flags.thiefSpared = true;
            },
          },
          {
            label: "Tell them the oil is for everyone",
            effect: (s) => {
              s.flags.thiefConfronted = true;
            },
          },
        ],
      },
    },
  },
  {
    id: "dimRequest",
    kind: "random",
    once: true,
    weight: 3,
    gate: (s) => !!s.flags.caveJoined && s.population >= 4,
    start: "ask",
    scenes: {
      ask: {
        text: '"The light brings raiders," says the woman from the cave. "It brought them to us. Dim it. Just at night. Please."',
        options: [
          {
            label: "Dim the light at night",
            effect: (s) => {
              s.flags.dimmed = true;
              addLog(s, "The lamp burns low after dark. Fewer will find it. So will fewer of the wrong people.", "story");
            },
          },
          {
            label: "Keep it bright",
            effect: (s) => {
              if (removePerson(s))
                addLog(s, "In the morning, one of the cave people is gone.", "warn");
            },
          },
        ],
      },
    },
  },
  {
    id: "raiders",
    kind: "random",
    weight: 2,
    cooldown: 360,
    gate: (s) => s.population >= 5 && brightness(s) > 0.5 && !s.flags.dimmed && s.t > 420,
    start: "boats",
    scenes: {
      boats: {
        text: (s) =>
          `${lookoutOn(s) ? '"Boats," the lookout says. "No lights on them."' : "Boats. No lights on them."}\n\nThey are coming toward the light.`,
        options: [
          {
            label: "Douse the lamp",
            effect: (s) => {
              s.lamp.fuel = 0;
              s.flags.raidersDoused = (s.flags.raidersDoused || 0) + 1;
              addLog(s, "In the dark, the boats lose their way. You hear them pass. The lamp will have to be relit.", "warn");
            },
          },
          {
            label: "Hide the stores",
            show: lookoutOn,
            effect: (s) => {
              s.res.food = Math.floor(s.res.food * 0.85);
              s.flags.raidersRobbed = (s.flags.raidersRobbed || 0) + 1;
              addLog(s, "They find the shed and little else. They leave by morning.", "warn");
            },
          },
          {
            label: "Keep it lit",
            effect: (s) => {
              s.res.food = Math.floor(s.res.food * 0.6);
              s.res.oil = Math.floor(s.res.oil * 0.7);
              s.flags.raidersRobbed = (s.flags.raidersRobbed || 0) + 1;
              addPeople(s, 1);
              addLog(s, "They take food and oil and go. One of them stays behind, sitting on the steps, looking up at the light.", "warn");
            },
          },
        ],
      },
    },
  },
];

/** Small happenings that only write to the log. */
export const randomLogs: RandomLogDef[] = [
  {
    id: "windfall",
    weight: 2,
    gate: () => true,
    run: (s) => {
      const n = Math.round(between(10, 20));
      addRes(s, { wood: n });
      return `The tide brings in a tangle of wreckage. +${n} wood.`;
    },
  },
  {
    id: "shoal",
    gate: (s) => (s.buildings.dock || 0) > 0,
    run: (s) => {
      const n = Math.round(between(8, 16));
      addRes(s, { fish: n });
      return `A shoal comes into the shallows. +${n} fish.`;
    },
  },
  {
    id: "spoil",
    gate: (s) => s.res.food > 40,
    run: (s) => {
      const lost = Math.floor(s.res.food * 0.2);
      s.res.food -= lost;
      return `Salt gets into the stores. ${lost} food is spoiled.`;
    },
  },
];

export function randomEventDef(id: string): EventDef | undefined {
  return randomEvents.find((e) => e.id === id);
}
