import { rgb565ToRgba } from "../image/rgb565";
import { SCREEN_HEIGHT, SCREEN_WIDTH } from "../protocol/constants";

/** Draw an RGB565 frame as the keyboard will show it. */
export function drawFrame(canvas: HTMLCanvasElement | null, rgb565: Uint8Array): void {
  const context = canvas?.getContext("2d");
  if (!context) return;
  const image = context.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
  rgb565ToRgba(rgb565, image.data);
  context.putImageData(image, 0, 0);
}
