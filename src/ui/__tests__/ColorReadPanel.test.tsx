import { cleanup, fireEvent, render } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DeviceSessionProvider } from "../../device/DeviceSession";
import { MockDeviceController } from "../../device/mock-controller";
import { ColorReadPanel } from "../ColorReadPanel";
import { finishOperation } from "./finish-operation";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const packet = (...bytes: number[]) => {
  const reply = new Uint8Array(64);
  reply.set(bytes);
  return reply;
};

async function renderPanel(featureReplies: Uint8Array<ArrayBuffer>[] = []) {
  const controller = new MockDeviceController({ featureReplies });
  await controller.connect();
  const view = render(
    <DeviceSessionProvider controller={controller}>
      <ColorReadPanel />
    </DeviceSessionProvider>,
  );
  const read = async () => {
    fireEvent.click(view.getByRole("button", { name: "Read colours" }));
    await finishOperation();
  };
  return { controller, view, read };
}

describe("ColorReadPanel", () => {
  test("sends nothing until the button is pressed", async () => {
    const { controller } = await renderPanel();
    await finishOperation();

    expect(controller.sent).toHaveLength(0);
  });

  test("shows and copies the raw replies", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const { view, read } = await renderPanel([packet(0xab, 0x01), packet(0xcd)]);

    await read();

    expect(view.getByRole("status").textContent).toBe("The keyboard sent 2 replies.");
    const report = (view.getByLabelText("Raw replies") as HTMLTextAreaElement).value;
    expect(report).toContain("\n1: ab 01 00");
    expect(report).toContain("\n2: cd 00");
    expect(report).toContain("\nReply to 04 02: none");

    fireEvent.click(view.getByRole("button", { name: "Copy replies" }));
    await finishOperation();
    expect(writeText).toHaveBeenCalledWith(report);
    expect(view.getByRole("status").textContent).toBe("Report copied to clipboard.");
  });

  test("says when the keyboard refuses the command", async () => {
    const { view, read } = await renderPanel([packet(0x04, 0xf5, 0, 0xff)]);

    await read();

    expect(view.getByRole("status").textContent).toContain("refused command 0xf5");
    expect(view.queryByLabelText("Raw replies")).toBeNull();
  });
});
