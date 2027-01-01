import { act, cleanup, fireEvent, render } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DeviceSessionProvider } from "../../device/DeviceSession";
import { MockDeviceController } from "../../device/mock-controller";
import { LightingPanel } from "../LightingPanel";
import { advance, finishOperation } from "./finish-operation";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  // Before the timers: a spy on requestAnimationFrame would keep the fake clock.
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function renderPanel(controller = new MockDeviceController()) {
  await controller.connect();
  const view = render(
    <DeviceSessionProvider controller={controller}>
      <LightingPanel />
    </DeviceSessionProvider>,
  );
  return { controller, ...view };
}

type View = Omit<Awaited<ReturnType<typeof renderPanel>>, "controller">;

/** Preview keys are hidden from assistive technology, so find them by legend. */
function keyButton(view: View, legend: string): HTMLElement {
  const legends: Record<string, string> = { Down: "↓" };
  const button = [...view.container.querySelectorAll<HTMLElement>(".keyboard-key")].find(
    (key) => key.textContent === (legends[legend] ?? legend),
  );
  if (!button) throw new Error(`No preview key ${legend}`);
  return button;
}

const keyLevel = (view: View, legend: string) =>
  Number(keyButton(view, legend).style.getPropertyValue("--key-level"));

describe("LightingPanel", () => {
  test("previews the selected color on a virtual AK820 Pro keyboard", async () => {
    const view = await renderPanel();
    const preview = view.getByLabelText(/Virtual AK820 Pro lighting preview/);
    expect(preview.getAttribute("aria-label")).toContain("#ff0000");
    expect(preview.getAttribute("aria-label")).toContain("approximate animation");

    fireEvent.input(view.getByLabelText("Lighting color"), { target: { value: "#123456" } });
    expect(preview.getAttribute("aria-label")).toContain("#123456");
  });

  test("matches the ANSI AK820 Pro hardware layout", async () => {
    const view = await renderPanel();
    const preview = view.getByLabelText(/Virtual AK820 Pro lighting preview/);
    expect(preview.querySelectorAll(".keyboard-key")).toHaveLength(81);
    expect(preview.querySelector(".keyboard-knob")).toBeTruthy();
    expect(preview.querySelector(".keyboard-screen")).toBeTruthy();
    expect(preview.querySelector(".keyboard-status-lights")?.textContent).toBe("CW");
    expect(preview.querySelectorAll(".is-accent-key")).toHaveLength(3);
  });

  test("offers quick color swatches without replacing the full color picker", async () => {
    const view = await renderPanel();
    fireEvent.click(view.getByRole("button", { name: "Use Blue" }));
    expect((view.getByLabelText("Lighting color") as HTMLInputElement).value).toBe("#0000ff");
    expect(
      view.getByLabelText(/Virtual AK820 Pro lighting preview/).getAttribute("aria-label"),
    ).toContain("#0000ff");
  });

  test("uses the AK820 Pro 1 through 5 preset levels and allows RGB steady lighting", async () => {
    const view = await renderPanel();
    const brightness = view.getByLabelText("Brightness") as HTMLInputElement;
    expect(brightness.min).toBe("1");
    expect(brightness.max).toBe("5");
    expect(view.getByText("Built-in multicolor palette")).toBeTruthy();
  });

  test("names the selected effect", async () => {
    const view = await renderPanel();
    selectEffect(view, "Scrolling");
    expect(view.getByLabelText(/Scrolling effect/)).toBeTruthy();
  });

  test("lights the yellow keycaps during Colourful and Spectrum Cycle", async () => {
    const view = await renderPanel();
    for (const name of ["Colourful", "Spectrum Cycle"]) {
      selectEffect(view, name);
      expect(["Esc", "Enter", "Space"].map((label) => keyLevel(view, label))).toEqual([1, 1, 1]);
    }
  });

  test("shows only the directions supported by the selected mode", async () => {
    const view = await renderPanel();
    expect(view.queryByLabelText("Direction")).toBeNull();
    selectEffect(view, "Scrolling");
    expect(view.getByLabelText("Direction").textContent).toContain("Up");
    expect(view.getByLabelText("Direction").textContent).toContain("Down");

    selectEffect(view, "Rolling");
    expect(view.getByLabelText("Direction").textContent).toContain("Left");
    expect(view.getByLabelText("Direction").textContent).toContain("Right");

    selectEffect(view, "Rotating");
    expect(view.getByLabelText("Direction").textContent).toContain("Left");

    selectEffect(view, "Static");
    expect(view.queryByLabelText("Direction")).toBeNull();
  });

  test("switches the same workspace between effect preview and per-key editing", async () => {
    const view = await renderPanel();
    const canvas = view.container.querySelector('[data-keyboard-canvas="ak820"]');
    const firstKey = canvas?.querySelector(".keyboard-key");

    expect(view.queryByLabelText("Custom paint color")).toBeNull();
    expect(view.queryByLabelText("RGB lighting status")).toBeNull();
    expect(view.getAllByLabelText(/AK820 Pro/)).toHaveLength(1);
    fireEvent.click(view.getByRole("button", { name: "Per-key" }));
    expect(view.getByRole("note").textContent).toContain("does not store custom per-key layouts");
    expect(view.getByLabelText("Custom paint color")).toBeTruthy();
    expect(view.getAllByLabelText(/AK820 Pro/)).toHaveLength(1);
    expect(view.queryByLabelText("Lighting effect")).toBeNull();
    expect(view.container.querySelector('[data-keyboard-canvas="ak820"]')).toBe(canvas);
    expect(canvas?.querySelector(".keyboard-key")).toBe(firstKey);
  });

  test("preserves the per-key draft when switching modes", async () => {
    const view = await renderPanel();
    fireEvent.click(view.getByRole("button", { name: "Per-key" }));
    fireEvent.input(view.getByLabelText("Custom paint color"), { target: { value: "#123456" } });
    fireEvent.click(view.getByRole("button", { name: "Q" }));

    fireEvent.click(view.getByRole("button", { name: "Effects" }));
    fireEvent.click(view.getByRole("button", { name: "Per-key" }));

    expect(view.getByRole("button", { name: "Q" }).getAttribute("style")).toContain("#123456");
  });

  test("stops live per-key streaming when switching to effects", async () => {
    const view = await renderPanel();
    fireEvent.click(view.getByRole("button", { name: "Per-key" }));
    fireEvent.click(view.getByRole("button", { name: "Apply custom RGB" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(view.getByRole("button", { name: "Stop live RGB" })).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: "Effects" }));
    fireEvent.click(view.getByRole("button", { name: "Per-key" }));
    expect(view.getByRole("button", { name: "Apply custom RGB" })).toBeTruthy();
  });

  test("hides controls which the effect metadata marks unsupported", async () => {
    const view = await renderPanel();
    expect(view.queryByLabelText("Speed")).toBeNull();
    selectEffect(view, "Spectrum Cycle");
    expect(view.queryByLabelText("Lighting color")).toBeNull();
    expect(view.queryByText("Built-in multicolor palette")).toBeNull();
    expect(view.getByLabelText("Speed")).toBeTruthy();
  });

  test("shows a key-press effect when a preview key is pressed", async () => {
    const view = await renderPanel();
    selectEffect(view, "Ripples");
    expect(view.getByText(/Press a key on the preview/)).toBeTruthy();
    expect(keyLevel(view, "G")).toBe(0);

    fireEvent.pointerDown(keyButton(view, "G"));
    expect(keyLevel(view, "G")).toBe(1);
    expect(keyLevel(view, "K")).toBe(0);

    await advance(100);
    expect(keyLevel(view, "K")).toBeGreaterThan(0);
  });

  test("ignores pressed preview keys in effects that do not react", async () => {
    const view = await renderPanel();
    expect(view.queryByText(/Press a key on the preview/)).toBeNull();
    fireEvent.pointerDown(keyButton(view, "G"));
    expect(keyLevel(view, "G")).toBe(1);
    expect(keyLevel(view, "K")).toBe(1);
  });

  test("spreads key-press effects from the side keys", async () => {
    const view = await renderPanel();
    selectEffect(view, "Explode");
    fireEvent.pointerDown(keyButton(view, "PgUp"));
    await advance(100);
    expect(keyLevel(view, "P")).toBeGreaterThan(0);
    expect(keyLevel(view, "Home")).toBe(0);
  });

  test("runs the preview faster at a higher speed", async () => {
    const levelAfterOneSecond = async (speed: string) => {
      const view = await renderPanel();
      selectEffect(view, "Breath");
      fireEvent.input(view.getByLabelText("Speed"), { target: { value: speed } });
      await advance(1000);
      const level = keyLevel(view, "G");
      view.unmount();
      return level;
    };
    expect(await levelAfterOneSecond("5")).toBeGreaterThan(await levelAfterOneSecond("1"));
  });

  test("keeps the animation running when a setting changes", async () => {
    const view = await renderPanel();
    selectEffect(view, "Breath");
    await advance(1500);
    const level = keyLevel(view, "G");
    fireEvent.click(view.getByRole("button", { name: "Use Blue" }));
    expect(keyLevel(view, "G")).toBeCloseTo(level, 1);
    expect(keyButton(view, "G").style.getPropertyValue("--key-light")).toBe("#0000ff");
  });

  test("shows a still frame when the visitor prefers reduced motion", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const view = await renderPanel();
    selectEffect(view, "Breath");
    const level = keyLevel(view, "G");
    expect(level).toBeGreaterThan(0);
    await advance(700);
    expect(keyLevel(view, "G")).toBe(level);
  });

  test("stops drawing when the panel closes", async () => {
    const view = await renderPanel();
    selectEffect(view, "Breath");
    await advance(100);
    view.unmount();
    await advance(100); // Preact requests one frame of its own to clean up.
    const requestFrame = vi.spyOn(window, "requestAnimationFrame");
    await advance(100);
    expect(requestFrame).not.toHaveBeenCalled();
  });

  test("submits lighting through the device transaction", async () => {
    const { controller, getByRole, getByText, queryByRole } = await renderPanel();
    fireEvent.click(getByRole("button", { name: "Apply to keyboard" }));
    expect((getByRole("button", { name: "Applying…" }) as HTMLButtonElement).disabled).toBe(true);
    expect(queryByRole("status")).toBeNull();
    await finishOperation();
    expect(controller.sent).toHaveLength(10);
    expect(getByText(/Lighting applied/)).toBeTruthy();
  });

  test("displays a lighting transfer failure", async () => {
    const controller = new MockDeviceController({ failSendAt: 1 });
    const view = await renderPanel(controller);
    fireEvent.click(view.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    expect(view.getByRole("status").textContent).toMatch(/Transfer to the keyboard failed/);
  });

  test.each([
    ["success", {}, /Lighting applied/],
    ["failure", { failSendAt: 1 }, /Transfer to the keyboard failed/],
  ])("reports %s beside the Apply button", async (_outcome, options, message) => {
    const view = await renderPanel(new MockDeviceController(options));
    fireEvent.click(view.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();

    const status = view.getByRole("status");
    expect(status.textContent).toMatch(message);
    expect(status.parentElement?.contains(view.getByRole("button", { name: /to keyboard/ }))).toBe(
      true,
    );
  });

  test("shows lighting sleep in Effects mode only, after the effect controls", async () => {
    const view = await renderPanel();
    const sleep = view.getByLabelText("Lighting sleep timeout");
    const apply = view.getByRole("button", { name: "Apply to keyboard" });
    expect(apply.compareDocumentPosition(sleep) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: "Per-key" }));
    expect(view.queryByLabelText("Lighting sleep timeout")).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Effects" }));
    expect(view.getByLabelText("Lighting sleep timeout")).toBeTruthy();
  });

  test.each([
    ["closed on a narrow screen", true, false],
    ["open on a wide screen", false, true],
  ])("starts with lighting sleep %s", async (_state, narrow, open) => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: narrow && query.includes("max-width"),
    }));
    const view = await renderPanel();
    expect(view.getByText("Lighting sleep").closest("details")?.open).toBe(open);
  });

  test("moves the preview the way the direction says", async () => {
    const view = await renderPanel();
    selectEffect(view, "Flowing");
    fireEvent.change(view.getByLabelText("Direction"), { target: { value: "0" } });
    await advance(1000);
    expect(keyLevel(view, "Q")).toBeGreaterThan(0);
    expect(keyLevel(view, "A")).toBe(0);

    fireEvent.change(view.getByLabelText("Direction"), { target: { value: "1" } });
    await advance(20);
    expect(keyLevel(view, "Q")).toBe(0);
    expect(keyLevel(view, "A")).toBeGreaterThan(0);
  });

  test("does not report success or remember lighting when COMMIT fails", async () => {
    localStorage.clear();
    const view = await renderPanel(new MockDeviceController({ failSendAt: 4 }));
    fireEvent.click(view.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    expect(view.getByRole("status").textContent).toMatch(/Transfer to the keyboard failed/);
    expect(view.queryByText(/Lighting applied/)).toBeNull();
    expect(view.getByText("Not sent")).toBeTruthy();
    expect(localStorage.length).toBe(0);
  });

  test("marks changes as applied while allowing the same effect to be reapplied", async () => {
    const { controller, ...view } = await renderPanel();
    fireEvent.click(view.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    expect(view.getByText(/Lighting applied/)).toBeTruthy();

    const reapply = view.getByRole("button", {
      name: "Reapply to keyboard",
    }) as HTMLButtonElement;
    const reportsPerWrite = controller.sent.length;
    expect(reportsPerWrite).toBeGreaterThan(0);
    expect(reapply.disabled).toBe(false);
    fireEvent.click(reapply);
    expect(view.getByRole("button", { name: "Applying…" })).toBeTruthy();
    await finishOperation();
    expect(view.getByRole("button", { name: "Reapply to keyboard" })).toBeTruthy();
    expect(controller.sent).toHaveLength(reportsPerWrite * 2);

    fireEvent.input(view.getByLabelText("Brightness"), { target: { value: "4" } });
    expect(view.getByRole("button", { name: "Apply to keyboard" })).toBeTruthy();
    expect(view.getByText("Not sent")).toBeTruthy();
  });

  test("hides irrelevant controls when lighting is off", async () => {
    const view = await renderPanel();
    selectEffect(view, "Off");
    expect(view.queryByLabelText("Brightness")).toBeNull();
    expect(view.queryByLabelText("Lighting color")).toBeNull();
  });

  test("submits the selected sleep timeout", async () => {
    const { controller, getByLabelText, getByRole, getByText } = await renderPanel();
    fireEvent.change(getByLabelText("Lighting sleep timeout"), { target: { value: "1" } });
    fireEvent.click(getByRole("button", { name: "Apply sleep timeout" }));
    await finishOperation();
    expect(controller.sent).toHaveLength(3);
    expect(controller.sent[2].bytes[8]).toBe(1);
    expect(getByText("Sleep timeout applied")).toBeTruthy();
  });

  test("remembers what was last sent from this browser across visits", async () => {
    const first = await renderPanel();
    fireEvent.input(first.getByLabelText("Lighting color"), { target: { value: "#123456" } });
    fireEvent.click(first.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    expect(first.getByText(/Lighting applied · Static/)).toBeTruthy();
    first.unmount();

    const view = await renderPanel();
    expect((view.getByLabelText("Lighting color") as HTMLInputElement).value).toBe("#123456");
    expect(view.getByText("Last sent")).toBeTruthy();
    expect(view.getByRole("button", { name: "Reapply to keyboard" })).toBeTruthy();
  });
});

function selectEffect(view: View, name: string) {
  fireEvent.click(view.getByLabelText("Lighting effect"));
  fireEvent.click(view.getByRole("button", { name }));
}

describe("LightingPanel effect switching", () => {
  test("does not carry a direction chosen for one effect into another", async () => {
    const { controller, ...view } = await renderPanel();
    selectEffect(view, "Rolling");
    fireEvent.change(view.getByLabelText("Direction"), { target: { value: "1" } });
    selectEffect(view, "Falling");
    fireEvent.click(view.getByRole("button", { name: "Apply to keyboard" }));
    await finishOperation();
    expect(view.getByText(/Lighting applied/)).toBeTruthy();
    expect(controller.sent).toHaveLength(10);
    expect(controller.sent[2].bytes[11]).toBe(0); // direction offset
  });
});
