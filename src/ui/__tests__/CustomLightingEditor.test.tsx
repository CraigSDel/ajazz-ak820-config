import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DeviceSessionProvider } from "../../device/DeviceSession";
import { MockDeviceController } from "../../device/mock-controller";
import { useCustomLightingEditor } from "../CustomLightingEditor";
import { LightingKeyboard } from "../LightingKeyboard";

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

    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(controller.sent).toHaveLength(20);
    fireEvent.click(getByRole("button", { name: "Stop live RGB" }));
    await act(async () => vi.advanceTimersByTimeAsync(260));
    expect(controller.sent).toHaveLength(20);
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
    await act(async () => vi.advanceTimersByTimeAsync(100));
    const sentBeforeDrop = controller.sent.length;

    await act(async () => controller.disconnect());
    await act(async () => controller.plugIn());
    await act(async () => vi.advanceTimersByTimeAsync(500));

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
