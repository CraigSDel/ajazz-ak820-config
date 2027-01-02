import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MockDeviceController } from "../device/mock-controller";
import {
  readCustomColors,
  sendKeyLayer,
  setLighting,
  setLightingSleepTime,
  syncTime,
  uploadImage,
} from "../operations";
import { RGB565_FRAME_BYTES } from "../protocol/constants";
import { LightingDirection, LightingMode } from "../protocol/lighting";
import { LightingSleepTime } from "../protocol/lighting-sleep";

const LIGHTING_CONFIG = {
  mode: LightingMode.Static,
  color: { red: 255, green: 0, blue: 0 },
  rainbow: false,
  brightness: 5 as const,
  speed: 2 as const,
  direction: LightingDirection.Left,
};

/** Command byte of each sent packet: `04 <cmd>` packets report <cmd>, data packets their lead byte. */
const commands = (ctrl: MockDeviceController) =>
  ctrl.sent.map(({ bytes }) => (bytes[0] === 0x04 ? bytes[1] : bytes[0]));

afterEach(() => {
  vi.useRealTimers();
});

describe("syncTime", () => {
  test("sends START, TIME, TIME_DATA, SAVE and reads after TIME and SAVE", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    await syncTime(ctrl, new Date("2026-05-16T14:30:45"));
    expect(ctrl.sent.every(({ kind }) => kind === "feature")).toBe(true);
    expect(commands(ctrl)).toEqual([0x18, 0x28, 0x00, 0x02]);
    expect(ctrl.featureReads).toBe(2);
  });

  test("throws on invalid date", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    await expect(syncTime(ctrl, new Date("not-a-date"))).rejects.toThrow(/invalid date/i);
  });
});

describe("setLighting", () => {
  const PASS = [0x18, 0x13, 0x01, 0x02, 0xf0];

  test("sends the complete START, MODE, MODE_DATA, COMMIT, FINISH transaction twice", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();

    await setLighting(ctrl, LIGHTING_CONFIG);

    expect(commands(ctrl)).toEqual([...PASS, ...PASS]);
    expect(ctrl.sent.slice(0, 5).map(({ bytes }) => bytes[8])).toEqual([1, 1, 0, 0, 1]);
  });

  test.each(
    Object.values(LightingMode),
  )("reads after the four command packets only for mode %i", async (mode) => {
    vi.useFakeTimers();
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const done = setLighting(ctrl, { ...LIGHTING_CONFIG, mode });
    await vi.runAllTimersAsync();
    await done;
    expect(ctrl.featureReads).toBe(8);
  });

  test("waits before each read and longer between MODE_DATA and COMMIT", async () => {
    vi.useFakeTimers();
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const events: { kind: "send" | "read"; at: number }[] = [];
    const send = ctrl.sendFeatureReport.bind(ctrl);
    ctrl.sendFeatureReport = (packet) => {
      events.push({ kind: "send", at: Date.now() });
      return send(packet);
    };
    ctrl.receiveFeatureReport = async () => {
      events.push({ kind: "read", at: Date.now() });
      return null;
    };

    const done = setLighting(ctrl, LIGHTING_CONFIG);
    await vi.runAllTimersAsync();
    await done;

    const reads = events.flatMap((event, index) =>
      event.kind === "read" ? [event.at - events[index - 1].at] : [],
    );
    expect(reads).toHaveLength(8);
    expect(Math.min(...reads)).toBeGreaterThanOrEqual(50);
    const sends = events.filter(({ kind }) => kind === "send");
    for (const modeData of [2, 7]) {
      expect(sends[modeData + 1].at - sends[modeData].at).toBeGreaterThanOrEqual(75);
    }
  });

  test.each([
    ["MODE_DATA", 3],
    ["COMMIT", 4],
  ])("stops the transaction and exposes a failure to send %s", async (_name, failSendAt) => {
    const ctrl = new MockDeviceController({ failSendAt });
    await ctrl.connect();

    await expect(setLighting(ctrl, LIGHTING_CONFIG)).rejects.toMatchObject({
      name: "DeviceFailure",
      error: { kind: "transfer-failed" },
    });
    expect(ctrl.sent).toHaveLength(failSendAt - 1);
  });
});

describe("setLightingSleepTime", () => {
  test("sends START, SLEEP and data, reading only after the command packets", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();

    await setLightingSleepTime(ctrl, LightingSleepTime.FiveMinutes);

    expect(commands(ctrl)).toEqual([0x18, 0x17, 0x00]);
    expect(ctrl.sent[2].bytes[8]).toBe(LightingSleepTime.FiveMinutes);
    expect(ctrl.featureReads).toBe(2);
  });
});

