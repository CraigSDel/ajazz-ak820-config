import { act, cleanup, fireEvent, render, within } from "@testing-library/preact";
import { afterEach, describe, expect, test, vi } from "vitest";
import App, { Configurator } from "../App";
import { DeviceSessionProvider } from "../device/DeviceSession";
import { MockDeviceController } from "../device/mock-controller";

afterEach(() => {
  // Outside act, effect cleanups would run after navigator.hid is unstubbed.
  act(cleanup);
  vi.unstubAllGlobals();
});

function renderConfigurator(showTesting = true) {
  return render(
    <DeviceSessionProvider controller={new MockDeviceController()}>
      <Configurator showTesting={showTesting} />
    </DeviceSessionProvider>,
  );
}

describe("App browser support", () => {
  test("lets people look around in a browser without WebHID", () => {
    const view = render(<App />);

    expect(view.getByRole("heading", { name: "Lighting" })).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Display: TFT image upload" }));
    expect(view.getByRole("heading", { name: "Display image" })).toBeTruthy();
  });

  test("says up front that the keyboard cannot be changed without WebHID", () => {
    const view = render(<App />);
    const notice = view.getByRole("complementary", { name: "Browser support" });

    expect(notice.textContent).toMatch(/cannot change your keyboard in this browser/);
    expect(notice.textContent).toMatch(/needs WebHID.*Chrome or Edge on a computer/);
    expect(notice.querySelector("details")).toBeNull();
  });

  test("explains why connecting fails in a browser without WebHID", async () => {
    const view = render(<App />);

    fireEvent.click(view.getByRole("button", { name: /Open device settings/ }));
    fireEvent.click(view.getByRole("button", { name: "Connect keyboard" }));
    expect((await view.findByRole("alert")).textContent).toMatch(
      /cannot connect to the keyboard.*Chrome or Edge on a computer/,
    );
  });

  test("shows no browser notice when WebHID is available", () => {
    vi.stubGlobal("navigator", {
      hid: Object.assign(new EventTarget(), { getDevices: async () => [] }),
    });
    const view = render(<App />);

    expect(view.getByRole("heading", { name: "Lighting" })).toBeTruthy();
    expect(view.queryByRole("complementary", { name: "Browser support" })).toBeNull();
  });
});

describe("Configurator workspace", () => {
  test("shows the hardware risk warning", () => {
    const view = renderConfigurator();
    expect(
      view.getByRole("complementary", { name: "Important safety notice" }).textContent,
    ).toMatch(/use at your own risk/i);
  });

  test("links to the about page without leaving the configurator", () => {
    const view = renderConfigurator();
    const link = view.getByRole("link", { name: "About this configurator" });
    expect(link.getAttribute("href")).toBe("about/");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  test("opens on lighting and reveals one task workspace at a time", async () => {
    const view = renderConfigurator();

    expect(view.getByRole("heading", { name: "Lighting" })).toBeTruthy();
    expect(view.queryByRole("heading", { name: "Display image" })).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "Display: TFT image upload" }));
    expect(view.getByRole("heading", { name: "Display image" })).toBeTruthy();
    expect(view.queryByLabelText("Lighting effect")).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "Testing: Hardware effect validation" }));
    expect(view.getByRole("heading", { name: "Testing" })).toBeTruthy();
    expect(await view.findByRole("heading", { name: "Static" })).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: "Device: Connection and time" }));
    expect(view.getByRole("heading", { name: "Device" })).toBeTruthy();
    expect(view.getByRole("button", { name: "Connect keyboard" })).toBeTruthy();
    expect(view.getByRole("button", { name: "Sync now" })).toBeTruthy();
  });

  test("keeps the tabs and connection status in one header", () => {
    const view = renderConfigurator();
    const banner = within(view.getByRole("banner"));

    expect(banner.getByRole("navigation", { name: "Configurator sections" })).toBeTruthy();
    expect(banner.getByRole("button", { name: /Open device settings/ })).toBeTruthy();
    expect(banner.getByText("Not connected")).toBeTruthy();
  });

  test("names each workspace for screen readers without a visible title", () => {
    const view = renderConfigurator();

    for (const label of ["Lighting", "Keys", "Display", "Testing", "Device"]) {
      fireEvent.click(view.getByRole("button", { name: new RegExp(`^${label}:`) }));
      const heading = view.getByRole("heading", { level: 2, name: label });
      expect(heading.classList.contains("visually-hidden")).toBe(true);
    }
    expect(view.queryByText("Connected, in sync and ready to go.")).toBeNull();
  });

  test("sends nothing when a workspace is opened", async () => {
    const controller = new MockDeviceController();
    await controller.connect();
    const view = render(
      <DeviceSessionProvider controller={controller}>
        <Configurator showTesting />
      </DeviceSessionProvider>,
    );

    for (const label of ["Keys", "Display", "Testing", "Device", "Lighting"]) {
      fireEvent.click(view.getByRole("button", { name: new RegExp(`^${label}:`) }));
    }
    expect(controller.sent).toHaveLength(0);
    expect(controller.featureReads).toBe(0);
  });

  test("can hide the hardware testing workspace", () => {
    const view = renderConfigurator(false);
    expect(view.queryByRole("button", { name: /Testing:/ })).toBeNull();
  });

  test("hides the hardware testing workspace unless explicitly enabled", () => {
    const view = render(
      <DeviceSessionProvider controller={new MockDeviceController()}>
        <Configurator />
      </DeviceSessionProvider>,
    );
    expect(view.queryByRole("button", { name: /Testing:/ })).toBeNull();
  });

  test("connects a granted keyboard on load without sending anything", async () => {
    const controller = new MockDeviceController({ granted: true });
    const view = render(
      <DeviceSessionProvider controller={controller}>
        <Configurator />
      </DeviceSessionProvider>,
    );

    expect(await view.findByRole("button", { name: /Keyboard connected/ })).toBeTruthy();
    expect(controller.sent).toHaveLength(0);
    expect(controller.featureReads).toBe(0);
  });

  test("connection summary is a shortcut to device settings", () => {
    const view = renderConfigurator();

    fireEvent.click(view.getByRole("button", { name: /Open device settings/ }));
    expect(view.getByRole("heading", { name: "Device" })).toBeTruthy();
  });
});
