import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DeviceSessionProvider } from "../../device/DeviceSession";
import { MockDeviceController } from "../../device/mock-controller";
import { loadSentCustomColors } from "../../lighting/custom-storage";
import { useCustomLightingEditor } from "../CustomLightingEditor";
import { LightingKeyboard } from "../LightingKeyboard";
import { advance } from "./finish-operation";

function CustomLightingEditor() {
  const editor = useCustomLightingEditor();
  return (
    <>
      <LightingKeyboard mode="per-key" {...editor.keyboard} />
      {editor.controls}
    </>
  );
}

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

/** Let the async apply chain (≈20 awaited transfers) finish under fake timers. */
async function settle() {
  await act(async () => {
    for (let i = 0; i < 100; i++) await Promise.resolve();
  });
}

async function renderEditor() {
  const controller = new MockDeviceController();
  await controller.connect();
  const view = render(
    <DeviceSessionProvider controller={controller}>
      <CustomLightingEditor />
    </DeviceSessionProvider>,
  );
  return { controller, ...view };
}

const isPressed = (button: HTMLElement) => button.getAttribute("aria-pressed") === "true";

describe("CustomLightingEditor", () => {
  test("uses the standard feature interface without the optional command interface", async () => {
    const view = await renderEditor();
    expect(view.getByText("Wired interface ready")).toBeTruthy();
    expect(
      (view.getByRole("button", { name: "Apply custom RGB" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(view.queryByRole("button", { name: "Read current layout" })).toBeNull();
    expect(view.queryByRole("button", { name: "Restore previous lighting" })).toBeNull();
  });

  test("paints individual keys and supports fill and clear", async () => {
    const view = await renderEditor();
    const q = view.getByRole("button", { name: "Q" });
    fireEvent.input(view.getByLabelText("Custom paint color"), { target: { value: "#123456" } });
    fireEvent.click(q);
    expect(q.getAttribute("style")).toContain("#123456");

    fireEvent.input(view.getByLabelText("Custom paint color"), { target: { value: "#00ff00" } });
    fireEvent.click(view.getByRole("button", { name: "Fill all" }));
    expect(view.getByRole("button", { name: "W" }).getAttribute("style")).toContain("#00ff00");
    fireEvent.click(view.getByRole("button", { name: "Clear all" }));
    expect(view.getByRole("button", { name: "W" }).getAttribute("style")).toContain("#000000");
  });

  test("paints every key that a touch drags across", async () => {
    const view = await renderEditor();
    const q = view.getByRole("button", { name: "Q" });
    const w = view.getByRole("button", { name: "W" });
    // Browsers capture a touch on the key it starts on; jsdom has no pointer capture.
    const releasePointerCapture = vi.fn();
    Object.assign(q, { hasPointerCapture: () => true, releasePointerCapture });

    fireEvent.pointerDown(q, { buttons: 1, pointerId: 7 });
    fireEvent.pointerEnter(w, { buttons: 1, pointerId: 7 });

    expect(releasePointerCapture).toHaveBeenCalledWith(7);
    expect(q.getAttribute("style")).toContain("#ff0000");
    expect(w.getAttribute("style")).toContain("#ff0000");
  });

  test("moves the tab stop into the half of the keyboard that is shown", async () => {
    const view = await renderEditor();
    expect(isPressed(view.getByRole("button", { name: "All keys" }))).toBe(true);

    fireEvent.click(view.getByRole("button", { name: "Right half" }));

    expect(isPressed(view.getByRole("button", { name: "Right half" }))).toBe(true);
    expect(view.getByRole("button", { name: "Esc" }).getAttribute("tabindex")).toBe("-1");
    expect(view.getByRole("button", { name: "F8" }).getAttribute("tabindex")).toBe("0");
  });

  test("shows the other half when an arrow key moves focus into it", async () => {
    const view = await renderEditor();
    fireEvent.click(view.getByRole("button", { name: "Right half" }));

    fireEvent.keyDown(view.getByRole("button", { name: "F8" }), { key: "ArrowLeft" });

    expect(document.activeElement).toBe(view.getByRole("button", { name: "F7" }));
    expect(isPressed(view.getByRole("button", { name: "Left half" }))).toBe(true);
  });

  test("keeps showing all keys when an arrow key moves focus", async () => {
    const view = await renderEditor();
    fireEvent.keyDown(view.getByRole("button", { name: "F7" }), { key: "ArrowRight" });
    expect(isPressed(view.getByRole("button", { name: "All keys" }))).toBe(true);
  });

  test("uses one tab stop and arrow-key navigation across the keyboard", async () => {
    const view = await renderEditor();
    const esc = view.getByRole("button", { name: "Esc" });
    const f1 = view.getByRole("button", { name: "F1" });
    expect(esc.getAttribute("tabindex")).toBe("0");
    expect(f1.getAttribute("tabindex")).toBe("-1");

    esc.focus();
    fireEvent.keyDown(esc, { key: "ArrowRight" });
    expect(document.activeElement).toBe(f1);
    expect(f1.getAttribute("tabindex")).toBe("0");
  });

  test("applies custom RGB over feature reports", async () => {
    const { controller, getByRole, queryByRole } = await renderEditor();
    const apply = getByRole("button", { name: "Apply custom RGB" }) as HTMLButtonElement;
    expect(queryByRole("checkbox")).toBeNull();
    expect(apply.disabled).toBe(false);
    fireEvent.click(apply);

    await waitFor(() => expect(controller.sent).toHaveLength(10));
    expect(getByRole("button", { name: "Stop live RGB" })).toBeTruthy();
  });

  test("reports the result beside the Apply button", async () => {
    vi.useFakeTimers();
    const view = await renderEditor();
    fireEvent.click(view.getByRole("button", { name: "Apply custom RGB" }));
    await settle();

    const status = view.getByRole("status");
    expect(status.textContent).toContain("Live custom RGB active");
    expect(
      status.parentElement?.contains(view.getByRole("button", { name: "Stop live RGB" })),
    ).toBe(true);
  });

  test("keeps streaming while live RGB is active", async () => {
    vi.useFakeTimers();
    const { controller, getByRole } = await renderEditor();
    fireEvent.click(getByRole("button", { name: "Apply custom RGB" }));
    await settle();
    expect(controller.sent).toHaveLength(10);

    await advance(100);
    expect(controller.sent).toHaveLength(20);
    fireEvent.click(getByRole("button", { name: "Stop live RGB" }));
    await advance(260);
    expect(controller.sent).toHaveLength(20);
  });

  test("records the colours once, and again when a live edit is sent", async () => {
    vi.useFakeTimers();
    const view = await renderEditor();
    const save = vi.spyOn(localStorage, "setItem");
    fireEvent.click(view.getByRole("button", { name: "Apply custom RGB" }));
    await settle();
    await advance(300);
    expect(save).toHaveBeenCalledTimes(1);

    fireEvent.click(view.getByRole("button", { name: "Esc" }));
    await advance(200);

    expect(save).toHaveBeenCalledTimes(2);
    expect(loadSentCustomColors()?.[1]).toEqual({ red: 255, green: 0, blue: 0 });
  });

  test("records nothing when the transfer fails", async () => {
    vi.useFakeTimers();
    const view = await renderEditor();
    vi.spyOn(view.controller, "sendFeatureReport").mockRejectedValue(new Error("unplugged"));
    fireEvent.click(view.getByRole("button", { name: "Apply custom RGB" }));
    await settle();

    expect(view.getByRole("status").textContent).toBe("unplugged");
    expect(loadSentCustomColors()).toBeUndefined();
  });

  test("keeps live RGB running when the browser cannot save a record", async () => {
    vi.useFakeTimers();
    const view = await renderEditor();
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is blocked", "SecurityError");
    });
    fireEvent.click(view.getByRole("button", { name: "Apply custom RGB" }));
    await settle();

    expect(view.getByRole("status").textContent).toContain("could not save a record");
    expect(view.getByRole("button", { name: "Stop live RGB" })).toBeTruthy();
  });

  test.each([
    "between refreshes",
    "during a refresh",
  ])("stays stopped after a drop %s and a replug", async (timing) => {
    vi.useFakeTimers();
    const view = await renderEditor();
    const { controller } = view;
    fireEvent.click(view.getByRole("button", { name: "Apply custom RGB" }));
    await settle();
    if (timing === "during a refresh") {
      vi.spyOn(controller, "sendFeatureReport").mockImplementationOnce(
        () => new Promise<void>(() => {}),
      );
    }
    await advance(100);
    const sentBeforeDrop = controller.sent.length;

    await act(async () => controller.disconnect());
    await act(async () => controller.plugIn());
    await advance(500);

    expect(controller.isConnected()).toBe(true);
    expect(controller.sent).toHaveLength(sentBeforeDrop);
    expect(view.getByRole("button", { name: "Apply custom RGB" })).toBeTruthy();
    expect(view.getByRole("status").textContent).toBe("Keyboard was disconnected.");
  });

  test("keeps the stop control enabled during an in-flight refresh", async () => {
    vi.useFakeTimers();
    const { controller, getByRole } = await renderEditor();
    const sendFeatureReport = controller.sendFeatureReport.bind(controller);
    let sendCount = 0;

    vi.spyOn(controller, "sendFeatureReport").mockImplementation(async (report) => {
      sendCount += 1;
      if (sendCount === 11) await new Promise<void>(() => {});
      await sendFeatureReport(report);
    });

    fireEvent.click(getByRole("button", { name: "Apply custom RGB" }));
    await settle();
    expect(controller.sent).toHaveLength(10);

    await act(async () => {
      vi.advanceTimersByTime(100);
      await Promise.resolve();
    });

    const stop = getByRole("button", { name: "Stop live RGB" }) as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
  });
});
