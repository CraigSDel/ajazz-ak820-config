import { buildKeyLayerPackets, type KeyLayer, type KeyRemaps } from "../protocol/keymap";

/**
 * The keyboard can't report its key layers, so this browser remembers what it
 * last sent successfully. Each layer is validated with the protocol builder, so
 * stale or edited storage can never produce an invalid table.
 */
const STORAGE_KEY = "ak820-pro-last-sent-keymap-v1";

export type SentKeyLayers = Partial<Record<KeyLayer, KeyRemaps>>;

export function loadSentKeyLayers(): SentKeyLayers {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    if (!stored || typeof stored !== "object") return {};
    const { base, fn } = stored as Record<string, unknown>;
    return { base: validLayer("base", base), fn: validLayer("fn", fn) };
  } catch {
    return {};
  }
}

/** Returns whether the record was saved. */
export function rememberSentKeyLayer(layer: KeyLayer, remaps: KeyRemaps): boolean {
  try {
    const next = { ...loadSentKeyLayers(), [layer]: remaps };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    // Storage may be unavailable or full. The caller tells the user.
    return false;
  }
}

function validLayer(layer: KeyLayer, value: unknown): KeyRemaps | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  try {
    buildKeyLayerPackets(layer, value as KeyRemaps);
    return value as KeyRemaps;
  } catch {
    return undefined;
  }
}
