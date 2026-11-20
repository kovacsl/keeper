export interface Res {
  wood: number;
  food: number;
  fish: number;
  oil: number;
}
export type ResKey = keyof Res;
export const RES_KEYS: ResKey[] = ["wood", "food", "fish", "oil"];

export type JobId =
  | "woodcutter"
  | "gardener"
  | "fisher"
  | "presser"
  | "keeper"
  | "lookout";

export type EndingId = "keep" | "let" | "sail";

export interface LogEntry {
  id: number;
  text: string;
  type?: "info" | "warn" | "story";
}

/** Every narrative / state flag the game uses. Typed so typos fail at compile time. */
export interface Flags {
  starving?: boolean;
  warnedLamp?: boolean;
  metFisher?: boolean;
  turnedAwayFirst?: boolean;
  answer?: "for_whoever" | "for_ships" | "dont_know";
  relitNearest?: boolean;
  rangBell?: boolean;
  caveJoined?: boolean;
  caveFled?: boolean;
  farWarm?: boolean;
  openSeaAt?: number;
  answeredSignal?: boolean;
  finalUnlocked?: boolean;
  savedShip?: boolean;
  shipLost?: boolean;
  dimmed?: boolean;
  thiefSpared?: boolean;
  thiefConfronted?: boolean;
  raidersDoused?: number;
  raidersRobbed?: number;
  hintPeople?: boolean;
  firstOil?: boolean;
}

export interface Timers {
  hunger: number;
  dark: number;
  arrival: number;
  keeper: number;
  nextFlavor: number;
  nextRandom: number;
}

export interface Voyage {
  dest: string;
  /** out = sailing there, at = scene playing, back = sailing home */
  leg: "out" | "at" | "back";
  elapsed: number;
  total: number;
  stormChecked: boolean;
  lostLight: boolean;
}

export interface SceneState {
  eventId: string;
  sceneId: string;
}

export interface Stats {
  arrivals: number;
  departures: number;
  maxPop: number;
  voyages: number;
}

export interface GameState {
  version: number;
  t: number;
  phase: 1 | 2 | 3;
  res: Res;
  seenRes: Partial<Record<ResKey, boolean>>;
  lamp: { fuel: number; max: number };
  population: number; // always an integer
  waiting: number; // people who want to join but have no bed yet
  jobs: Partial<Record<JobId, number>>;
  buildings: Record<string, number>;
  pages: number[];
  flags: Flags;
  timers: Timers;
  log: LogEntry[];
  logIdCounter: number;
  scene: SceneState | null;
  voyage: Voyage | null;
  cooldowns: Record<string, number>;
  seenEvents: Record<string, boolean>;
  lastFired: Record<string, number>;
  ending: EndingId | null;
  stats: Stats;
}

// ── content definitions ──

export interface SceneOption {
  label: string;
  /** Resources paid when chosen; option is disabled when unaffordable. */
  cost?: Partial<Res>;
  /** Option is hidden unless this returns true. */
  show?: (s: GameState) => boolean;
  effect?: (s: GameState) => void;
  goto?: string;
}

export interface SceneDef {
  text: string | ((s: GameState) => string);
  effect?: (s: GameState) => void;
  options: [SceneOption, ...SceneOption[]];
}

export interface EventDef {
  id: string;
  /**
   * story     – checked every step via gate
   * random    – picked by the random scheduler when gate passes
   * location  – started by a voyage arriving
   * triggered – started explicitly by the simulation (e.g. storms at sea)
   */
  kind: "story" | "random" | "location" | "triggered";
  once?: boolean;
  gate?: (s: GameState) => boolean;
  weight?: number;
  /** seconds before a repeatable random event may fire again */
  cooldown?: number;
  start: string;
  scenes: Record<string, SceneDef>;
}

export interface RandomLogDef {
  id: string;
  gate: (s: GameState) => boolean;
  weight?: number;
  run: (s: GameState) => string;
}

export interface BuildingDef {
  id: string;
  name: string;
  desc: string;
  cost: Partial<Res>;
  /** each existing copy raises the cost by this fraction */
  costGrowth?: number;
  cap?: number;
  requires?: (s: GameState) => boolean;
  /** job slots granted per building */
  jobs?: Partial<Record<JobId, number>>;
  onBuild?: (s: GameState) => void;
}

export interface JobDef {
  id: JobId;
  name: string;
  desc: string;
  slots: (s: GameState) => number;
}

export interface LocationDef {
  id: string; // also the event id
  name: string;
  dist: number;
  unlock?: (s: GameState) => boolean;
  lockedText?: string;
}

export interface EndingDef {
  title: string;
  getText: (s: GameState) => string;
}
