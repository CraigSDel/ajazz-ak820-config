import { act, cleanup, fireEvent, render, within } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, type MockInstance, test, vi } from "vitest";
import App, { Configurator } from "../../App";
import { DeviceSessionProvider } from "../../device/DeviceSession";
import { MockDeviceController } from "../../device/mock-controller";
import { advance, finishOperation } from "./finish-operation";

const STORAGE_KEY = "ak820-pro-last-sent-keymap-v1";
const APPLY_BASE_QUESTION =
  "Apply the Base layer? This replaces every key on the layer. This browser has no record of sending it, so remaps made in other software will be lost and cannot be recovered.";
const RESET_BASE_QUESTION =
  "Reset the Base layer to factory defaults? This removes every remap on the layer, including those made in other software, and clears your edits to it. They cannot be recovered.";
const INCOMPLETE_BASE = "The Base layer may be incomplete. Apply it again or reset it.";

let confirm: MockInstance<typeof window.confirm>;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderUnconnected(controller = new MockDeviceController()) {
  const view = render(
    <DeviceSessionProvider controller={controller}>
      <Configurator />
    </DeviceSessionProvider>,
  );
  fireEvent.click(view.getByRole("button", { name: /^Keys:/ }));
  return { controller, ...view };
}

async function renderKeys(controller = new MockDeviceController()) {
  await controller.connect();
  return renderUnconnected(controller);
}

type View = ReturnType<typeof renderUnconnected>;

const button = (view: View, name: string) =>
  view.getByRole("button", { name }) as HTMLButtonElement;
const click = (view: View, name: string) => fireEvent.click(button(view, name));
const openWorkspace = (view: View, label: string) =>
  fireEvent.click(view.getByRole("button", { name: new RegExp(`^${label}:`) }));
const choose = (view: View, field: string, value: string) =>
  fireEvent.change(view.getByLabelText(field), { target: { value } });

/** Caps becomes Left Ctrl. */
function remapCaps(view: View) {
  click(view, "Caps");
  choose(view, "Action", "key");
  choose(view, "Key", "modifier:1");
}

async function send(view: View, name: "Apply layer" | "Reset layer") {
  click(view, name);
  await finishOperation();
}

const statusText = (view: View) => view.queryByRole("status")?.textContent;
const alerts = (view: View) => view.queryAllByRole("alert").map((alert) => alert.textContent);
const remappedList = (view: View) => view.queryByRole("list", { name: "Remapped keys" });

