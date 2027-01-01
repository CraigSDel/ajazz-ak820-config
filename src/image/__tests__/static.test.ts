import { createCanvas } from "canvas";
import { describe, expect, test } from "vitest";
import { RGB565_FRAME_BYTES, SCREEN_HEIGHT, SCREEN_WIDTH } from "../../protocol/constants";
import { inspectStaticImageDimensions, processStaticImage } from "../static";

function makeSolidColorPng(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
): Uint8Array<ArrayBuffer> {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, width, height);
  return new Uint8Array(canvas.toBuffer("image/png"));
}

function makePortraitEdgeMarkerPng(): Uint8Array<ArrayBuffer> {
  const canvas = createCanvas(50, 100);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgb(0,255,0)";
  ctx.fillRect(0, 0, 50, 100);
  ctx.fillStyle = "rgb(255,0,0)";
  ctx.fillRect(0, 0, 50, 10);
  ctx.fillStyle = "rgb(0,0,255)";
  ctx.fillRect(0, 90, 50, 10);
  return new Uint8Array(canvas.toBuffer("image/png"));
}

function makeTransparentPortraitPng(): Uint8Array<ArrayBuffer> {
  const canvas = createCanvas(50, 100);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgb(255,0,0)";
  ctx.fillRect(10, 10, 30, 80);
  return new Uint8Array(canvas.toBuffer("image/png"));
}

function rgb565At(buffer: Uint8Array, x: number, y: number): number {
  const offset = (y * SCREEN_WIDTH + x) * 2;
  return (buffer[offset + 1] << 8) | buffer[offset];
}

const JPEG_START = [0xff, 0xd8];
// An APP0 segment that comes before the frame header in most JPEG files.
const JPEG_APP0 = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
// A baseline frame header, 300 high and 500 wide.
const JPEG_FRAME_HEADER = [0xff, 0xc0, 0x00, 0x08, 0x08, 0x01, 0x2c, 0x01, 0xf4, 0x00];

/** The first 30 bytes of a WebP file: enough to hold the size of any variant. */
function makeWebpHeader(kind: string, sizeFields: Record<number, number>): Uint8Array {
  const bytes = new Uint8Array(30);
  const encoder = new TextEncoder();
  bytes.set(encoder.encode("RIFF"), 0);
  bytes.set(encoder.encode("WEBP"), 8);
  bytes.set(encoder.encode(kind), 12);
  for (const [offset, value] of Object.entries(sizeFields)) bytes[Number(offset)] = value;
  return bytes;
}

describe("inspectStaticImageDimensions", () => {
  test("finds a JPEG's size after other segments", () => {
    const jpeg = Uint8Array.from([...JPEG_START, ...JPEG_APP0, ...JPEG_FRAME_HEADER]);
    expect(inspectStaticImageDimensions(jpeg, "image/jpeg")).toEqual({ width: 500, height: 300 });
  });

  test("does not mistake a JPEG Huffman table for the frame header", () => {
    const huffmanTable = [0xff, 0xc4, 0x00, 0x09, 0, 0, 0, 0, 0, 0, 0];
    const jpeg = Uint8Array.from([...JPEG_START, ...huffmanTable, ...JPEG_FRAME_HEADER]);
    expect(inspectStaticImageDimensions(jpeg, "image/jpeg")).toEqual({ width: 500, height: 300 });
  });

  test.each([
    ["VP8X", { 24: 0xf3, 25: 0x01, 27: 0x2b, 28: 0x01 }],
    // 14 bits of width - 1, then 14 bits of height - 1.
    ["VP8L", { 20: 0x2f, 21: 0xf3, 22: 0xc1, 23: 0x4a }],
    ["VP8 ", { 23: 0x9d, 24: 0x01, 25: 0x2a, 26: 0xf4, 27: 0x01, 28: 0x2c, 29: 0x01 }],
  ])("reads the size of a %s WebP", (kind, sizeFields) => {
    const webp = makeWebpHeader(kind, sizeFields);
    expect(inspectStaticImageDimensions(webp, "image/webp")).toEqual({ width: 500, height: 300 });
  });

  test.each([
    [
      "a JPEG cut off inside its frame header",
      "image/jpeg",
      [...JPEG_START, ...JPEG_FRAME_HEADER.slice(0, 7)],
    ],
    ["a JPEG without a frame header", "image/jpeg", [...JPEG_START, ...JPEG_APP0]],
    [
      "a JPEG segment shorter than its own length field",
      "image/jpeg",
      [...JPEG_START, 0xff, 0xe0, 0x00, 0x01, 0x00, 0x00],
    ],
    ["a file that is not a JPEG", "image/jpeg", [1, 2, 3, 4]],
    ["a WebP cut off before its size", "image/webp", [...makeWebpHeader("VP8X", {}).slice(0, 29)]],
    ["a WebP of an unknown kind", "image/webp", [...makeWebpHeader("NOPE", {})]],
    ["a WebP with a damaged VP8 signature", "image/webp", [...makeWebpHeader("VP8 ", {})]],
    ["a file that is not a PNG", "image/png", [...new Uint8Array(24)]],
  ])("rejects %s", (_description, mimeType, bytes) => {
    expect(() => inspectStaticImageDimensions(Uint8Array.from(bytes), mimeType)).toThrow(
      /damaged or isn't a supported image/,
    );
  });
});

