import { cleanup, fireEvent, render, waitFor } from "@testing-library/preact";
import { createCanvas } from "canvas";
import GIFEncoder from "gif-encoder-2";
import { afterEach, describe, expect, test, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

import { DeviceSessionProvider } from "../../device/DeviceSession";
import { MockDeviceController } from "../../device/mock-controller";
import { IMAGE_PRESETS } from "../../image/presets";
import { loadSentImage } from "../../image/storage";
import { ImagePanel } from "../ImagePanel";
import { finishOperation } from "./finish-operation";

function renderPanel(controller: MockDeviceController) {
  return render(
    <DeviceSessionProvider controller={controller}>
      <ImagePanel />
    </DeviceSessionProvider>,
  );
}

function dropFile(view: ReturnType<typeof renderPanel>, file: File): void {
  fireEvent.drop(view.getByRole("region", { name: /Drop image files here/ }), {
    dataTransfer: { files: [file] },
  });
}

function pngFile(name: string): File {
  return new File([pngBytes()], name, { type: "image/png" });
}

async function waitForStatus(view: ReturnType<typeof renderPanel>, text: string): Promise<void> {
  await waitFor(() => expect(view.getByRole("status").textContent).toContain(text));
}

function selectedNames(view: ReturnType<typeof renderPanel>): (string | undefined)[] {
  return view
    .getAllByRole("listitem", { hidden: true })
    .map((item) => item.querySelector("span")?.textContent ?? undefined);
}

/** Decoding an image needs real time, so call this once the image is ready. */
async function upload(view: ReturnType<typeof renderPanel>): Promise<void> {
  vi.useFakeTimers();
  fireEvent.click(view.getByRole("button", { name: "Upload image to keyboard" }));
  await finishOperation();
}

describe("ImagePanel", () => {
  test("prepares a preview without a keyboard but only sends once connected", async () => {
    const ctrl = new MockDeviceController();
    mockPresetFetch("java_duke.webp");
    const view = renderPanel(ctrl);
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.disabled).toBe(false);
    expect(input.multiple).toBe(true);

    fireEvent.click(view.getByRole("button", { name: "Java Duke" }));
    await waitFor(() => expect(view.getByRole("status").textContent).toContain("1 image ready"));
    const send = view.getByRole("button", {
      name: "Upload image to keyboard",
    }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(view.getByText(/Connect your keyboard on the Device tab/)).toBeTruthy();
    expect(ctrl.sent).toHaveLength(0);
  });

  test("adds the same file again when it is chosen twice", async () => {
    const ctrl = new MockDeviceController();
    const bytes = pngBytes();
    const view = renderPanel(ctrl);
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    const choose = () => {
      Object.defineProperty(input, "files", {
        configurable: true,
        value: [new File([bytes], "sunset.png", { type: "image/png" })],
      });
      fireEvent.change(input);
    };

    choose();
    await waitFor(() => expect(view.getByRole("status").textContent).toContain("1 image ready"));
    expect(input.value).toBe("");
    choose();
    await waitFor(() => expect(view.getByRole("status").textContent).toContain("2 images ready"));
  });

  test("sends images added one at a time together, in order", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const view = renderPanel(ctrl);
    dropFile(view, pngFile("one.png"));
    await waitForStatus(view, "1 image ready");
    dropFile(view, pngFile("two.png"));
    await waitForStatus(view, "2 images ready (2 frames)");
    expect(selectedNames(view)).toEqual(["one.png", "two.png"]);

    await upload(view);

    expect(view.getByRole("status").textContent).toBe("Uploaded");
    const chunks = ctrl.sent.filter(({ kind }) => kind === "output");
    // 256-byte header + 2 × 32768 pixel bytes → 17 chunks of 4096.
    expect(chunks).toHaveLength(17);
    // Two frames, each held for 500 ms in 2 ms units.
    expect(Array.from(chunks[0]?.bytes.slice(0, 3) ?? [])).toEqual([2, 250, 250]);
  });

  test("adds a bundled image after the chosen images", async () => {
    mockPresetFetch("java_duke.webp");
    const view = renderPanel(new MockDeviceController());
    dropFile(view, pngFile("one.png"));
    await waitForStatus(view, "1 image ready");
    fireEvent.click(view.getByRole("button", { name: "Java Duke" }));
    await waitForStatus(view, "2 images ready");
    expect(selectedNames(view)).toEqual(["one.png", "java_duke.webp"]);
  });

  test("keeps the earlier images ready when an added file fails", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const view = renderPanel(ctrl);
    dropFile(view, pngFile("one.png"));
    await waitForStatus(view, "1 image ready");
    dropFile(view, new File(["not an image"], "notes.txt", { type: "text/plain" }));
    await waitForStatus(view, "“notes.txt”: Unsupported image type");

    expect(selectedNames(view)).toEqual(["one.png"]);
    await upload(view);
    expect(view.getByRole("status").textContent).toBe("Uploaded");
  });

  test("starts a new selection after the images are cleared", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const view = renderPanel(ctrl);
    dropFile(view, pngFile("one.png"));
    await waitForStatus(view, "1 image ready");
    expect(view.getByText("Add images")).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: "Clear images" }));
    expect(view.queryAllByRole("listitem", { hidden: true })).toHaveLength(0);
    expect(view.getByText("Choose images")).toBeTruthy();
    const send = view.getByRole("button", { name: "Upload image to keyboard" });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    const canvas = view.getByLabelText("Keyboard display image preview") as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")?.getImageData(0, 0, 128, 128).data;
    expect(pixels?.every((value) => value === 0)).toBe(true);

    dropFile(view, pngFile("two.png"));
    await waitForStatus(view, "1 image ready");
    expect(selectedNames(view)).toEqual(["two.png"]);
  });

  test("names the file that could not be prepared in a multi-file selection", async () => {
    const ctrl = new MockDeviceController();
    const bytes = pngBytes();
    const view = renderPanel(ctrl);
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [
        new File([bytes], "sunset.png", { type: "image/png" }),
        new File(["not an image"], "notes.txt", { type: "text/plain" }),
      ],
    });
    fireEvent.change(input);
    await waitFor(() =>
      expect(view.getByRole("status").textContent).toMatch(/“notes.txt”: Unsupported image type/),
    );
  });

  test("upload button is disabled when no file is prepared", () => {
    const ctrl = new MockDeviceController();
    const { getByRole } = renderPanel(ctrl);
    const btn = getByRole("button", { name: /upload/i }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  test("offers every bundled image as a preset", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const { getByRole } = renderPanel(ctrl);

    for (const preset of IMAGE_PRESETS) {
      expect(getByRole("button", { name: preset.name })).toBeTruthy();
    }
  });

  test("puts Choose images before the bundled images and Send after them", () => {
    const view = renderPanel(new MockDeviceController());
    const inOrder = [
      view.getByText("Choose images"),
      view.getByRole("group", { name: "Try a bundled image" }),
      view.getByRole("button", { name: "Upload image to keyboard" }),
    ];

    for (const [index, later] of inOrder.slice(1).entries()) {
      expect(
        inOrder[index].compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  test("processes and uploads a bundled image through the device pipeline", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const preset = mockPresetFetch("java_duke.webp");
    const view = renderPanel(ctrl);

    fireEvent.click(view.getByRole("button", { name: preset.name }));
    await waitFor(() => expect(view.getByRole("status").textContent).toContain("1 image ready"));
    await upload(view);
    expect(view.getByRole("status").textContent).toBe("Uploaded");

    expect(ctrl.sent.filter(({ kind }) => kind === "output")).toHaveLength(9);
    expect(ctrl.sent.filter(({ kind }) => kind === "feature")).toHaveLength(3);
  });

  test("reports a cancelled upload and never saves it", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const view = renderPanel(ctrl);
    dropFile(view, pngFile("sunset.png"));
    await waitFor(() => expect(view.getByRole("status").textContent).toContain("1 image ready"));
    vi.spyOn(ctrl, "waitForDataInputReport").mockImplementationOnce(async () => {
      fireEvent.click(view.getByRole("button", { name: "Cancel upload" }));
      return new DataView(Uint8Array.from([0x01, 0x5a, 0x02, 0x00]).buffer);
    });

    await upload(view);

    expect(view.getByRole("status").textContent).toMatch(/^Upload cancelled/);
    expect(ctrl.sent.filter(({ kind }) => kind === "output")).toHaveLength(1);
    expect(loadSentImage()).toBeUndefined();
    // Only the first two commands: the save command never follows.
    expect(ctrl.sent.filter(({ kind }) => kind === "feature")).toHaveLength(2);
    expect(view.getByRole("button", { name: "Upload image to keyboard" })).toBeTruthy();
  });

  test("says when the browser cannot save a record of an upload", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const view = renderPanel(ctrl);
    dropFile(view, pngFile("sunset.png"));
    await waitForStatus(view, "1 image ready");
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is full", "QuotaExceededError");
    });

    await upload(view);

    expect(view.getByRole("status").textContent).toBe(
      "Uploaded. This browser could not save a record of it.",
    );
  });

  test("uploads an animation with its frame timing", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const view = renderPanel(ctrl);
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new File([makeGif(24, 80)], "spin.gif", { type: "image/gif" })],
    });
    fireEvent.change(input);
    await waitFor(() => expect(view.getByRole("status").textContent).toContain("24 frames"));
    await upload(view);
    expect(view.getByRole("status").textContent).toBe("Uploaded");

    expect(loadSentImage()).toMatchObject({ fileNames: ["spin.gif"], frameCount: 24 });

    // 256-byte header + 24 × 32768 px bytes → 193 chunks of 4096.
    expect(ctrl.sent.filter(({ kind }) => kind === "output")).toHaveLength(193);
    const header = ctrl.sent.find(({ kind }) => kind === "output")?.bytes;
    expect(header?.[0]).toBe(24);
    expect(header?.[1]).toBe(40); // 80 ms in 2 ms units
  });
});

