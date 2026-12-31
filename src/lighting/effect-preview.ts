import {
  type LightingConfig,
  LightingDirection,
  LightingMode,
  type RGBColor,
} from "../protocol/lighting";
import { AK820_LED_POSITIONS, type LedPosition } from "./keyboard-layout";

/**
 * What each key shows while the keyboard runs an effect. The keyboard draws
 * its animations itself, so this models what firmware 1.13 was observed to
 * draw. `docs/learnings/lighting.md` says how, and what is still unconfirmed.
 *
 * The firmware moves every effect in steps. A step's length depends on the
 * effect and the speed level. Colours follow a wheel of 96 positions: red at
 * 0, green at 32 and blue at 64.
 */

export type KeyLight = {
  color: RGBColor;
  /** 0 is dark and 1 is full brightness. */
  level: number;
};

export type KeyPress = LedPosition & {
  /** On the same clock as the elapsed time given to `previewLights`. */
  atMs: number;
};

/** A key's light before the brightness setting. No `color` means the chosen one. */
type Light = { level: number; color?: RGBColor };

type Scene = {
  /** Steps since the effect started, with a fraction for time within a step. */
  steps: number;
  stepMs: number;
  multicolour: boolean;
  /** Direction Left or Up. */
  reversed: boolean;
  presses: readonly (LedPosition & { steps: number })[];
};

type KeyInfo = LedPosition & { index: number };
type EffectModel = (key: KeyInfo, scene: Scene) => Light;

/** Share of full brightness at levels 0 to 5. */
const BRIGHTNESS = [0, 48, 96, 168, 200, 255].map((value) => value / 255);
/** Step length at speed levels 0 to 5, relative to the effect's base. */
const SPEED_FACTOR = [255, 185, 150, 100, 75, 40].map((value) => value / 100);

const WHEEL = 96;
const GREEN = 32;
const BLUE = 64;
const HALF_SEGMENT = 16;
/** Steps of the brightness ramp between dark and full. */
const RAMP_STEPS = 63;
/** Waves never go fully dark: they start this far up the ramp. */
const WAVE_FLOOR = 16;
/** Light left behind by a moving point goes dark after this long, at any speed. */
const TRAIL_MS = 255 * 1.5;
/** Offsets between neighbouring columns of a sideways wave and of its rainbow. */
const COLUMN_PHASE = WHEEL / 18;
const COLUMN_HUE = 5;
/** Waves that run left or up start this many steps in. */
const REVERSED_START_STEPS = 2;

const DARK: Light = { level: 0 };

const modulo = (value: number, size: number) => ((value % size) + size) % size;

/** The firmware's fade curve, from 0 at step 0 to 1 at step 63. */
const ramp = (step: number) => (Math.min(Math.max(step, 0), RAMP_STEPS) / RAMP_STEPS) ** 1.75;

/** How far a wave has moved. */
const waveMotion = ({ reversed, steps }: Scene) =>
  reversed ? -(steps + REVERSED_START_STEPS) : steps;

/** How far a rainbow has moved round the wheel, at half the pace of a wave. */
const hueMotion = ({ reversed, steps }: Scene) => (reversed ? -steps : steps) / 2;

/** Brightness of a wave that rises and falls once every 96 steps. */
function wave(phase: number): number {
  const position = modulo(phase, WHEEL);
  return ramp(WAVE_FLOOR + Math.min(position, WHEEL - 1 - position));
}

/** Brightness of a point that a moving light left `stepsAgo`. */
function trail(stepsAgo: number, stepMs: number): number {
  return stepsAgo < 0 ? 0 : Math.max(0, 1 - (stepsAgo * stepMs) / TRAIL_MS);
}

function mixColor(position: number, shares: (within: number) => [number, number]): RGBColor {
  const wheel = modulo(position, WHEEL);
  const [from, to] = shares((wheel % GREEN) / GREEN).map((share) => Math.round(share * 255));
  if (wheel < GREEN) return { red: from, green: to, blue: 0 };
  if (wheel < BLUE) return { red: 0, green: from, blue: to };
  return { red: to, green: 0, blue: from };
}

/** Colour wheel of the moving effects: one channel is always at full brightness. */
function wheelColor(position: number): RGBColor {
  const channel = (share: number) => ramp(Math.min(share * 2, 1) * RAMP_STEPS);
  return mixColor(position, (within) => [channel(1 - within), channel(within)]);
}

/** Colour wheel of Static, which keeps the channels' total constant. */
const blendColor = (position: number) => mixColor(position, (within) => [1 - within, within]);

