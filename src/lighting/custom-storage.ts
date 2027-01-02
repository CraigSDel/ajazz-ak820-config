import { CUSTOM_LED_COUNT } from "../protocol/constants";
import type { RGBColor } from "../protocol/lighting";
import { hexToRgb, rgbToHex } from "./color";

/**
 * The keyboard can't report its per-key colours, so this browser remembers
 * what it last sent successfully, as one `#rrggbb` for each key ID.
 */
const STORAGE_KEY = "ak820-pro-last-sent-custom-rgb-v1";
const HEX_COLOR = /^#[0-9a-f]{6}$/;

/** Colours indexed by key ID. */
export function loadSentCustomColors(): RGBColor[] | undefined {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!Array.isArray(stored) || stored.length !== CUSTOM_LED_COUNT) return undefined;
    if (!stored.every((color) => typeof color === "string" && HEX_COLOR.test(color))) {
      return undefined;
    }
    return stored.map(hexToRgb);
  } catch {
    // Blocked or damaged storage is the same as having no record.
    return undefined;
  }
}

/** Returns whether the record was saved. */
export function rememberSentCustomColors(colors: readonly RGBColor[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(colors.map(rgbToHex)));
    return true;
  } catch {
    // Storage may be unavailable or full. The caller tells the user.
    return false;
  }
}