describe("processStaticImage", () => {
  test("solid-red 200x100 PNG uses red for its fitted padding", async () => {
    const pngBytes = makeSolidColorPng(200, 100, 255, 0, 0);
    const file = new File([pngBytes], "red.png", { type: "image/png" });

    const out = await processStaticImage(file);

    expect(out.byteLength).toBe(RGB565_FRAME_BYTES);
    expect(rgb565At(out, 64, 0)).toBe(0xf800);
    expect(rgb565At(out, 64, 32)).toBe(0xf800);
    expect(rgb565At(out, 64, 95)).toBe(0xf800);
    expect(rgb565At(out, 64, 127)).toBe(0xf800);
  });

  test("output is always 128x128*2 bytes regardless of input dimensions", async () => {
    const pngBytes = makeSolidColorPng(1000, 50, 0, 255, 0);
    const file = new File([pngBytes], "green.png", { type: "image/png" });

    const out = await processStaticImage(file);

    expect(out.byteLength).toBe(SCREEN_WIDTH * SCREEN_HEIGHT * 2);
  });

  test("fits a portrait image without cropping its top or bottom edges", async () => {
    const pngBytes = makePortraitEdgeMarkerPng();
    const file = new File([pngBytes], "portrait.png", { type: "image/png" });

    const out = await processStaticImage(file);

    expect(rgb565At(out, 64, 2)).toBe(0xf800); // red top edge retained
    expect(rgb565At(out, 64, 125)).toBe(0x001f); // blue bottom edge retained
    expect(rgb565At(out, 2, 64)).toBe(0x07e0); // dominant green side padding
  });

  test("does not apply dominant-color padding to a transparent image", async () => {
    const pngBytes = makeTransparentPortraitPng();
    const file = new File([pngBytes], "transparent.png", { type: "image/png" });

    const out = await processStaticImage(file);

    expect(rgb565At(out, 2, 64)).toBe(0x0000);
    expect(rgb565At(out, 64, 64)).toBe(0xf800);
  });

  test("rejects unsupported MIME type", async () => {
    const file = new File([new Uint8Array(10)], "bad.txt", { type: "text/plain" });
    await expect(processStaticImage(file)).rejects.toThrow(/unsupported/i);
  });

  test("rejects files larger than 10 MB", async () => {
    // 11 MB of zero-filled bytes — no need to actually be a valid PNG, the
    // size check runs before any decoding.
    const big = new Uint8Array(11 * 1024 * 1024);
    const file = new File([big], "huge.png", { type: "image/png" });
    await expect(processStaticImage(file)).rejects.toThrow(/too large/i);
  });

  test("reads PNG dimensions without decoding the raster", () => {
    const png = makeSolidColorPng(321, 123, 0, 0, 0);
    expect(inspectStaticImageDimensions(png, "image/png")).toEqual({
      width: 321,
      height: 123,
    });
  });

  test("rejects extreme dimensions before decoding", async () => {
    const png = makeSolidColorPng(1, 1, 0, 0, 0);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    view.setUint32(16, 20_000);
    view.setUint32(20, 20_000);
    const file = new File([png], "bomb.png", { type: "image/png" });

    await expect(processStaticImage(file)).rejects.toThrow(/safe decode limit/i);
  });
});
