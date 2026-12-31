import { describe, expect, test } from "vitest";
import { type LightingConfig, LightingDirection, LightingMode } from "../../protocol/lighting";
import { DEFAULT_LIGHTING_CONFIG } from "../default-config";
import { effectStepMs, type KeyPress, previewLights } from "../effect-preview";
import { AK820_LED_POSITIONS, AK820_LIGHTING_KEYS } from "../keyboard-layout";
import recordedFrames from "./fixtures/effect-frames.json";

/** Largest accepted difference from the firmware, out of 255. */
const MEAN_TOLERANCE = 8;
/** One key may be this far off, because hues change quickly between neighbours. */
const KEY_TOLERANCE = 75;

/** The G key, which was pressed for the recordings. */
const G_KEY: KeyPress = { row: 3, column: 5, atMs: 0 };

const configFor = (mode: LightingMode, changes: Partial<LightingConfig> = {}): LightingConfig => ({
  ...DEFAULT_LIGHTING_CONFIG,
  mode,
  ...changes,
});

/** Lights by key label after a number of whole steps. */
function lightsAfter(config: LightingConfig, steps: number, presses: KeyPress[] = []) {
  // A hair past the step, so rounding cannot land on the one before.
  const lights = previewLights(config, steps * effectStepMs(config) + 0.001, presses);
  return new Map(lights.map((light, index) => [AK820_LIGHTING_KEYS[index].label, light]));
}

const litKeys = (lights: ReturnType<typeof lightsAfter>) =>
  [...lights].filter(([, { level }]) => level > 0).map(([label]) => label);

const rowsLit = (config: LightingConfig, steps: number, presses: KeyPress[] = []) => {
  const lights = previewLights(config, steps * effectStepMs(config), presses);
  return new Set(
    lights.flatMap(({ level }, index) => (level > 0 ? [AK820_LED_POSITIONS[index].row] : [])),
  );
};

const bytes = (hex: string) => hex.match(/../g)?.map((byte) => Number.parseInt(byte, 16)) ?? [];

describe("frames recorded from firmware 1.13", () => {
  test.each(
    recordedFrames.map((frame) => ({
      ...frame,
      palette: frame.rainbow ? "multicolour" : "one colour",
    })),
  )("$effect in $palette, direction $direction, matches at step $step", (frame) => {
    const config = configFor(LightingMode[frame.effect as keyof typeof LightingMode], {
      rainbow: frame.rainbow,
      direction: frame.direction as LightingDirection,
    });
    const lights = [...lightsAfter(config, frame.step, [G_KEY]).values()];
    const actual = frame.rainbow
      ? lights.flatMap(({ color }) => [color.red, color.green, color.blue])
      : lights.map(({ level }) => level * 255);
    const expected = bytes(frame.colors ?? frame.levels ?? "");

    expect(actual).toHaveLength(expected.length);
    const differences = expected.map((value, index) => Math.abs(value - actual[index]));
    const mean = differences.reduce((sum, value) => sum + value, 0) / differences.length;
    expect(mean).toBeLessThan(MEAN_TOLERANCE);
    expect(Math.max(...differences)).toBeLessThan(KEY_TOLERANCE);
  });
});

