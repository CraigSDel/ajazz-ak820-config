import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/preact";
import type { ComponentChildren } from "preact";
import { afterEach, describe, expect, test, vi } from "vitest";
import { sendKeyLayer } from "../../operations";
import { DeviceSessionProvider, useDeviceSession } from "../DeviceSession";
import { MockDeviceController } from "../mock-controller";
import type { DeviceTransport } from "../types";

afterEach(cleanup);

function SessionProbe({ firstWork }: { firstWork: (transport: DeviceTransport) => Promise<void> }) {
  const { activeOperation, connected, runOperation } = useDeviceSession();
  const startFirst = () =>
    runOperation("lighting", firstWork).catch((error: Error) => {
      document.body.dataset.firstError = error.message;
    });
  const startSecond = () =>
    runOperation("time sync", async () => {}).catch((error: Error) => {
      document.body.dataset.overlapError = error.message;
    });
  return (
    <>
      <p>{activeOperation ?? "idle"}</p>
      <p data-testid="connection-state">{`${connected}`}</p>
      <button type="button" onClick={startFirst}>
        first
      </button>
      <button type="button" onClick={startSecond}>
        second
      </button>
    </>
  );
}

async function renderConnected(children: ComponentChildren) {
  const controller = new MockDeviceController();
  await controller.connect();
  const view = render(
    <DeviceSessionProvider controller={controller}>{children}</DeviceSessionProvider>,
  );
  return { controller, view };
}

describe("DeviceSessionProvider", () => {
  test("rejects overlapping operations and releases the lock after completion", async () => {
    let finish: () => void = () => {};
    const work = () => new Promise<void>((resolve) => (finish = resolve));
    const { view } = await renderConnected(<SessionProbe firstWork={work} />);

    fireEvent.click(view.getByRole("button", { name: "first" }));
    expect(view.getByText("lighting")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "second" }));
    await waitFor(() => expect(document.body.dataset.overlapError).toMatch(/lighting/));

    finish();
    await waitFor(() => expect(view.getByText("idle")).toBeTruthy());
    delete document.body.dataset.overlapError;
  });

  test("releases the lock when an operation fails or times out", async () => {
    const work = () => Promise.reject(new Error("Operation timed out"));
    const { view } = await renderConnected(<SessionProbe firstWork={work} />);

    fireEvent.click(view.getByRole("button", { name: "first" }));
    await waitFor(() => expect(document.body.dataset.firstError).toMatch(/timed out/));
    expect(view.getByText("idle")).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: "second" }));
    await waitFor(() => expect(view.getByText("idle")).toBeTruthy());
    delete document.body.dataset.firstError;
  });

  test("clears an active operation after physical disconnect", async () => {
    const work = () => new Promise<void>(() => {});
    const { controller, view } = await renderConnected(<SessionProbe firstWork={work} />);

    fireEvent.click(view.getByRole("button", { name: "first" }));
    expect(view.getByText("lighting")).toBeTruthy();
    await controller.disconnect();
    await waitFor(() => expect(view.getByText("idle")).toBeTruthy());
  });

  test("sends nothing more of a key layer after a disconnect and a quick reconnect", async () => {
    vi.useFakeTimers();
    const work = (transport: DeviceTransport) => sendKeyLayer(transport, "base", {});
    const { controller, view } = await renderConnected(<SessionProbe firstWork={work} />);
    const send = controller.sendFeatureReport.bind(controller);
    controller.sendFeatureReport = async (packet) => {
      await send(packet);
      if (controller.sent.length !== 6) return;
      await controller.disconnect();
      await controller.connect();
    };

    fireEvent.click(view.getByRole("button", { name: "first" }));
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(document.body.dataset.firstError).toBe("Keyboard was disconnected.");
    expect(controller.sent).toHaveLength(6);
    delete document.body.dataset.firstError;
    vi.useRealTimers();
  });

  test("does not publish operation success after a physical disconnect", async () => {
    let finish: () => void = () => {};
    const work = () => new Promise<void>((resolve) => (finish = resolve));
    const { controller, view } = await renderConnected(<SessionProbe firstWork={work} />);

    fireEvent.click(view.getByRole("button", { name: "first" }));
    await controller.disconnect();
    finish();

    await waitFor(() => expect(view.getByTestId("connection-state").textContent).toBe("false"));
    await waitFor(() => expect(document.body.dataset.firstError).toMatch(/disconnected/i));
    delete document.body.dataset.firstError;
  });

  test("background operations hold the lock without publishing activeOperation", async () => {
    const captured: { session?: ReturnType<typeof useDeviceSession> } = {};
    function Capture() {
      const session = useDeviceSession();
      captured.session = session;
      return <p>{session.activeOperation ?? "idle"}</p>;
    }
    const { view } = await renderConnected(<Capture />);

    const session = captured.session;
    if (!session) throw new Error("session not captured");
    let finishStream: () => void = () => {};
    const order: string[] = [];
    const stream = session.runOperation(
      "custom RGB",
      () =>
        new Promise<void>((resolve) => {
          finishStream = () => {
            order.push("stream");
            resolve();
          };
        }),
      { background: true },
    );
    expect(view.getByText("idle")).toBeTruthy();

    // A foreground action waits for the in-flight stream instead of failing.
    const foreground = session.runOperation("lighting", async () => {
      order.push("lighting");
    });
    finishStream();
    await Promise.all([stream, foreground]);
    expect(order).toEqual(["stream", "lighting"]);
  });

  test("asks before leaving the page while a write is in progress", async () => {
    let finish: () => void = () => {};
    const { view } = await renderConnected(
      <SessionProbe firstWork={() => new Promise<void>((resolve) => (finish = resolve))} />,
    );

    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);
    fireEvent.click(view.getByRole("button", { name: "first" }));
    expect(unload()).toBe(true);
    finish();
    // Effect cleanups run after paint, so wait for the listener to be removed.
    await waitFor(() => expect(unload()).toBe(false));
  });

  test("reconnects after a drop without resuming the interrupted operation", async () => {
    const controller = new MockDeviceController({ granted: true });
    let finish: () => void = () => {};
    const view = render(
      <DeviceSessionProvider controller={controller}>
        <SessionProbe firstWork={() => new Promise<void>((resolve) => (finish = resolve))} />
      </DeviceSessionProvider>,
    );
    const state = () => view.getByTestId("connection-state").textContent;
    await waitFor(() => expect(state()).toBe("true"));

    fireEvent.click(view.getByRole("button", { name: "first" }));
    await controller.disconnect();
    await waitFor(() => expect(state()).toBe("false"));
    controller.plugIn();
    await waitFor(() => expect(state()).toBe("true"));
    finish();

    await waitFor(() => expect(document.body.dataset.firstError).toMatch(/disconnected/i));
    delete document.body.dataset.firstError;
  });

  test("does not reconnect after the user disconnects, until they connect", async () => {
    const controller = new MockDeviceController({ granted: true });
    const captured: { session?: ReturnType<typeof useDeviceSession> } = {};
    function Capture() {
      captured.session = useDeviceSession();
      return <p>{`${captured.session.connected}`}</p>;
    }
    const view = render(
      <DeviceSessionProvider controller={controller}>
        <Capture />
      </DeviceSessionProvider>,
    );
    await view.findByText("true");

    await captured.session?.disconnect();
    controller.plugIn();
    await view.findByText("false");
    expect(controller.isConnected()).toBe(false);

    await captured.session?.connect();
    await view.findByText("true");
    await controller.disconnect();
    controller.plugIn();
    await waitFor(() => expect(controller.isConnected()).toBe(true));
  });
});
