import { AK820_LIGHTING_KEYS } from "../lighting/keyboard-layout";
import { Command, commandPacket, PACKET_LENGTH, type Packet } from "./packet";

export type KeyLayer = "base" | "fn";

/** What a remapped key does. A key without an action keeps its factory default. */
export type KeyAction =
  | { kind: "disabled" }
  | { kind: "key"; modifiers: number; usage: number }
  | { kind: "modifier"; modifier: number }
  | { kind: "media"; usage: number }
  | { kind: "mouse"; input: string };

/** Actions by key ID. */
export type KeyRemaps = Partial<Record<number, KeyAction>>;

type Choice = { value: number; label: string };

/** Choices with consecutive HID usages starting at `first`. */
const usages = (first: number, labels: readonly string[]): Choice[] =>
  labels.map((label, index) => ({ value: first + index, label }));

/** HID keyboard usages that a key can be remapped to. */
export const KEY_USAGES: readonly Choice[] = [
  ...usages(0x04, [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"]),
  ...usages(0x1e, [..."1234567890"]),
  ...usages(0x28, ["Enter", "Escape", "Backspace", "Tab", "Space", "-", "=", "[", "]", "\\"]),
  ...usages(0x33, [";", "'", "`", ",", ".", "/", "Caps Lock"]),
  ...usages(0x3a, ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"]),
  ...usages(0x46, ["Print Screen", "Scroll Lock", "Pause", "Insert", "Home", "Page Up"]),
  ...usages(0x4c, ["Delete", "End", "Page Down", "Right", "Left", "Down", "Up"]),
  ...usages(0x65, ["Menu"]),
];

/** Modifier bits. */
export const MODIFIERS: readonly Choice[] = [
  { value: 0x01, label: "Left Ctrl" },
  { value: 0x02, label: "Left Shift" },
  { value: 0x04, label: "Left Alt" },
  { value: 0x08, label: "Left Win" },
  { value: 0x10, label: "Right Ctrl" },
  { value: 0x20, label: "Right Shift" },
  { value: 0x40, label: "Right Alt" },
  { value: 0x80, label: "Right Win" },
];

/** Consumer usages. */
export const MEDIA_KEYS: readonly Choice[] = [
  { value: 0xcd, label: "Play/pause" },
  { value: 0xb7, label: "Stop" },
  { value: 0xb6, label: "Previous track" },
  { value: 0xb5, label: "Next track" },
  { value: 0xe9, label: "Volume up" },
  { value: 0xea, label: "Volume down" },
  { value: 0xe2, label: "Mute" },
];

export const MOUSE_INPUTS: readonly {
  input: string;
  label: string;
  bytes: readonly number[];
}[] = [
  { input: "left", label: "Left mouse button", bytes: [0x01, 0x01, 0x01, 0x00] },
  { input: "right", label: "Right mouse button", bytes: [0x01, 0x01, 0x02, 0x00] },
  { input: "middle", label: "Middle mouse button", bytes: [0x01, 0x01, 0x04, 0x00] },
  { input: "back", label: "Back mouse button", bytes: [0x01, 0x01, 0x08, 0x00] },
  { input: "forward", label: "Forward mouse button", bytes: [0x01, 0x01, 0x10, 0x00] },
  { input: "wheel-up", label: "Wheel up", bytes: [0x01, 0x03, 0x01, 0x00] },
  { input: "wheel-down", label: "Wheel down", bytes: [0x01, 0x03, 0xff, 0x00] },
];

const FN_KEY_ID = 0x60;
/** Locked on the Fn layer by the vendor software: Esc, Backspace, Home, \ and Win. */
const FN_LAYER_LOCKED_KEY_IDS: readonly number[] = [0x01, 0x67, 0x75, 0x43, 0x5c];

export function isKeyLocked(layer: KeyLayer, keyId: number): boolean {
  return keyId === FN_KEY_ID || (layer === "fn" && FN_LAYER_LOCKED_KEY_IDS.includes(keyId));
}

function requireChoice(choices: readonly Choice[], value: number, what: string): Choice {
  const choice = choices.find((item) => item.value === value);
  if (!choice) throw new Error(`keymap: unknown ${what} ${value}`);
  return choice;
}

function requireMouseInput(input: string) {
  const mouse = MOUSE_INPUTS.find((item) => item.input === input);
  if (!mouse) throw new Error(`keymap: unknown mouse input ${input}`);
  return mouse;
}

/** The four bytes of a key's entry in a layer table. */
export function encodeKeyAction(action: KeyAction | undefined): readonly number[] {
  if (action === undefined) return [0, 0, 0, 0];
  switch (action.kind) {
    case "disabled":
      return [0x05, 0x03, 0, 0];
    case "key": {
      const { modifiers, usage } = action;
      if (!Number.isInteger(modifiers) || modifiers < 0 || modifiers > 0xff) {
        throw new Error(`keymap: invalid modifier mask ${modifiers}`);
      }
      return [0x02, modifiers, requireChoice(KEY_USAGES, usage, "key usage").value, 0];
    }
    case "modifier":
      return [0x02, requireChoice(MODIFIERS, action.modifier, "modifier").value, 0, 0];
    case "media":
      return [0x03, requireChoice(MEDIA_KEYS, action.usage, "media usage").value, 0, 0];
    case "mouse":
      return requireMouseInput(action.input).bytes;
    default:
      throw new Error("keymap: unknown action");
  }
}

/** What an action does, in words: `Left Ctrl + C`. */
export function keyActionLabel(action: KeyAction): string {
  switch (action.kind) {
    case "disabled":
      return "Disabled";
    case "key": {
      const held = MODIFIERS.filter(({ value }) => action.modifiers & value);
      const key = requireChoice(KEY_USAGES, action.usage, "key usage");
      return [...held, key].map(({ label }) => label).join(" + ");
    }
    case "modifier":
      return requireChoice(MODIFIERS, action.modifier, "modifier").label;
    case "media":
      return requireChoice(MEDIA_KEYS, action.usage, "media usage").label;
    case "mouse":
      return requireMouseInput(action.input).label;
  }
}

const LAYER_COMMANDS: Record<KeyLayer, number> = { base: Command.BaseKeys, fn: Command.FnKeys };
const TABLE_PACKET_COUNT = 9;
const TABLE_LENGTH = TABLE_PACKET_COUNT * PACKET_LENGTH;
const BYTES_PER_KEY = 4;

/**
 * START → layer command → 9 table packets → SAVE, then FINISH, which is also
 * sent on its own when the rest fails. The table replaces the whole layer, with
 * each key's action at its ID × 4 and `AA 55` at the end.
 */
export function buildKeyLayerPackets(
  layer: KeyLayer,
  remaps: KeyRemaps,
): { body: Packet[]; finish: Packet } {
  if (!Object.hasOwn(LAYER_COMMANDS, layer)) throw new Error(`keymap: unknown layer ${layer}`);
  const table = new Uint8Array(TABLE_LENGTH);
  for (const [id, action] of Object.entries(remaps)) {
    const keyId = Number(id);
    // Compared as text: the editor would not find `055`, yet it would be sent as key 55.
    if (!AK820_LIGHTING_KEYS.some((key) => String(key.id) === id)) {
      throw new Error(`keymap: unknown key ID ${id}`);
    }
    if (isKeyLocked(layer, keyId)) throw new Error(`keymap: key ID ${id} is locked`);
    table.set(encodeKeyAction(action), keyId * BYTES_PER_KEY);
  }
  table.set([0xaa, 0x55], TABLE_LENGTH - 2);

  const tablePackets = Array.from({ length: TABLE_PACKET_COUNT }, (_, index) =>
    table.slice(index * PACKET_LENGTH, (index + 1) * PACKET_LENGTH),
  );
  return {
    body: [
      commandPacket(Command.Start),
      commandPacket(LAYER_COMMANDS[layer], { flag: TABLE_PACKET_COUNT }),
      ...tablePackets,
      commandPacket(Command.Save),
    ],
    finish: commandPacket(Command.Finish),
  };
}