describe("effect motion", () => {
  test("Falling moves each point down one row per step", () => {
    const config = configFor(LightingMode.Falling);
    const now = lightsAfter(config, 3);
    const next = lightsAfter(config, 4);
    expect(now.get("Q")?.level).toBeGreaterThan(0);
    expect(next.get("A")?.level).toBeCloseTo(now.get("Q")?.level ?? Number.NaN);
  });

  test("Spectrum Cycle shows one colour on the whole board", () => {
    const lights = lightsAfter(configFor(LightingMode.SpectrumCycle), 50);
    expect(new Set([...lights.values()].map(({ color }) => JSON.stringify(color))).size).toBe(1);
  });

  test("Explode stays on the pressed row", () => {
    expect(rowsLit(configFor(LightingMode.Explode), 5, [G_KEY])).toEqual(new Set([3]));
  });

  test("Launch sends full-height bars both ways from the pressed column", () => {
    const lit = litKeys(lightsAfter(configFor(LightingMode.Launch), 2, [G_KEY]));
    expect(lit).toEqual(["F3", "F7", "3", "7", "E", "U", "D", "J", "X", "N"]);
  });

  test("Single Key On lights only the pressed key, then fades", () => {
    const config = configFor(LightingMode.SingleKeyOn);
    expect(litKeys(lightsAfter(config, 1, [G_KEY]))).toEqual(["G"]);
    expect(litKeys(lightsAfter(config, 80, [G_KEY]))).toEqual([]);
  });

  test("Single Key Off darkens only the pressed key, then restores it", () => {
    const config = configFor(LightingMode.SingleKeyOff);
    const pressed = lightsAfter(config, 1, [G_KEY]);
    expect(pressed.get("G")?.level).toBeLessThan(0.01);
    expect([...pressed.values()].filter(({ level }) => level === 1)).toHaveLength(80);
    expect(lightsAfter(config, 80, [G_KEY]).get("G")?.level).toBe(1);
  });

  test("effects that react to keys show nothing until one is pressed", () => {
    for (const mode of [LightingMode.Explode, LightingMode.Launch, LightingMode.Ripples]) {
      expect(litKeys(lightsAfter(configFor(mode), 5))).toEqual([]);
    }
  });

  test("Glittering fades each key slowly and gives keys different levels", () => {
    const config = configFor(LightingMode.Glittering);
    const now = [...lightsAfter(config, 100).values()].map(({ level }) => level);
    const next = [...lightsAfter(config, 101).values()].map(({ level }) => level);
    expect(new Set(now.map((level) => level.toFixed(1))).size).toBeGreaterThan(5);
    now.forEach((level, index) => {
      expect(Math.abs(level - next[index])).toBeLessThan(0.01);
    });
  });

  test("multicolour Breath takes another colour each time", () => {
    const config = configFor(LightingMode.Breath, { rainbow: true });
    expect(lightsAfter(config, 64).get("G")?.color).toEqual({ red: 255, green: 0, blue: 0 });
    expect(lightsAfter(config, 64 + 128).get("G")?.color).toEqual({
      red: 255,
      green: 128,
      blue: 0,
    });
  });

  test("multicolour gives moving points several colours", () => {
    const lights = lightsAfter(configFor(LightingMode.Falling, { rainbow: true }), 9);
    const colors = new Set([...lights.values()].map(({ color }) => JSON.stringify(color)));
    expect(colors.size).toBeGreaterThan(3);
  });
});

describe("settings", () => {
  test("uses the firmware's uneven brightness levels", () => {
    const levels = ([0, 1, 2, 3, 4, 5] as const).map((brightness) => {
      const lights = previewLights(configFor(LightingMode.Static, { brightness }), 0);
      return Math.round(lights[0].level * 255);
    });
    expect(levels).toEqual([0, 48, 96, 168, 200, 255]);
  });

  test("speed 5 takes the shortest steps", () => {
    const steps = ([1, 2, 3, 4, 5] as const).map((speed) =>
      effectStepMs(configFor(LightingMode.Rolling, { speed })),
    );
    expect(steps).toEqual([18.5, 15, 10, 7.5, 4]);
  });

  test("Off keeps every key dark", () => {
    expect(litKeys(lightsAfter(configFor(LightingMode.Off), 10))).toEqual([]);
  });

  test("Flowing starts at the top going right, and at the bottom going left", () => {
    expect(rowsLit(configFor(LightingMode.Flowing), 20)).toEqual(new Set([0, 1]));
    const left = configFor(LightingMode.Flowing, { direction: LightingDirection.Left });
    expect(rowsLit(left, 20)).toEqual(new Set([4, 5]));
  });

  test("Tilt moves its streaks the way the direction says", () => {
    const right = configFor(LightingMode.Tilt);
    const left = configFor(LightingMode.Tilt, { direction: LightingDirection.Left });
    for (const [config, neighbour] of [
      [right, "F7"],
      [left, "F5"],
    ] as const) {
      const now = lightsAfter(config, 8).get("F6")?.level ?? Number.NaN;
      expect(lightsAfter(config, 9).get(neighbour)?.level).toBeCloseTo(now);
    }
  });
});
