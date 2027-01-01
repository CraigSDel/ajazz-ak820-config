import { DeviceFailure } from "./device/errors";
import type { DeviceTransport } from "./device/types";
import { RGB565_FRAME_BYTES } from "./protocol/constants";
import {
  buildImageCfgPacket,
  buildImageDataChunks,
  buildImageSavePacket,
  buildImageStartPacket,
} from "./protocol/image";
import { buildKeyLayerPackets, type KeyLayer, type KeyRemaps } from "./protocol/keymap";
import { buildLightingPackets, type LightingConfig } from "./protocol/lighting";
import { buildLightingSleepPackets, type LightingSleepTime } from "./protocol/lighting-sleep";
import { isCommandPacket, type Packet, refusalStatus } from "./protocol/packet";
import { buildTimeSyncPackets } from "./protocol/time";

type ProgressCallback = (fraction: number) => void;

// Inter-packet delays observed in reference implementations: ~40ms in
// aks075-linux between feature reports, 10ms in gohv with 100ms after SAVE.
// Without these the firmware appears to drop later packets even though the
// transport accepts them.
const INTER_PACKET_DELAY_MS = 50;
const POST_SAVE_DELAY_MS = 100;
const LIGHTING_RETRY_DELAY_MS = 150;
// The vendor driver leaves about 75 ms between MODE_DATA and COMMIT.
const LIGHTING_COMMIT_DELAY_MS = 75;
const CHUNK_ACK_TIMEOUT_MS = 300;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DeviceFailure({ kind: "cancelled", operation: "image upload" });
}

async function sendImageChunks(
  controller: DeviceTransport,
  chunks: readonly Uint8Array[],
  onProgress: ProgressCallback,
  signal: AbortSignal | undefined,
): Promise<void> {
  controller.clearPendingDataInputReports();
  for (const [index, chunk] of chunks.entries()) {
    throwIfCancelled(signal);
    await controller.sendReport(chunk);
    // The controller only delivers well-formed acknowledgements; anything
    // else is discarded at the transport, so absence is the only failure.
    const acknowledgement = await controller.waitForDataInputReport(CHUNK_ACK_TIMEOUT_MS);
    if (!acknowledgement) {
      throw new DeviceFailure({
        kind: "ack-timeout",
        chunkIndex: index,
        totalChunks: chunks.length,
      });
    }
    onProgress((index + 1) / chunks.length);
  }
}

/** Send a command and read its reply, waiting before and after the read as the vendor driver does. */
async function exchangeCommand(
  controller: DeviceTransport,
  packet: Packet,
): Promise<DataView | null> {
  await controller.sendFeatureReport(packet);
  await sleep(INTER_PACKET_DELAY_MS);
  const reply = await controller.receiveFeatureReport();
  await sleep(INTER_PACKET_DELAY_MS);
  return reply;
}

export async function syncTime(controller: DeviceTransport, date: Date): Promise<void> {
  // buildTimeSyncPackets throws on an invalid date.
  const [start, time, data, save] = buildTimeSyncPackets(date);

  // Mirrors the aks075 driver: short sleeps after START and TIME_DATA,
  // handshake reads after TIME and SAVE, which the firmware waits on before
  // processing the next SET.
  await controller.sendFeatureReport(start);
  await sleep(INTER_PACKET_DELAY_MS);

  await controller.sendFeatureReport(time);
  await controller.receiveFeatureReport();

  await controller.sendFeatureReport(data);
  await sleep(INTER_PACKET_DELAY_MS);

  await controller.sendFeatureReport(save);
  await controller.receiveFeatureReport();
  await sleep(POST_SAVE_DELAY_MS);
}

export async function setLighting(
  controller: DeviceTransport,
  config: LightingConfig,
): Promise<void> {
  // Built-in effects use the captured five-packet feature transaction. The
  // optional 0xFF67 command interface is reserved for custom per-key RGB; its
  // generic SET-effect command can acknowledge modes that remain dark.
  const packets = buildLightingPackets(config);
  // Told apart by identity: Glittering's MODE_DATA starts with 0x04, as a
  // command packet does.
  const modeData = packets[2];

  // Hardware testing, before COMMIT was sent, found that the keyboard sometimes
  // acknowledges the first transaction without committing it. Repeating the complete transaction is
  // the reliable equivalent of the previously required second Apply click.
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await sleep(LIGHTING_RETRY_DELAY_MS);
    for (const packet of packets) {
      if (packet === modeData) {
        await controller.sendFeatureReport(packet);
        await sleep(LIGHTING_COMMIT_DELAY_MS);
        continue;
      }
      await exchangeCommand(controller, packet);
    }
    await sleep(POST_SAVE_DELAY_MS);
  }
}

