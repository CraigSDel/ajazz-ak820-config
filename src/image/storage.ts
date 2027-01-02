import { MAX_TFT_FRAMES, RGB565_FRAME_BYTES } from "../protocol/constants";

/**
 * The keyboard can't report its display image, so this browser remembers what
 * it last sent successfully. Only the first frame is kept: a whole animation
 * can be larger than the browser's storage.
 */
const STORAGE_KEY = "ak820-pro-last-sent-image-v1";

type SentImage = {
  fileNames: string[];
  frameCount: number;
  /** RGB565, as sent to the keyboard. */
  firstFrame: Uint8Array;
};

export function loadSentImage(): SentImage | undefined {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!stored || typeof stored !== "object") return undefined;
    const { fileNames, frameCount, firstFrame } = stored as Record<string, unknown>;
    if (!isFileNames(fileNames) || !isFrameCount(frameCount)) return undefined;
    if (typeof firstFrame !== "string") return undefined;
    const bytes = Uint8Array.from(atob(firstFrame), (character) => character.charCodeAt(0));
    if (bytes.length !== RGB565_FRAME_BYTES) return undefined;
    return { fileNames, frameCount, firstFrame: bytes };
  } catch {
    // Blocked or damaged storage is the same as having no record.
    return undefined;
  }
}

/** Returns whether the record was saved. */
export function rememberSentImage({ fileNames, frameCount, firstFrame }: SentImage): boolean {
  try {
    const encoded = btoa(Array.from(firstFrame, (byte) => String.fromCharCode(byte)).join(""));
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ fileNames, frameCount, firstFrame: encoded }),
    );
    return true;
  } catch {
    // Storage may be unavailable or full. The caller tells the user.
    return false;
  }
}

function isFileNames(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_TFT_FRAMES &&
    value.every((name) => typeof name === "string")
  );
}

function isFrameCount(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= MAX_TFT_FRAMES;
}
