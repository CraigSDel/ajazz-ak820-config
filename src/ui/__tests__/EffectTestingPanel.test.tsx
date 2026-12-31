import { cleanup, fireEvent, render } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DeviceSessionProvider } from "../../device/DeviceSession";
import { MockDeviceController } from "../../device/mock-controller";
import { LightingMode } from "../../protocol/lighting";
import { EffectTestingPanel } from "../EffectTestingPanel";
import { LightingPanel } from "../LightingPanel";
import { finishOperation } from "./finish-operation";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("EffectTestingPanel", () => {
  test("never writes to the keyboard just by being opened", async () => {
    const controller = new MockDeviceController();
    await controller.connect();
    const view = render(
      <DeviceSessionProvider controller={controller}>
        <EffectTestingPanel />
      </DeviceSessionProvider>,
    );
    await finishOperation();
    expect(controller.sent).toHaveLength(0);
    expect(view.getByRole("button", { name: "Apply to keyboard" })).toBeTruthy();
  });

  const clipboardWrite = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: clipboardWrite },
    });
    clipboardWrite.mockClear();
  });

  test("uses the exact same lighting transaction as the Lighting workspace", async () => {
    localStorage.clear();
    const lightingController = new MockDeviceController();
    await lightingController.connect();
    const lighting = render(
      <DeviceSessionProvider controller={lightingController}>
        <LightingPanel />
      </DeviceSessionProvider>,
    );
    fireEvent.click(lighting.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    expect(lightingController.sent).toHaveLength(10);
    lighting.unmount();

    const testingController = new MockDeviceController();
    await testingController.connect();
    const testing = render(
      <DeviceSessionProvider controller={testingController}>
        <EffectTestingPanel />
      </DeviceSessionProvider>,
    );
    fireEvent.click(testing.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    expect(testingController.sent).toHaveLength(10);

    expect(testingController.sent.map(({ kind, bytes }) => ({ kind, bytes: [...bytes] }))).toEqual(
      lightingController.sent.map(({ kind, bytes }) => ({ kind, bytes: [...bytes] })),
    );
  });

  test("keeps recording results when the browser blocks storage", async () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is blocked", "SecurityError");
    });
    const controller = new MockDeviceController();
    await controller.connect();
    const view = render(
      <DeviceSessionProvider controller={controller}>
        <EffectTestingPanel />
      </DeviceSessionProvider>,
    );
    fireEvent.click(view.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    fireEvent.click(view.getByRole("button", { name: /^Works/ }));
    await finishOperation();

    expect(view.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("1");
  });

  test("records a result and selects and applies the next untested effect", async () => {
    localStorage.clear();
    const controller = new MockDeviceController();
    await controller.connect();
    const view = render(
      <DeviceSessionProvider controller={controller}>
        <EffectTestingPanel />
      </DeviceSessionProvider>,
    );

    const works = view.getByRole("button", { name: /Works/ }) as HTMLButtonElement;
    // Results can't be recorded for an effect that was never shown.
    expect(works.disabled).toBe(true);
    fireEvent.click(view.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    expect(controller.sent).toHaveLength(10);

    fireEvent.input(view.getByLabelText("Note · required for Wrong effect"), {
      target: { value: "steady red" },
    });
    expect(works.disabled).toBe(false);
    fireEvent.click(works);

    const report = view.getByLabelText("Current test report") as HTMLTextAreaElement;
    expect(report.value).toContain("Protocol effect 1 / Static: Works — steady red");
    expect(report.value).toContain("START, MODE_PREAMBLE, MODE_DATA, COMMIT, FINISH");
    expect(clipboardWrite).not.toHaveBeenCalled();

    fireEvent.click(view.getByRole("button", { name: "Copy report to clipboard" }));
    expect(clipboardWrite).toHaveBeenCalledWith(report.value);

    await finishOperation();
    expect(view.getByRole("heading", { name: "Single Key On" })).toBeTruthy();
    expect(controller.sent).toHaveLength(20);
    expect(controller.sent.at(-3)?.bytes[0]).toBe(LightingMode.SingleKeyOn);
  });

  test("reattempts the selected RGB effect and records it in the exported result", async () => {
    localStorage.clear();
    const controller = new MockDeviceController();
    await controller.connect();
    const view = render(
      <DeviceSessionProvider controller={controller}>
        <EffectTestingPanel />
      </DeviceSessionProvider>,
    );

    fireEvent.click(view.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    expect(controller.sent).toHaveLength(10);
    const reattempt = view.getByRole("button", {
      name: "Reattempt RGB",
    }) as HTMLButtonElement;
    expect(reattempt.disabled).toBe(false);
    fireEvent.click(reattempt);

    await finishOperation();
    expect(controller.sent).toHaveLength(20);
    const report = view.getByLabelText("Current test report") as HTMLTextAreaElement;
    expect(report.value).toContain("Protocol effect 1 / Static: Untested — RGB reapplied 1 time");

    expect(reattempt.disabled).toBe(false);
    fireEvent.click(reattempt);
    await finishOperation();
    expect(controller.sent).toHaveLength(30);
    expect(report.value).toContain("Protocol effect 1 / Static: Untested — RGB reapplied 2 times");
  });
});