describe("sendKeyLayer", () => {
  const TABLES = new Array<number>(9).fill(0);
  const sequence = (layerCommand: number) => [0x18, layerCommand, ...TABLES, 0x02, 0xf0];
  const REMAPS = {};

  /** The first byte of a table packet is 0 here: no key is remapped. */
  async function connected(options?: { failSendAt?: number }) {
    const ctrl = new MockDeviceController(options);
    await ctrl.connect();
    return ctrl;
  }

  async function run(done: Promise<void>): Promise<unknown> {
    const outcome = done.then(
      () => undefined,
      (error: unknown) => error,
    );
    await vi.runAllTimersAsync();
    return outcome;
  }

  /** Answers each command with its status, and other commands as accepted. */
  function replyWith(ctrl: MockDeviceController, statuses: Record<number, number>) {
    ctrl.receiveFeatureReport = async () => {
      const command = ctrl.sent.at(-1)?.bytes[1] ?? 0;
      return new DataView(Uint8Array.of(0x04, command, 0, statuses[command] ?? 1).buffer);
    };
  }

  beforeEach(() => vi.useFakeTimers());

  test.each([
    ["base", 0x11],
    ["fn", 0x27],
  ] as const)("sends the %s layer once and reads after its commands only", async (layer, code) => {
    const ctrl = await connected();

    await expect(run(sendKeyLayer(ctrl, layer, REMAPS))).resolves.toBeUndefined();

    expect(commands(ctrl)).toEqual(sequence(code));
    expect(ctrl.featureReads).toBe(4);
  });

  test("waits around each read, after each table packet and after FINISH", async () => {
    const ctrl = await connected();
    const times: number[] = [];
    const send = ctrl.sendFeatureReport.bind(ctrl);
    ctrl.sendFeatureReport = (packet) => {
      times.push(Date.now());
      return send(packet);
    };
    const startedAt = Date.now();
    let finishedAt = 0;

    await run(
      sendKeyLayer(ctrl, "base", REMAPS).then(() => {
        finishedAt = Date.now();
      }),
    );

    const gaps = times.slice(1).map((at, index) => at - times[index]);
    expect(gaps).toEqual([100, 100, ...new Array(9).fill(50), 100]);
    expect(times[0]).toBe(startedAt);
    expect(finishedAt - (times.at(-1) ?? 0)).toBe(200);
  });

  test.each([
    ["no reply", null],
    ["a short reply", new DataView(Uint8Array.of(0x04, 0x18, 0).buffer)],
    ["an unrelated reply", new DataView(Uint8Array.of(0x04, 0x99, 0, 0xff).buffer)],
  ])("tolerates %s", async (_name, reply) => {
    const ctrl = await connected();
    ctrl.receiveFeatureReport = async () => reply;

    await expect(run(sendKeyLayer(ctrl, "base", REMAPS))).resolves.toBeUndefined();
    expect(commands(ctrl)).toEqual(sequence(0x11));
  });

  test.each([
    [0x18, 0xff, [0x18, 0xf0], "0x18 (status 0xff)"],
    [0x11, 0xff, [0x18, 0x11, 0xf0], "0x11 (status 0xff)"],
    [0x11, 0x00, [0x18, 0x11, 0xf0], "0x11 (status 0x00)"],
    [0x02, 0xff, sequence(0x11), "0x02 (status 0xff)"],
    [0xf0, 0xff, sequence(0x11), "0xf0 (status 0xff)"],
  ])("stops when command %i is refused with status %i", async (code, status, sent, text) => {
    const ctrl = await connected();
    replyWith(ctrl, { [code]: status });

    const error = await run(sendKeyLayer(ctrl, "base", REMAPS));

    expect(error).toMatchObject({ message: `The keyboard refused command ${text}.` });
    expect(commands(ctrl)).toEqual(sent);
  });

  test("reports the first refusal when FINISH is refused too", async () => {
    const ctrl = await connected();
    replyWith(ctrl, { 17: 0xff, 240: 0xff });

    const error = await run(sendKeyLayer(ctrl, "base", REMAPS));

    expect(error).toMatchObject({ error: { kind: "command-refused", command: 0x11 } });
    expect(commands(ctrl)).toEqual([0x18, 0x11, 0xf0]);
  });

  test.each(
    Array.from({ length: 12 }, (_, index) => index + 1),
  )("sends only FINISH after a failure of send %i", async (failSendAt) => {
    const ctrl = await connected({ failSendAt });

    const error = await run(sendKeyLayer(ctrl, "base", REMAPS));

    expect(error).toMatchObject({ error: { kind: "transfer-failed" } });
    expect(commands(ctrl)).toEqual([...sequence(0x11).slice(0, failSendAt - 1), 0xf0]);
  });

  test("does not repeat a FINISH that fails", async () => {
    const ctrl = await connected({ failSendAt: 13 });

    const error = await run(sendKeyLayer(ctrl, "base", REMAPS));

    expect(error).toMatchObject({ error: { kind: "transfer-failed", command: 0xf0 } });
    expect(commands(ctrl)).toEqual(sequence(0x11).slice(0, 12));
  });

  test("keeps the original error when FINISH cannot be sent either", async () => {
    const ctrl = await connected();
    let sends = 0;
    ctrl.sendFeatureReport = async () => {
      sends += 1;
      throw new Error(`send ${sends} failed`);
    };

    const error = await run(sendKeyLayer(ctrl, "base", REMAPS));

    expect(error).toMatchObject({ message: "send 1 failed" });
    expect(sends).toBe(2);
  });

  test("sends nothing more after a disconnection halfway", async () => {
    const ctrl = await connected();
    const send = ctrl.sendFeatureReport.bind(ctrl);
    ctrl.sendFeatureReport = async (packet) => {
      await send(packet);
      if (ctrl.sent.length === 6) await ctrl.disconnect();
    };

    const error = await run(sendKeyLayer(ctrl, "base", REMAPS));

    expect(error).toMatchObject({ message: "Keyboard was disconnected." });
    expect(ctrl.sent).toHaveLength(6);
  });
});

