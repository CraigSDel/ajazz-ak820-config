import { afterEach, describe, expect, test, vi } from "vitest";
import { WebHIDDeviceController } from "../webhid-controller";

afterEach(() => {
  vi.useRealTimers();
});

describe("WebHIDDeviceController", () => {
  test("bounds a best-effort feature-report handshake", async () => {
    vi.useFakeTimers();
    const receiveFeatureReport = vi.fn(() => new Promise<DataView>(() => {}));
    const control = fakeDevice(0xff13, { receiveFeatureReport });
    const data = fakeDevice(0xff68);
    const hid = {
      getDevices: vi.fn(async () => [control, data]),
      requestDevice: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    Object.defineProperty(navigator, "hid", { configurable: true, value: hid });

    const controller = new WebHIDDeviceController();
    await controller.connect();
    const result = controller.receiveFeatureReport(0);
    await vi.advanceTimersByTimeAsync(300);

    await expect(result).resolves.toBeNull();
    expect(receiveFeatureReport).toHaveBeenCalledWith(0);
  });

  test("sends packets unchanged as unnumbered report 0 on the right interface", async () => {
    const sendFeatureReport = vi.fn(async () => {});
    const sendReport = vi.fn(async () => {});
    const control = fakeDevice(0xff13, { sendFeatureReport });
    const data = fakeDevice(0xff68, { sendReport });
    installHid([control, data]);
    const controller = new WebHIDDeviceController();
    await controller.connect();

    const packet = Uint8Array.from({ length: 64 }, (_, i) => (i === 0 ? 0x04 : i));
    const chunk = new Uint8Array(4096).fill(0xab);
    await controller.sendFeatureReport(packet);
    await controller.sendReport(chunk);

    expect(sendFeatureReport).toHaveBeenCalledExactlyOnceWith(0, packet);
    expect(sendReport).toHaveBeenCalledExactlyOnceWith(0, chunk);
  });

  test("reports the failing command when the browser rejects a transfer", async () => {
    const control = fakeDevice(0xff13, {
      sendFeatureReport: vi.fn(async () => {
        throw new DOMException("NotAllowedError");
      }),
    });
    installHid([control, fakeDevice(0xff68)]);
    const controller = new WebHIDDeviceController();
    await controller.connect();
    const packet = new Uint8Array(64);
    packet.set([0x04, 0x13]);

    await expect(controller.sendFeatureReport(packet)).rejects.toMatchObject({
      error: { kind: "transfer-failed", command: 0x13 },
    });
  });

  test("only delivers well-formed image acknowledgements", async () => {
    let onInput: (event: HIDInputReportEvent) => void = () => {};
    const control = fakeDevice(0xff13);
    const data = fakeDevice(0xff68, {
      addEventListener: vi.fn((_type: string, listener: (event: HIDInputReportEvent) => void) => {
        onInput = listener;
      }) as unknown as HIDDevice["addEventListener"],
    });
    installHid([control, data]);
    const controller = new WebHIDDeviceController();
    await controller.connect();

    const pending = controller.waitForDataInputReport(1000);
    const report = (bytes: number[]) =>
      ({ data: new DataView(Uint8Array.from(bytes).buffer) }) as HIDInputReportEvent;
    onInput(report([0x01, 0x5a, 0xff, 0x00]));
    onInput(report([0x01, 0x5a, 0x02, 0x00, 0x07]));

    const acknowledgement = await pending;
    expect(acknowledgement?.getUint8(4)).toBe(0x07);
  });

  test("clears local state even when closing a device fails", async () => {
    const control = fakeDevice(0xff13, {
      close: vi.fn(async () => {
        throw new Error("close failed");
      }),
    });
    const data = fakeDevice(0xff68);
    installHid([control, data]);
    const controller = new WebHIDDeviceController();
    await controller.connect();
    const disconnected = vi.fn();
    controller.onDisconnect(disconnected);

    await expect(controller.disconnect()).rejects.toThrow("close failed");
    expect(data.close).toHaveBeenCalledOnce();
    expect(controller.isConnected()).toBe(false);
    expect(disconnected).toHaveBeenCalledOnce();
  });

  test("reconnects a granted keyboard without showing the picker", async () => {
    const hid = installHid([fakeDevice(0xff13), fakeDevice(0xff68)]);
    const controller = new WebHIDDeviceController();

    await expect(controller.reconnect()).resolves.toBe(true);
    expect(controller.isConnected()).toBe(true);
    expect(hid.requestDevice).not.toHaveBeenCalled();
  });

  test.each([
    ["no granted keyboard", []],
    ["only one interface", [fakeDevice(0xff13)]],
  ])("does not reconnect or show the picker with %s", async (_name, devices) => {
    const hid = installHid(devices);
    const controller = new WebHIDDeviceController();

    await expect(controller.reconnect()).resolves.toBe(false);
    expect(hid.requestDevice).not.toHaveBeenCalled();
  });

  test("reconnects when the second interface arrives during the first lookup", async () => {
    const control = fakeDevice(0xff13);
    const data = fakeDevice(0xff68);
    const hid = installHid([control, data]);
    hid.getDevices.mockResolvedValueOnce([control]);
    const controller = new WebHIDDeviceController();

    const results = await Promise.all([controller.reconnect(), controller.reconnect()]);

    expect(results).toEqual([false, true]);
    expect(controller.isConnected()).toBe(true);
  });

  test("opens the pair once when an automatic attempt overlaps a click", async () => {
    const control = fakeDevice(0xff13);
    const data = fakeDevice(0xff68);
    installHid([control, data]);
    const controller = new WebHIDDeviceController();

    await Promise.all([controller.reconnect(), controller.connect()]);

    expect(control.open).toHaveBeenCalledOnce();
    expect(data.open).toHaveBeenCalledOnce();
    expect(data.addEventListener).toHaveBeenCalledOnce();
  });

  test.each([
    ["the picker is cancelled", [], "no-device-selected"],
    ["an interface is missing", [fakeDevice(0xff13)], "interfaces-missing"],
  ])("reports why it cannot connect when %s", async (_name, selected, kind) => {
    installHid([], selected);
    const controller = new WebHIDDeviceController();

    await expect(controller.connect()).rejects.toMatchObject({ error: { kind } });
  });

  test("reports an open failure and closes what it opened", async () => {
    const control = fakeDevice(0xff13);
    const data = fakeDevice(0xff68, {
      open: vi.fn(async () => {
        throw new Error("in use");
      }),
    });
    installHid([control, data]);
    const controller = new WebHIDDeviceController();

    await expect(controller.reconnect()).rejects.toMatchObject({
      error: { kind: "open-failed" },
    });
    expect(control.close).toHaveBeenCalledOnce();
  });

  test("announces only AK820 Pro interfaces appearing, until unsubscribed", () => {
    const hid = installHid([]);
    const handler = vi.fn();
    const unsubscribe = new WebHIDDeviceController().onAvailable(handler);
    const [type, listener] = hid.addEventListener.mock.calls[0];

    listener({ device: fakeDevice(0xff13, { productId: 0x1234 }) });
    listener({ device: fakeDevice(0xff13) });
    unsubscribe();

    expect(type).toBe("connect");
    expect(handler).toHaveBeenCalledOnce();
    expect(hid.removeEventListener).toHaveBeenCalledWith("connect", listener);
  });
});

function installHid(devices: HIDDevice[], selected: HIDDevice[] = []) {
  const hid = {
    getDevices: vi.fn(async () => devices),
    requestDevice: vi.fn(async () => selected),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(navigator, "hid", { configurable: true, value: hid });
  return hid;
}

function fakeDevice(usagePage: number, overrides: Partial<HIDDevice> = {}): HIDDevice {
  return {
    vendorId: 0x0c45,
    productId: 0x8009,
    productName: "Mock AK820 Pro",
    collections: [{ usagePage }],
    opened: false,
    open: vi.fn(async function (this: HIDDevice) {
      Object.defineProperty(this, "opened", { configurable: true, value: true });
    }),
    close: vi.fn(async () => {}),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    ...overrides,
  } as unknown as HIDDevice;
}
