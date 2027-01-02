import { describe, expect, test } from "vitest";
import { AK820_LIGHTING_KEYS } from "../../lighting/keyboard-layout";
import {
  buildKeyLayerPackets,
  encodeKeyAction,
  isKeyLocked,
  KEY_USAGES,
  type KeyAction,
  type KeyLayer,
  type KeyRemaps,
  keyActionLabel,
  MEDIA_KEYS,
  MODIFIERS,
  MOUSE_INPUTS,
} from "../keymap";

const CAPS = 0x37;
const A = 0x38;
const FN = 0x60;
const FN_ONLY_LOCKED = [0x01, 0x67, 0x75, 0x43, 0x5c];
const LAYERS: readonly KeyLayer[] = ["base", "fn"];

const command = (code: number, flag = 0) => {
  const packet = new Array<number>(64).fill(0);
  packet.splice(0, 2, 0x04, code);
  packet[8] = flag;
  return packet;
};

/** The 576-byte table that the nine table packets carry. */
const tableOf = (layer: KeyLayer, remaps: KeyRemaps) =>
  buildKeyLayerPackets(layer, remaps)
    .body.slice(2, -1)
    .flatMap((packet) => [...packet]);

/** An all-default table with the given entries, and its ending. */
const expectedTable = (entries: Record<number, number[]> = {}) => {
  const table = new Array<number>(576).fill(0);
  for (const [id, bytes] of Object.entries(entries)) table.splice(Number(id) * 4, 4, ...bytes);
  table.splice(574, 2, 0xaa, 0x55);
  return table;
};