const uploadStaticImage = (
  ctrl: MockDeviceController,
  frame: Uint8Array,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
) => uploadImage(ctrl, [frame], undefined, { onProgress, signal });

const uploadAnimatedImage = (
  ctrl: MockDeviceController,
  frames: Uint8Array[],
  delaysMs: number[],
  onProgress: (fraction: number) => void,
) => uploadImage(ctrl, frames, delaysMs, { onProgress });

describe("uploadImage: single still", () => {
  test("sends START + CFG + 9 chunks of 4096 + SAVE", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const buf = new Uint8Array(RGB565_FRAME_BYTES);
    const progress: number[] = [];

    await uploadStaticImage(ctrl, buf, (p) => progress.push(p));

    // 9 chunks of 4096 bytes per frame.
    // Sequence: START + CFG + 9 chunks + SAVE = 12 reports.
    expect(ctrl.sent).toHaveLength(12);

    expect(ctrl.sent[0].kind).toBe("feature");
    expect(ctrl.sent[1].kind).toBe("feature");
    expect(ctrl.sent[0].bytes[8]).toBe(0x00); // START without enable flag
    expect(ctrl.sent[1].bytes[2]).toBe(0x03); // IMAGE_CFG sub-command
    for (let i = 0; i < 9; i++) {
      expect(ctrl.sent[2 + i].kind).toBe("output");
      expect(ctrl.sent[2 + i].bytes.byteLength).toBe(4096);
    }
    expect(ctrl.sent[2].bytes[0]).toBe(0x01);
    expect(ctrl.sent[2].bytes[1]).toBe(0x00);
    expect(ctrl.sent[2].bytes[2]).toBe(0xff);
    expect(ctrl.sent[11].kind).toBe("feature");
    expect(commands(ctrl)[11]).toBe(0x02);

    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
    for (let i = 1; i < progress.length; i++) {
      expect(progress[i]).toBeGreaterThanOrEqual(progress[i - 1]);
    }
  });

  test("rejects wrong-sized buffer", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    await expect(uploadStaticImage(ctrl, new Uint8Array(100), () => {})).rejects.toThrow(/32768/);
  });

  test("aborts before SAVE when a data chunk is not acknowledged", async () => {
    const ctrl = new MockDeviceController({ dataAckResponds: false });
    await ctrl.connect();

    await expect(
      uploadStaticImage(ctrl, new Uint8Array(RGB565_FRAME_BYTES), () => {}),
    ).rejects.toMatchObject({ error: { kind: "ack-timeout", chunkIndex: 0 } });

    expect(ctrl.sent).toHaveLength(3);
    expect(ctrl.sent.at(-1)?.kind).toBe("output");
  });

  test("stops before the next chunk and never sends SAVE when cancelled", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const abort = new AbortController();

    await expect(
      uploadStaticImage(
        ctrl,
        new Uint8Array(RGB565_FRAME_BYTES),
        (fraction) => {
          if (fraction > 0) abort.abort();
        },
        abort.signal,
      ),
    ).rejects.toMatchObject({ error: { kind: "cancelled" } });

    // START + CFG + exactly one chunk, then nothing.
    expect(ctrl.sent).toHaveLength(3);
    expect(ctrl.sent.at(-1)?.kind).toBe("output");
  });

  test("does not touch the keyboard when cancelled before starting", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const abort = new AbortController();
    abort.abort();

    await expect(
      uploadStaticImage(ctrl, new Uint8Array(RGB565_FRAME_BYTES), () => {}, abort.signal),
    ).rejects.toMatchObject({ error: { kind: "cancelled" } });
    expect(ctrl.sent).toHaveLength(0);
  });
});