function makeGif(frameCount: number, delayMs: number): Uint8Array<ArrayBuffer> {
  const encoder = new GIFEncoder(16, 16);
  encoder.start();
  encoder.setDelay(delayMs);
  const canvas = createCanvas(16, 16);
  const ctx = canvas.getContext("2d");
  for (let frame = 0; frame < frameCount; frame++) {
    ctx.fillStyle = `hsl(${(frame * 15) % 360} 80% 50%)`;
    ctx.fillRect(0, 0, 16, 16);
    encoder.addFrame(ctx);
  }
  encoder.finish();
  return new Uint8Array(encoder.out.getData());
}

/** Serve a preset as a PNG: jsdom's canvas can't decode the shipped WebP. */
function mockPresetFetch(fileName: string) {
  const preset = IMAGE_PRESETS.find((candidate) => candidate.fileName === fileName);
  if (!preset) throw new Error(`${fileName} preset missing`);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    const canvas = createCanvas(128, 128);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#3366cc";
    ctx.fillRect(0, 0, 128, 128);
    const png = new Uint8Array(canvas.toBuffer("image/png"));
    const response = new Response(png);
    // On Node 22, Response makes Node's own Blob, which jsdom's File cannot read.
    response.blob = async () => new Blob([png], { type: "image/png" });
    return response;
  });
  return preset;
}

function pngBytes(): Uint8Array<ArrayBuffer> {
  const canvas = createCanvas(64, 32);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#cc6633";
  ctx.fillRect(0, 0, 64, 32);
  return new Uint8Array(canvas.toBuffer("image/png"));
}
