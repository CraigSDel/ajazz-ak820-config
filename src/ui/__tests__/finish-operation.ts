import { act } from "@testing-library/preact";
import { vi } from "vitest";

/**
 * Runs the current device operation to its end, delays included. Needs fake
 * timers. Do not use it while live per-key RGB streams: that never ends.
 */
export async function finishOperation(): Promise<void> {
  await act(async () => {
    await vi.runAllTimersAsync();
  });
}
