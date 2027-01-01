import { act } from "@testing-library/preact";
import { vi } from "vitest";

/** Longer than any lighting or sleep operation takes. */
const OPERATION_LIMIT_MS = 5000;

/** Moves the fake clock on, and lets the interface update. */
export async function advance(milliseconds: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
}

/**
 * Runs the current device operation to its end, delays included. Needs fake
 * timers. It runs for a fixed time, because an animated preview never ends.
 */
export async function finishOperation(): Promise<void> {
  await advance(OPERATION_LIMIT_MS);
}