describe("editing", () => {
  test("sends and reads nothing", async () => {
    const view = await renderKeys();

    remapCaps(view);
    click(view, "Fn");
    click(view, "Caps");
    await finishOperation();

    expect(view.controller.sent).toHaveLength(0);
    expect(view.controller.featureReads).toBe(0);
  });

  test("names and marks remapped, selected and locked keys", async () => {
    const view = await renderKeys();

    remapCaps(view);

    const caps = button(view, "Caps, remapped to Left Ctrl");
    expect(caps.classList.contains("is-remapped")).toBe(true);
    expect(caps.getAttribute("aria-pressed")).toBe("true");
    expect(button(view, "A").getAttribute("aria-pressed")).toBe("false");
    expect(button(view, "Fn, locked").classList.contains("is-locked")).toBe(true);
    expect(within(remappedList(view) as HTMLElement).getByRole("listitem").textContent).toBe(
      "Caps: Left Ctrl",
    );
    expect(view.getByText("Experimental.")).toBeTruthy();
  });

  test.each([
    ["Base", "Fn, locked"],
    ["Fn", "Esc, locked"],
  ])("offers no action for a locked key on the %s layer", async (layer, name) => {
    const view = await renderKeys();

    click(view, layer);
    click(view, name);

    expect(view.getByText(`This key cannot be changed on the ${layer} layer.`)).toBeTruthy();
    expect(view.queryByLabelText("Action")).toBeNull();
  });

  test("builds each kind of action", async () => {
    const view = await renderKeys();
    click(view, "A");

    choose(view, "Action", "key");
    choose(view, "Key", "usage:6");
    fireEvent.click(view.getByLabelText("Left Ctrl"));
    fireEvent.click(view.getByLabelText("Left Shift"));
    fireEvent.click(view.getByLabelText("Left Shift"));
    expect(button(view, "A, remapped to Left Ctrl + C")).toBeTruthy();

    choose(view, "Key", "modifier:2");
    expect(view.queryByLabelText("Left Ctrl")).toBeNull();
    expect(button(view, "A, remapped to Left Shift")).toBeTruthy();

    choose(view, "Action", "media");
    choose(view, "Media key", "226");
    expect(button(view, "A, remapped to Mute")).toBeTruthy();

    choose(view, "Action", "mouse");
    choose(view, "Mouse action", "wheel-up");
    expect(button(view, "A, remapped to Wheel up")).toBeTruthy();

    choose(view, "Action", "disabled");
    expect(button(view, "A, remapped to Disabled")).toBeTruthy();

    choose(view, "Action", "default");
    expect(button(view, "A")).toBeTruthy();
    expect(remappedList(view)).toBeNull();
  });

  test("disables sending while disconnected", () => {
    const view = renderUnconnected();

    remapCaps(view);

    expect(button(view, "Apply layer").disabled).toBe(true);
    expect(button(view, "Reset layer").disabled).toBe(true);
    expect(button(view, "Caps, remapped to Left Ctrl")).toBeTruthy();
  });

  test("disables sending and the editor fields during a transfer, and guards the page", async () => {
    const view = await renderKeys();
    remapCaps(view);

    click(view, "Apply layer");
    await advance(1);

    expect(button(view, "Sending…").disabled).toBe(true);
    expect(button(view, "Reset layer").disabled).toBe(true);
    expect(view.getByLabelText("Action").matches(":disabled")).toBe(true);
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    await finishOperation();
  });
});