describe("buildKeyLayerPackets", () => {
  test.each([
    ["base", 0x11],
    ["fn", 0x27],
  ] as const)("frames the %s layer table with its commands", (layer, code) => {
    const { body, finish } = buildKeyLayerPackets(layer, {});

    expect(body).toHaveLength(12);
    expect([...body[0]]).toEqual(command(0x18));
    expect([...body[1]]).toEqual(command(code, 9));
    expect([...body[11]]).toEqual(command(0x02));
    expect([...finish]).toEqual(command(0xf0));
    expect(body.slice(2, 11).map((packet) => packet.length)).toEqual(new Array(9).fill(64));
  });

  test.each(LAYERS)("sends an all-zero %s table to reset the layer", (layer) => {
    expect(tableOf(layer, {})).toEqual(expectedTable());
  });

  const actions: [string, KeyAction, number[]][] = [
    ["disabled", { kind: "disabled" }, [0x05, 0x03, 0, 0]],
    ["key", { kind: "key", modifiers: 0, usage: 0x04 }, [0x02, 0, 0x04, 0]],
    ["key with modifiers", { kind: "key", modifiers: 0xff, usage: 0x65 }, [0x02, 0xff, 0x65, 0]],
    ...[0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80].map(
      (bit): [string, KeyAction, number[]] => [
        `modifier ${bit}`,
        { kind: "modifier", modifier: bit },
        [0x02, bit, 0, 0],
      ],
    ),
    ...[0xcd, 0xb7, 0xb6, 0xb5, 0xe9, 0xea, 0xe2].map((usage): [string, KeyAction, number[]] => [
      `media ${usage}`,
      { kind: "media", usage },
      [0x03, usage, 0, 0],
    ]),
    ...(
      [
        ["left", [0x01, 0x01, 0x01, 0]],
        ["right", [0x01, 0x01, 0x02, 0]],
        ["middle", [0x01, 0x01, 0x04, 0]],
        ["back", [0x01, 0x01, 0x08, 0]],
        ["forward", [0x01, 0x01, 0x10, 0]],
        ["wheel-up", [0x01, 0x03, 0x01, 0]],
        ["wheel-down", [0x01, 0x03, 0xff, 0]],
      ] as const
    ).map(([input, bytes]): [string, KeyAction, number[]] => [
      `mouse ${input}`,
      { kind: "mouse", input },
      [...bytes],
    ]),
  ];

  test.each(actions)("encodes %s on both layers", (_name, action, bytes) => {
    for (const layer of LAYERS) {
      expect(tableOf(layer, { [CAPS]: action })).toEqual(expectedTable({ [CAPS]: bytes }));
    }
  });

  test("covers every offered media key and mouse input", () => {
    expect(MEDIA_KEYS).toHaveLength(7);
    expect(MOUSE_INPUTS).toHaveLength(7);
    expect(MODIFIERS).toHaveLength(8);
    const offered = KEY_USAGES.map(({ value }) => value);
    const range = (first: number, last: number) =>
      Array.from({ length: last - first + 1 }, (_, index) => first + index);
    expect(offered).toEqual([...range(0x04, 0x31), ...range(0x33, 0x52), 0x65]);
  });

  test("puts each of the 81 keys at its ID times four and nowhere else", () => {
    expect(AK820_LIGHTING_KEYS).toHaveLength(81);
    for (const { id } of AK820_LIGHTING_KEYS.filter(({ id }) => id !== FN)) {
      expect(tableOf("base", { [id]: { kind: "disabled" } })).toEqual(
        expectedTable({ [id]: [0x05, 0x03, 0, 0] }),
      );
    }
  });

  test("locks Fn on both layers and five more keys on the Fn layer", () => {
    const remap = { kind: "disabled" } as const;
    for (const layer of LAYERS) {
      expect(() => buildKeyLayerPackets(layer, { [FN]: remap })).toThrow(/locked/);
    }
    for (const id of FN_ONLY_LOCKED) {
      expect(() => buildKeyLayerPackets("fn", { [id]: remap })).toThrow(/locked/);
      expect(() => buildKeyLayerPackets("base", { [id]: remap })).not.toThrow();
    }
    const lockedOn = (layer: KeyLayer) =>
      AK820_LIGHTING_KEYS.filter(({ id }) => isKeyLocked(layer, id)).map(({ id }) => id);
    expect(lockedOn("base")).toEqual([FN]);
    expect(lockedOn("fn").sort()).toEqual([...FN_ONLY_LOCKED, FN].sort());
  });

  test.each([
    ["key ID", { 0: { kind: "disabled" } }],
    ["key ID with a leading zero", { "055": { kind: "disabled" } }],
    ["action", { [A]: { kind: "macro" } }],
    ["action", { [A]: null }],
    ["key usage", { [A]: { kind: "key", modifiers: 0, usage: 0x32 } }],
    ["modifier mask", { [A]: { kind: "key", modifiers: 256, usage: 0x04 } }],
    ["modifier mask", { [A]: { kind: "key", modifiers: -1, usage: 0x04 } }],
    ["modifier mask", { [A]: { kind: "key", modifiers: 1.5, usage: 0x04 } }],
    ["modifier", { [A]: { kind: "modifier", modifier: 3 } }],
    ["media usage", { [A]: { kind: "media", usage: 0x01 } }],
    ["mouse input", { [A]: { kind: "mouse", input: "up" } }],
  ])("rejects an unknown or invalid %s", (_what, remaps) => {
    expect(() => buildKeyLayerPackets("base", remaps as unknown as KeyRemaps)).toThrow();
  });

  test("rejects an unknown layer", () => {
    expect(() => buildKeyLayerPackets("tap" as KeyLayer, {})).toThrow(/unknown layer/);
  });

  test("treats a missing action as the factory default", () => {
    expect(encodeKeyAction(undefined)).toEqual([0, 0, 0, 0]);
  });
});

describe("keyActionLabel", () => {
  test.each<[KeyAction, string]>([
    [{ kind: "disabled" }, "Disabled"],
    [{ kind: "key", modifiers: 0x03, usage: 0x06 }, "Left Ctrl + Left Shift + C"],
    [{ kind: "modifier", modifier: 0x01 }, "Left Ctrl"],
    [{ kind: "media", usage: 0xe2 }, "Mute"],
    [{ kind: "mouse", input: "wheel-up" }, "Wheel up"],
  ])("names %o", (action, label) => {
    expect(keyActionLabel(action)).toBe(label);
  });
});
