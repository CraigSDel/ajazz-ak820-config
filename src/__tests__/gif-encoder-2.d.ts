declare module "gif-encoder-2" {
  import type { CanvasRenderingContext2D } from "canvas";

  /** The part of the package that the tests use; it ships no types. */
  export default class GIFEncoder {
    constructor(width: number, height: number);
    out: { getData(): Buffer };
    start(): void;
    setRepeat(count: number): void;
    setDelay(milliseconds: number): void;
    addFrame(context: CanvasRenderingContext2D): void;
    finish(): void;
  }
}
