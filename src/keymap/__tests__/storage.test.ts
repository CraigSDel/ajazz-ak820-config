import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { KeyRemaps } from "../../protocol/keymap";
import { loadSentKeyLayers, rememberSentKeyLayer } from "../storage";

const KEY = "ak820-pro-last-sent-keymap-v1";
const REMAPS: KeyRemaps = { 55: { kind: "modifier", modifier: 1 } };

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("sent key layer storage", () => {
  test("keeps each layer's record, including an empty one", () => {
    expect(rememberSentKeyLayer("base", REMAPS)).toBe(true);
    expect(rememberSentKeyLayer("fn", {})).toBe(true);

    expect(loadSentKeyLayers()).toEqual({ base: REMAPS, fn: {} });
  });

  test.each([
    ["an array", []],
    ["a number", 5],
    ["null", null],
    ["a locked key", { 96: { kind: "disabled" } }],
    ["a key ID written with a leading zero", { "055": { kind: "disabled" } }],
    ["an unknown action", { 55: { kind: "macro" } }],
  ])("ignores a layer stored as %s without affecting the other", (_name, fn) => {
    localStorage.setItem(KEY, JSON.stringify({ base: REMAPS, fn }));

    expect(loadSentKeyLayers()).toEqual({ base: REMAPS, fn: undefined });
  });

  test.each(["not json", "null", "7"])("has no records when storage holds %s", (stored) => {
    localStorage.setItem(KEY, stored);

    expect(loadSentKeyLayers()).toEqual({});
  });

  test("reports that a record could not be saved when storage is blocked", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });

    expect(rememberSentKeyLayer("base", REMAPS)).toBe(false);
    expect(loadSentKeyLayers()).toEqual({});
  });
});
