import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, test, vi } from "vitest";

afterEach(cleanup);

import { DeviceSessionProvider } from "../../device/DeviceSession";
import { DeviceFailure } from "../../device/errors";
import { MockDeviceController } from "../../device/mock-controller";
import { ConnectPanel } from "../ConnectPanel";

const OPEN_FAILED =
  "The browser could not open the keyboard. Close other keyboard software and tabs that use it, then try again.";

function renderPanel(controller = new MockDeviceController()) {
  return render(
    <DeviceSessionProvider controller={controller}>
      <ConnectPanel />
    </DeviceSessionProvider>,
  );
}

describe("ConnectPanel", () => {
  test("renders a hint about wired USB connection", () => {
    const ctrl = new MockDeviceController();
    const { getByText } = renderPanel(ctrl);
    // The hint must mention both the USB-C cable and the wired-mode switch,
    // since the TFT configuration interface is not exposed over Bluetooth
    // or the 2.4 GHz dongle.
    expect(getByText(/USB-C/i)).toBeTruthy();
    expect(getByText(/wired/i)).toBeTruthy();
  });

  test("renders Connect button when not connected", () => {
    const ctrl = new MockDeviceController();
    const { getByRole } = renderPanel(ctrl);
    const btn = getByRole("button", { name: /connect keyboard/i });
    expect(btn).toBeTruthy();
  });

  test("shows when the connected USB interfaces are open without polling firmware", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    const { getByRole } = renderPanel(ctrl);

    expect(getByRole("status").textContent).toContain("USB interfaces open");
    expect(ctrl.featureReads).toBe(0);
  });

  test("shows why a clicked connection failed", async () => {
    const ctrl = new MockDeviceController();
    ctrl.connect = async () => {
      throw new DeviceFailure({ kind: "open-failed", cause: new Error("in use") });
    };
    const view = renderPanel(ctrl);
    fireEvent.click(view.getByRole("button", { name: "Connect keyboard" }));
    expect((await view.findByRole("alert")).textContent).toBe(OPEN_FAILED);
  });

  test("shows why an automatic connection failed", async () => {
    const ctrl = new MockDeviceController();
    ctrl.reconnect = async () => {
      throw new DeviceFailure({ kind: "open-failed", cause: new Error("in use") });
    };
    const view = renderPanel(ctrl);
    expect((await view.findByRole("alert")).textContent).toBe(OPEN_FAILED);
  });

  test("shows no error when there is no granted keyboard", async () => {
    const ctrl = new MockDeviceController();
    const reconnect = vi.spyOn(ctrl, "reconnect");
    const view = renderPanel(ctrl);
    await waitFor(() => expect(reconnect).toHaveBeenCalled());
    await act(async () => {
      await reconnect.mock.results[0].value;
    });
    expect(view.queryByRole("alert")).toBeNull();
  });

  test("shows no picker error once the keyboard has reconnected by itself", async () => {
    const ctrl = new MockDeviceController({ granted: true });
    const open = ctrl.reconnect.bind(ctrl);
    let plugged = false;
    ctrl.reconnect = async () => (plugged ? open() : false);
    let cancelPicker: () => void = () => {};
    ctrl.connect = () =>
      new Promise<void>((_resolve, reject) => {
        cancelPicker = () => reject(new DeviceFailure({ kind: "no-device-selected" }));
      });
    const view = renderPanel(ctrl);
    fireEvent.click(view.getByRole("button", { name: "Connect keyboard" }));

    plugged = true;
    await act(async () => ctrl.plugIn());
    await act(async () => cancelPicker());

    expect(view.getByRole("status").textContent).toContain("USB interfaces open");
    expect(view.queryByRole("alert")).toBeNull();
  });

  test("still shows the error when disconnecting fails", async () => {
    const ctrl = new MockDeviceController();
    await ctrl.connect();
    ctrl.disconnect = async () => {
      throw new Error("close failed");
    };
    const view = renderPanel(ctrl);
    fireEvent.click(view.getByRole("button", { name: "Disconnect" }));
    expect((await view.findByRole("alert")).textContent).toBe("close failed");
  });
});