export async function setLightingSleepTime(
  controller: DeviceTransport,
  sleepTime: LightingSleepTime,
): Promise<void> {
  // Handshake after START and SLEEP only; never after the data packet.
  for (const packet of buildLightingSleepPackets(sleepTime)) {
    await controller.sendFeatureReport(packet);
    if (isCommandPacket(packet)) await controller.receiveFeatureReport();
    await sleep(INTER_PACKET_DELAY_MS);
  }
  await sleep(POST_SAVE_DELAY_MS);
}

/** Send a command, or a table packet, which has no reply to read. */
async function sendKeyPacket(controller: DeviceTransport, packet: Packet): Promise<void> {
  // No key action starts with 0x04, so a table packet never looks like a command.
  if (!isCommandPacket(packet)) {
    await controller.sendFeatureReport(packet);
    await sleep(INTER_PACKET_DELAY_MS);
    return;
  }
  const status = refusalStatus(packet[1], await exchangeCommand(controller, packet));
  if (status !== null) {
    throw new DeviceFailure({ kind: "command-refused", command: packet[1], status });
  }
}

/** Replace one whole key layer. An empty `remaps` restores its factory defaults. */
export async function sendKeyLayer(
  controller: DeviceTransport,
  layer: KeyLayer,
  remaps: KeyRemaps,
): Promise<void> {
  const { body, finish } = buildKeyLayerPackets(layer, remaps);
  const sendFinish = async () => {
    await sendKeyPacket(controller, finish);
    await sleep(POST_SAVE_DELAY_MS);
  };
  try {
    for (const packet of body) await sendKeyPacket(controller, packet);
  } catch (error) {
    // FINISH without SAVE ends the transaction. It is tried once.
    try {
      await sendFinish();
    } catch {
      // Dropped on purpose: the first error says what went wrong.
    }
    throw error;
  }
  await sendFinish();
}

type UploadOptions = {
  onProgress: ProgressCallback;
  /** Aborting stops before the next chunk; the keyboard keeps its previous image. */
  signal?: AbortSignal;
};

/**
 * Upload one or more RGB565 frames to the TFT using the AKS075 framing:
 * START → IMAGE_CFG(chunk count) → 256-byte header + pixels → SAVE.
 * `delaysMs` is omitted for a single still image (header delay 0).
 */
export async function uploadImage(
  controller: DeviceTransport,
  frames: readonly Uint8Array[],
  delaysMs: readonly number[] | undefined,
  { onProgress, signal }: UploadOptions,
): Promise<void> {
  for (const frame of frames) {
    if (frame.byteLength !== RGB565_FRAME_BYTES) {
      throw new DeviceFailure({
        kind: "validation",
        message: `Image buffer must be ${RGB565_FRAME_BYTES} bytes, got ${frame.byteLength}`,
      });
    }
  }
  if (delaysMs && frames.length !== delaysMs.length) {
    throw new DeviceFailure({
      kind: "validation",
      message: `Frame count ${frames.length} does not match delays length ${delaysMs.length}`,
    });
  }

  const chunks = buildImageDataChunks(frames, delaysMs);
  throwIfCancelled(signal);
  onProgress(0);

  await controller.sendFeatureReport(buildImageStartPacket());
  await controller.receiveFeatureReport();

  await controller.sendFeatureReport(buildImageCfgPacket(chunks.length));
  await controller.receiveFeatureReport();

  await sendImageChunks(controller, chunks, onProgress, signal);

  await sleep(INTER_PACKET_DELAY_MS);
  await controller.sendFeatureReport(buildImageSavePacket());
  await controller.receiveFeatureReport();
  await sleep(POST_SAVE_DELAY_MS);
  onProgress(1);
}