describe("uploadImage: animation (AKS075 path)", () => {
  test("3 frames → 25 chunks (with 256-byte header) + START + CFG + SAVE", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const frames = [
      new Uint8Array(RGB565_FRAME_BYTES),
      new Uint8Array(RGB565_FRAME_BYTES),
      new Uint8Array(RGB565_FRAME_BYTES),
    ];
    const delaysMs = [100, 100, 100];
    const progress: number[] = [];

    await uploadAnimatedImage(ctrl, frames, delaysMs, (p) => progress.push(p));

    // AKS075 framing: 256 (header) + 3 * 32768 = 98560 → ceil/4096 = 25 chunks.
    // Sequence: START + CFG + 25 chunks + SAVE = 28 reports.
    expect(ctrl.sent).toHaveLength(28);
    // CFG uses sub-command 0x03 (AKS075) at offset 2.
    expect(ctrl.sent[1].bytes[2]).toBe(0x03);
    // Final packet is SAVE (0x02), not FINISH (0xF0).
    expect(commands(ctrl)[27]).toBe(0x02);
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
  });

  test("rejects mismatched frames/delays length", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const frames = [new Uint8Array(RGB565_FRAME_BYTES)];
    await expect(uploadAnimatedImage(ctrl, frames, [100, 200], () => {})).rejects.toThrow(/delay/i);
  });
});

describe("readCustomColors", () => {
  const ACKNOWLEDGEMENT = [0x04, 0xf5, 0, 0x01];
  const reply = (bytes: readonly number[], length = 64) => {
    const packet = new Uint8Array(length);
    packet.set(bytes);
    return packet;
  };
  const firstBytes = (replies: readonly DataView[]) => replies.map((view) => view.getUint8(0));

  async function read(featureReplies: Uint8Array<ArrayBuffer>[]) {
    vi.useFakeTimers();
    const ctrl = new MockDeviceController({ featureReplies });
    await ctrl.connect();
    const outcome = readCustomColors(ctrl).catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    return { ctrl, outcome: await outcome };
  }

  test("asks for nine blocks, then sends the save command, without START or FINISH", async () => {
    const { ctrl } = await read([]);

    const request = reply([0x04, 0xf5, 0, 0, 0, 0, 0, 0, 9]);
    expect(ctrl.sent.map(({ bytes }) => [...bytes])).toEqual([
      [...request],
      [...reply([0x04, 0x02])],
    ]);
  });

  test("returns the acknowledgement, nine blocks and the reply to the save command", async () => {
    const blocks = Array.from({ length: 9 }, (_, index) => reply([0x10 + index]));
    const { ctrl, outcome } = await read([
      reply(ACKNOWLEDGEMENT),
      ...blocks,
      reply([0x04, 0x02, 0, 0xff]),
    ]);

    const { replies, saveReply } = outcome as Awaited<ReturnType<typeof readCustomColors>>;
    expect(firstBytes(replies)).toEqual([0x04, 16, 17, 18, 19, 20, 21, 22, 23, 24]);
    expect(saveReply?.getUint8(3)).toBe(0xff);
    expect(ctrl.featureReads).toBe(11);
  });

  test("keeps a short reply but stops reading after it", async () => {
    const { ctrl, outcome } = await read([reply([0x10]), reply([0x11], 8), reply([0x12])]);

    const { replies } = outcome as Awaited<ReturnType<typeof readCustomColors>>;
    expect(firstBytes(replies)).toEqual([0x10, 0x11]);
    expect(commands(ctrl)).toEqual([0xf5, 0x02]);
  });

  test("sends nothing more after a refusal", async () => {
    const { ctrl, outcome } = await read([reply([0x04, 0xf5, 0, 0xff])]);

    expect(outcome).toMatchObject({ error: { kind: "command-refused", command: 0xf5 } });
    expect(commands(ctrl)).toEqual([0xf5]);
  });

  test("fails and sends nothing more when the keyboard is unplugged during the read", async () => {
    vi.useFakeTimers();
    const ctrl = new MockDeviceController({ featureReplies: [reply([0x10]), reply([0x11])] });
    await ctrl.connect();
    const outcome = readCustomColors(ctrl).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(60);
    await ctrl.disconnect();
    await vi.runAllTimersAsync();

    expect(await outcome).toMatchObject({ error: { kind: "device-disconnected" } });
    expect(commands(ctrl)).toEqual([0xf5]);
  });
});
