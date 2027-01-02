import { afterEach, describe, expect, test, vi } from "vitest";
import { RGB565_FRAME_BYTES } from "../../protocol/constants";
import { loadSentImage, rememberSentImage } from "../storage";

const KEY = "ak820-pro-last-sent-image-v1";
const IMAGE = {
  fileNames: ["one.png", "two.gif"],
  frameCount: 25,
  firstFrame: Uint8Array.from({ length: RGB565_FRAME_BYTES }, (_, index) => index & 0xff),
};

afterEach(() => vi.unstubAllGlobals());

describe("sent image storage", () => {
  test("keeps the file names, frame count and first frame", () => {
    expect(rememberSentImage(IMAGE)).toBe(true);

    expect(loadSentImage()).toEqual(IMAGE);
  });

  test.each([
    ["no file names", { fileNames: [] }],
    ["a file name that is not text", { fileNames: [7] }],
    ["no frames", { frameCount: 0 }],
    ["more frames than the keyboard holds", { frameCount: 256 }],
    ["a fractional frame count", { frameCount: 1.5 }],
    ["a frame of the wrong length", { firstFrame: btoa("short") }],
    ["a frame that is not base64", { firstFrame: "***" }],
    ["a missing frame", { firstFrame: undefined }],
  ])("ignores a record with %s", (_name, change) => {
    rememberSentImage(IMAGE);
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "");
    localStorage.setItem(KEY, JSON.stringify({ ...stored, ...change }));

    expect(loadSentImage()).toBeUndefined();
  });

  test.each(["not json", "null", "7"])("has no record when storage holds %s", (stored) => {
    localStorage.setItem(KEY, stored);

    expect(loadSentImage()).toBeUndefined();
  });

  test("reports that a record could not be saved when storage is blocked", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });

    expect(rememberSentImage(IMAGE)).toBe(false);
    expect(loadSentImage()).toBeUndefined();
  });
});