const fullLight = (color: RGBColor): Light => ({ level: 1, color });

/** Colours seen in the firmware's mixed list, which includes browns and pastels. */
const MIXED_COLORS: readonly RGBColor[] = [
  [255, 0, 0],
  [255, 128, 0],
  [255, 255, 0],
  [0, 255, 0],
  [0, 0, 255],
  [160, 32, 240],
  [255, 255, 255],
  [115, 74, 18],
  [244, 164, 96],
  [30, 144, 255],
  [3, 168, 158],
  [255, 199, 140],
  [218, 112, 214],
  [46, 139, 87],
  [255, 127, 80],
  [210, 180, 140],
].map(([red, green, blue]) => ({ red, green, blue }));

/** The colours of Fn+→, which multicolour Breath takes in turn. */
const BREATH_COLORS: readonly RGBColor[] = [
  [255, 0, 0],
  [255, 128, 0],
  [255, 255, 0],
  [0, 255, 0],
  [0, 255, 255],
  [0, 0, 255],
  [128, 0, 255],
  [255, 255, 255],
].map(([red, green, blue]) => ({ red, green, blue }));

/** A repeatable stand-in for the firmware's random numbers, from 0 up to 1. */
function noise(seed: number, salt: number): number {
  let value = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 15), 0x2c1b3c6d);
  value = Math.imul(value ^ (value >>> 12), 0x297a2d39);
  return ((value ^ (value >>> 15)) >>> 0) / 2 ** 32;
}

/** In multicolour mode, each time a point lights it takes another mixed colour. */
function mixedColor(scene: Scene, seed: number, salt: number): RGBColor | undefined {
  if (!scene.multicolour) return undefined;
  return MIXED_COLORS[Math.floor(noise(seed, salt) * MIXED_COLORS.length)];
}

/**
 * Rings around the centre of the board, by row and LED column. They follow the
 * keys' real positions, so they are not circles on the LED grid.
 */
const CENTRE_RINGS = [
  "87654333345678 ",
  "876543222345678",
  "765432112345678",
  "754321012345 78",
  "7 543211234578 ",
  "765   2  568788",
].map((row) => Array.from(row, Number));

/** Row offsets of the vertical wave. The bottom row is half a row early. */
const ROW_PHASE = [0, 16, 32, 48, 64, 72];
const ROW_HUE = 16;

/** Position clockwise around the board: 0 near F2, then right, bottom and left. */
function clockwisePosition({ row, column }: LedPosition): number {
  const leftEdge = row === 0 ? 2 : 3;
  if (column < leftEdge) return row === 0 && column === 2 ? 0 : 30 - row;
  if (row < 3) return column - leftEdge;
  if (column >= 13 || (row === 5 && column === 12)) return 9 + row;
  return 27 - column;
}

/** Pulsating alternates a ring from the bottom edge and one from the top edge. */
const PULSE_CYCLE = 14;
const PULSE_COLUMN = 9;
const BOTTOM_PULSE_STEP = 5;
const TOP_PULSE_STEP = 12;
const LAST_ROW = 5;

/** Falling repeats every 7 rows. Each column starts at its own point in that cycle. */
const FALL_CYCLE = 7;
const FALL_OFFSETS = [1, 3, 5, 2, 0, 4, 6, 2, 4, 0, 5, 1, 3, 0, 2];
const TILT_CYCLE = 6;
const SHUTTLE_CYCLE = 17;
const GLITTER_FADE_STEPS = 255;

/**
 * Flowing visits the LEDs row by row. It also spends a step on the slot before
 * Enter, which has no key on ANSI boards.
 */
const FLOW_CYCLE = AK820_LED_POSITIONS.length + 1;
function flowSlot({ row, column, index }: KeyInfo): number {
  const passedEmptySlot = row > 3 || (row === 3 && column > 12);
  return index + Number(passedEmptySlot);
}

const gridDistance = (a: LedPosition, b: LedPosition) =>
  Math.abs(a.row - b.row) + Math.abs(a.column - b.column);

const brightest = (lights: readonly Light[]) =>
  lights.reduce((best, light) => (light.level > best.level ? light : best), DARK);

/** A point that lights once per cycle and leaves a trail. `sinceLit` is in steps. */
function repeatingTrail(key: KeyInfo, scene: Scene, sinceLit: number, cycle: number): Light {
  const age = modulo(sinceLit, cycle);
  return {
    level: trail(age, scene.stepMs),
    color: mixedColor(scene, key.index, Math.round((sinceLit - age) / cycle)),
  };
}

