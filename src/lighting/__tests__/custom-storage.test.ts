import { afterEach, describe, expect, test, vi } from "vitest";
import { CUSTOM_LED_COUNT } from "../../protocol/constants";
import { loadSentCustomColors, rememberSentCustomColors } from "../custom-storage";

const KEY = "ak820-pro-last-sent-custom-rgb-v1";
const COLORS = Array.from({ length: CUSTOM_LED_COUNT }, (_, id) => ({
  red: id,
  green: 255 - id,
  blue: 0,
}));
const BLACK = "#000000";

afterEach(() => vi.unstubAllGlobals());

describe("sent per-key colour storage", () => {
  test("keeps the colour of every key", () => {
    expect(rememberSentCustomColors(COLORS)).toBe(true);

    expect(loadSentCustomColors()).toEqual(COLORS);
  });

  test.each([
    ["damaged text", "not json"],
    ["something other than a list", "{}"],
    ["too few colours", JSON.stringify([BLACK])],
    ["an invalid colour", JSON.stringify([...Array(CUSTOM_LED_COUNT - 1).fill(BLACK), "#00gg00"])],
    ["a colour that is not text", JSON.stringify(Array(CUSTOM_LED_COUNT).fill(0))],
  ])("ignores %s", (_name, stored) => {
    localStorage.setItem(KEY, stored);

    expect(loadSentCustomColors()).toBeUndefined();
  });

  test("reports that a record could not be saved when storage is blocked", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });

    expect(rememberSentCustomColors(COLORS)).toBe(false);
    expect(loadSentCustomColors()).toBeUndefined();
  });
});