describe("sending", () => {
  test("asks before the first apply of a layer only, then labels it Last sent", async () => {
    const view = await renderKeys();
    remapCaps(view);
    expect(view.getByText("Not sent")).toBeTruthy();

    await send(view, "Apply layer");

    expect(confirm).toHaveBeenCalledExactlyOnceWith(APPLY_BASE_QUESTION);
    expect(view.controller.sent).toHaveLength(13);
    expect(statusText(view)).toBe("Base layer sent. Test the changed keys.");
    expect(view.getByText("Last sent")).toBeTruthy();

    await send(view, "Apply layer");
    expect(confirm).toHaveBeenCalledTimes(1);

    click(view, "Fn");
    expect(view.getByText("Not sent")).toBeTruthy();
    await send(view, "Apply layer");
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  test("sends the chosen layer with its remaps, and an empty table to reset it", async () => {
    const view = await renderKeys();
    /** The layer command and the table's non-zero bytes of the latest transfer. */
    const lastTransfer = () => {
      const [, layerPacket, ...tables] = view.controller.sent.slice(-13, -2);
      const table = tables.flatMap(({ bytes }) => [...bytes]);
      return {
        command: layerPacket.bytes[1],
        entries: table.flatMap((byte, offset) => (byte ? [[offset, byte]] : [])),
      };
    };
    const ending = [
      [574, 0xaa],
      [575, 0x55],
    ];
    remapCaps(view);

    await send(view, "Apply layer");
    // Caps is key 55, so its entry starts at byte 220.
    expect(lastTransfer()).toEqual({
      command: 0x11,
      entries: [[220, 0x02], [221, 0x01], ...ending],
    });

    click(view, "Fn");
    click(view, "A");
    choose(view, "Action", "disabled");
    await send(view, "Apply layer");
    // A is key 56.
    expect(lastTransfer()).toEqual({
      command: 0x27,
      entries: [[224, 0x05], [225, 0x03], ...ending],
    });

    await send(view, "Reset layer");
    expect(lastTransfer()).toEqual({ command: 0x27, entries: ending });
    expect(view.controller.sent).toHaveLength(39);
  });

  test("always asks before a reset, and empties the draft after it", async () => {
    const view = await renderKeys();
    remapCaps(view);
    await send(view, "Apply layer");
    confirm.mockClear();

    await send(view, "Reset layer");

    expect(confirm).toHaveBeenCalledExactlyOnceWith(RESET_BASE_QUESTION);
    expect(statusText(view)).toBe("Base layer reset sent. Check that its keys work normally.");
    expect(remappedList(view)).toBeNull();
    expect(view.getByText("Last sent")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "")).toEqual({ base: {} });
  });

  test.each([
    "Apply layer",
    "Reset layer",
  ] as const)("sends nothing when %s is declined", async (name) => {
    const view = await renderKeys();
    remapCaps(view);
    confirm.mockReturnValue(false);

    await send(view, name);

    expect(view.controller.sent).toHaveLength(0);
    expect(statusText(view)).toBe("Nothing was sent.");
    expect(button(view, "Caps, remapped to Left Ctrl")).toBeTruthy();
  });

  test("warns that a failed layer may be incomplete until it is sent", async () => {
    const view = await renderKeys(new MockDeviceController({ failSendAt: 5 }));
    remapCaps(view);

    await send(view, "Apply layer");

    expect(statusText(view)).toMatch(/^Transfer to the keyboard failed/);
    expect(alerts(view)).toEqual([INCOMPLETE_BASE]);
    expect(view.getByText("Not sent")).toBeTruthy();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(button(view, "Caps, remapped to Left Ctrl")).toBeTruthy();

    choose(view, "Action", "disabled");
    confirm.mockReturnValue(false);
    await send(view, "Reset layer");
    expect(alerts(view)).toEqual([INCOMPLETE_BASE]);

    confirm.mockReturnValue(true);
    click(view, "Fn");
    await send(view, "Apply layer");
    expect(alerts(view)).toEqual([INCOMPLETE_BASE]);

    click(view, "Base");
    await send(view, "Apply layer");
    expect(alerts(view)).toEqual([]);
  });

  test("shows only the error when nothing could be sent", async () => {
    const view = await renderKeys();
    confirm.mockImplementation(() => {
      void view.controller.disconnect();
      return true;
    });

    await send(view, "Apply layer");

    expect(statusText(view)).toBe("Keyboard was disconnected.");
    expect(alerts(view)).toEqual([]);
  });

  test("keeps drafts and the outcome of a transfer across workspaces", async () => {
    const view = await renderKeys(new MockDeviceController({ failSendAt: 5 }));
    remapCaps(view);
    click(view, "Apply layer");

    openWorkspace(view, "Device");
    await finishOperation();
    openWorkspace(view, "Keys");

    expect(alerts(view)).toEqual([INCOMPLETE_BASE]);
    expect(statusText(view)).toMatch(/^Transfer to the keyboard failed/);
    expect(button(view, "Caps, remapped to Left Ctrl").getAttribute("aria-pressed")).toBe("true");
  });
});

describe("records", () => {
  test("survive a reload", async () => {
    const first = await renderKeys();
    remapCaps(first);
    await send(first, "Apply layer");
    await act(async () => cleanup());

    const view = await renderKeys();

    expect(button(view, "Caps, remapped to Left Ctrl")).toBeTruthy();
    expect(view.getByText("Last sent")).toBeTruthy();
  });

  test("ignore an invalid layer without affecting the other", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ base: { 96: { kind: "disabled" } }, fn: {} }),
    );
    const view = await renderKeys();

    expect(view.getByText("Not sent")).toBeTruthy();
    click(view, "Fn");
    expect(view.getByText("Last sent")).toBeTruthy();
  });

  test("that cannot be saved do not stop the send", async () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, clear: () => {} });
    const view = await renderKeys();
    remapCaps(view);

    await send(view, "Apply layer");

    expect(statusText(view)).toBe(
      "Base layer sent. Test the changed keys. This browser could not save a record of it, so the editor will start empty after a reload.",
    );
    expect(view.getByText("Last sent")).toBeTruthy();
  });
});

test("edits without WebHID, which cannot send", () => {
  const view = { ...render(<App />), controller: new MockDeviceController() };
  openWorkspace(view, "Keys");

  remapCaps(view);

  expect(button(view, "Caps, remapped to Left Ctrl")).toBeTruthy();
  expect(button(view, "Apply layer").disabled).toBe(true);
  expect(button(view, "Reset layer").disabled).toBe(true);
});