function rolling(key: KeyInfo, scene: Scene): Light {
  if (scene.multicolour) {
    return fullLight(wheelColor(BLUE + hueMotion(scene) - key.column * COLUMN_HUE));
  }
  return { level: wave(waveMotion(scene) - key.column * COLUMN_PHASE) };
}

function shuttle(key: KeyInfo, scene: Scene): Light {
  const reversed = scene.reversed !== (key.row % 2 === 1);
  if (scene.multicolour) return rolling(key, { ...scene, reversed });
  const arrival = reversed ? SHUTTLE_CYCLE - 1 - key.column : key.column;
  const startStep = scene.reversed ? 0 : 1;
  return repeatingTrail(key, scene, scene.steps + startStep - arrival, SHUTTLE_CYCLE);
}

/** Lights each key when a shape spreading from a press reaches it. */
function spreading(arrivalSteps: (key: KeyInfo, press: LedPosition) => number | null): EffectModel {
  return (key, scene) =>
    brightest(
      scene.presses.map((press, pressIndex) => {
        const arrival = arrivalSteps(key, press);
        if (arrival === null) return DARK;
        return {
          level: trail(press.steps - arrival, scene.stepMs),
          color: mixedColor(scene, key.index, pressIndex + press.column),
        };
      }),
    );
}

const isPressed = (key: KeyInfo, press: LedPosition) =>
  key.row === press.row && key.column === press.column;

/** `baseStepMs` is the step length at speed 3. */
const EFFECT_MODELS: Record<LightingMode, { baseStepMs: number; light: EffectModel }> = {
  [LightingMode.Off]: { baseStepMs: 1, light: () => DARK },
  [LightingMode.Static]: {
    baseStepMs: 37.5,
    light: (key, scene) =>
      scene.multicolour
        ? fullLight(blendColor(BLUE - CENTRE_RINGS[key.row][key.column] * 8))
        : { level: 1 },
  },
  [LightingMode.SingleKeyOn]: {
    baseStepMs: 20,
    light: (key, scene) =>
      brightest(
        scene.presses
          .filter((press) => isPressed(key, press))
          .map((press) => ({
            level: ramp(RAMP_STEPS - press.steps),
            color: mixedColor(scene, key.index, 0),
          })),
      ),
  },
  [LightingMode.SingleKeyOff]: {
    baseStepMs: 20,
    light: (key, scene) => ({
      level: Math.min(
        1,
        ...scene.presses.filter((press) => isPressed(key, press)).map((press) => ramp(press.steps)),
      ),
      color: mixedColor(scene, key.index, 0),
    }),
  },
  [LightingMode.Glittering]: {
    baseStepMs: 37.5,
    light: (key, scene) => {
      const cycle = GLITTER_FADE_STEPS * 2;
      const position = scene.steps + noise(key.index, 0) * cycle;
      return {
        level: Math.min(position % cycle, cycle - (position % cycle)) / GLITTER_FADE_STEPS,
        color: mixedColor(scene, key.index, Math.floor(position / cycle)),
      };
    },
  },
  [LightingMode.Falling]: {
    baseStepMs: 87.5,
    light: (key, scene) =>
      repeatingTrail(key, scene, scene.steps - key.row + FALL_OFFSETS[key.column], FALL_CYCLE),
  },
  [LightingMode.Colourful]: {
    baseStepMs: 12.5,
    light: ({ row, column }, { steps }) =>
      fullLight(wheelColor(steps / 2 - column * HALF_SEGMENT + (row % 2) * (WHEEL / 2))),
  },
  [LightingMode.Breath]: {
    baseStepMs: 30,
    light: (_key, scene) => {
      const cycle = (RAMP_STEPS + 1) * 2;
      const position = scene.steps % cycle;
      const breath = Math.floor(scene.steps / cycle);
      return {
        level: ramp(Math.min(position, cycle - 1 - position)),
        color: scene.multicolour ? BREATH_COLORS[breath % BREATH_COLORS.length] : undefined,
      };
    },
  },
  [LightingMode.SpectrumCycle]: {
    baseStepMs: 25,
    light: (_key, { steps }) => fullLight(wheelColor(BLUE - steps / 2)),
  },
  [LightingMode.Outward]: {
    baseStepMs: 12.5,
    light: (key, scene) => {
      const offset = CENTRE_RINGS[key.row][key.column] * 8;
      if (scene.multicolour) return fullLight(wheelColor(BLUE + scene.steps / 2 - offset));
      return { level: wave(scene.steps - offset) };
    },
  },
  [LightingMode.Scrolling]: {
    baseStepMs: 12.5,
    light: ({ row }, scene) => {
      if (scene.multicolour) return fullLight(wheelColor(BLUE + hueMotion(scene) - row * ROW_HUE));
      return { level: wave(waveMotion(scene) - ROW_PHASE[row]) };
    },
  },
  [LightingMode.Rolling]: { baseStepMs: 10, light: rolling },
  [LightingMode.Rotating]: {
    baseStepMs: 10,
    light: (key, scene) => {
      const position = clockwisePosition(key);
      // Multicolour Rotating turns the same way in both directions.
      if (scene.multicolour) return fullLight(wheelColor(71 + position * 2.97 + scene.steps / 2));
      return { level: wave(waveMotion(scene) + 28 + position * 2.2) };
    },
  },
  [LightingMode.Explode]: {
    baseStepMs: 18.5,
    light: spreading((key, press) =>
      key.row === press.row ? Math.max(0, Math.abs(key.column - press.column) - 1) : null,
    ),
  },
  [LightingMode.Launch]: {
    baseStepMs: 50,
    light: (key, scene) =>
      brightest(
        scene.presses.map((press, pressIndex) => ({
          level: Math.floor(press.steps) === Math.abs(key.column - press.column) ? 1 : 0,
          color: mixedColor(scene, key.index, pressIndex + press.column),
        })),
      ),
  },
  [LightingMode.Ripples]: { baseStepMs: 30, light: spreading(gridDistance) },
  [LightingMode.Flowing]: {
    baseStepMs: 25,
    light: (key, scene) => {
      const slot = flowSlot(key);
      const arrival = scene.reversed ? FLOW_CYCLE - slot : slot;
      return repeatingTrail(key, scene, scene.steps + 1 - arrival, FLOW_CYCLE);
    },
  },
  [LightingMode.Pulsating]: {
    baseStepMs: 50,
    light: (key, scene) => {
      const sideways = Math.abs(key.column - PULSE_COLUMN);
      const fromBottom = BOTTOM_PULSE_STEP + LAST_ROW - key.row + sideways;
      const fromTop = TOP_PULSE_STEP + key.row + sideways;
      return brightest(
        [fromBottom, fromTop].map((arrival) =>
          repeatingTrail(key, scene, scene.steps - arrival, PULSE_CYCLE),
        ),
      );
    },
  },
  [LightingMode.Tilt]: {
    baseStepMs: 75,
    light: (key, scene) => {
      const sinceLit = scene.reversed
        ? scene.steps - 1 + key.column - key.row
        : scene.steps + 1 + key.row - key.column;
      return repeatingTrail(key, scene, sinceLit, TILT_CYCLE);
    },
  },
  [LightingMode.Shuttle]: { baseStepMs: 43.5, light: shuttle },
};

