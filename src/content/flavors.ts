import type { GameState } from "../types";
import { brightness } from "../util";

const common = [
  "The sea is grey and flat.",
  "The wind shifts.",
  "A gull cries, once, and is silent.",
  "The stairs creak.",
  "Salt on the windowsill.",
  "The sea, the sea, the sea.",
  "You can hear the waves. You can always hear the waves.",
];
const bright = ["The light holds.", "The beam crosses the water and comes back.", "The glass is warm to the touch."];
const dim = ["The lamp gutters, then steadies.", "The beam barely reaches the rocks.", "Shadows lean in from the corners."];
const village = [
  "Someone is singing down by the huts. They stop when they see you.",
  "Smoke from the huts, flat along the shore.",
  "Two of them argue about the garden. Then they laugh.",
];

export function flavorPool(s: GameState): string[] {
  const pool = [...common];
  if (s.lamp.fuel > 0) pool.push(...(brightness(s) >= 0.6 ? bright : dim));
  if (s.population >= 3) pool.push(...village);
  return pool;
}

export const ARRIVAL_LINES = [
  "Someone saw the light. They stay.",
  "A boat scrapes onto the shingle. The person in it does not say much. They stay.",
  "A woman walks along the shore from the south. She saw the light for three nights before she believed it.",
  "Someone is sitting on the steps in the morning. They followed the light.",
  "An old man arrives with a dog. The dog decides first. They stay.",
];
