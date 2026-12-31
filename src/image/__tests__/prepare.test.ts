import { createCanvas } from "canvas";
import { describe, expect, test } from "vitest";
import { MAX_TFT_FRAMES } from "../../protocol/constants";
import { prepareImages } from "../prepare";

function makePngFile(name: string, type = "image/png"): File {
  const png = new Uint8Array(createCanvas(8, 8).toBuffer("image/png"));
  return new File([png], name, { type });
}

/** A file that claims a size, so the test need not allocate it. */
function makeFileOfSize(bytes: number): File {
  const file = makePngFile("large.png");
  Object.defineProperty(file, "size", { value: bytes });
  return file;
}

describe("prepareImages", () => {
  test("asks for an image when nothing was selected", async () => {
    await expect(prepareImages([])).rejects.toThrow("Choose at least one image.");
  });

  test("rejects more files than the keyboard has frames", async () => {
    const files = Array.from({ length: MAX_TFT_FRAMES + 1 }, () => new File([], "still.png"));
    await expect(prepareImages(files)).rejects.toThrow(/no more than 255 files/);
  });

  test("rejects a selection over 50 MB in total", async () => {
    const half = 25 * 1024 * 1024;
    await expect(prepareImages([makeFileOfSize(half), makeFileOfSize(half + 1)])).rejects.toThrow(
      /combined 50 MB limit/,
    );
  });

  test("takes the type from the extension when the system gives none", async () => {
    const prepared = await prepareImages([makePngFile("PHOTO.PNG", "")]);
    expect(prepared.isSingleStill).toBe(true);
    expect(prepared.files).toMatchObject([{ name: "PHOTO.PNG", frameCount: 1 }]);
  });

  test("combines several stills into one animation, in order", async () => {
    const prepared = await prepareImages([makePngFile("one.png"), makePngFile("two.png")]);
    expect(prepared.isSingleStill).toBe(false);
    expect(prepared.files.map(({ name }) => name)).toEqual(["one.png", "two.png"]);
    expect(prepared.delaysMs).toEqual([500, 500]);
  });

  test("names the faulty file and keeps the original error as the cause", async () => {
    const files = [makePngFile("sunset.png"), new File(["text"], "notes.txt")];
    await expect(prepareImages(files)).rejects.toMatchObject({
      message: expect.stringMatching(/^“notes.txt”: Unsupported image type/),
      cause: expect.objectContaining({
        message: expect.stringMatching(/^Unsupported image type/),
      }),
    });
  });
});