/** Multicolour Shuttle is two rolling rainbows, at the speed of Rolling. */
function baseStepMs({ mode, rainbow }: LightingConfig): number {
  if (rainbow && (mode === LightingMode.Shuttle || mode === LightingMode.Outward)) {
    return EFFECT_MODELS[LightingMode.Rolling].baseStepMs;
  }
  return EFFECT_MODELS[mode].baseStepMs;
}

/** How long the effect holds each step, as if the keyboard's clock runs at 48 MHz. */
export function effectStepMs(config: LightingConfig): number {
  return baseStepMs(config) * SPEED_FACTOR[config.speed];
}

/** Every key's light, in the order of `AK820_LIGHTING_KEYS`. */
export function previewLights(
  config: LightingConfig,
  elapsedMs: number,
  presses: readonly KeyPress[] = [],
): KeyLight[] {
  const stepMs = effectStepMs(config);
  const scene: Scene = {
    steps: elapsedMs / stepMs,
    stepMs,
    multicolour: config.rainbow,
    reversed:
      config.direction === LightingDirection.Left || config.direction === LightingDirection.Up,
    presses: presses.map(({ row, column, atMs }) => ({
      row,
      column,
      steps: (elapsedMs - atMs) / stepMs,
    })),
  };
  const { light } = EFFECT_MODELS[config.mode];
  const brightness = BRIGHTNESS[config.brightness];
  return AK820_LED_POSITIONS.map((position, index) => {
    const { level, color } = light({ ...position, index }, scene);
    return { color: color ?? config.color, level: level * brightness };
  });
}
