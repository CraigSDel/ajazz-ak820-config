import { act, cleanup, render } from "@testing-library/preact";
import { afterEach, describe, expect, test } from "vitest";
import { DeviceSessionProvider, useDeviceSession } from "../../device/DeviceSession";
import { MockDeviceController } from "../../device/mock-controller";
import { rememberSentImage } from "../../image/storage";
import { rememberSentKeyLayer } from "../../keymap/storage";
import { rememberSentCustomColors } from "../../lighting/custom-storage";
import { rememberSentLighting } from "../../lighting/storage";
import { CUSTOM_LED_COUNT, RGB565_FRAME_BYTES } from "../../protocol/constants";
import { LightingDirection, LightingMode } from "../../protocol/lighting";
import { LightingSleepTime } from "../../protocol/lighting-sleep";
import { LastSentPanel } from "../LastSentPanel";

afterEach(cleanup);

const CAPS_LOCK_ID = 55;
const A_ID = 56;
const NOTHING = "Nothing sent from this browser";

const blackKeys = () =>
  Array.from({ length: CUSTOM_LED_COUNT }, () => ({ red: 0, green: 0, blue: 0 }));

function renderPanel() {
  const controller = new MockDeviceController();
  let session: ReturnType<typeof useDeviceSession> | undefined;
  const Session = () => {
    session = useDeviceSession();
    return null;
  };
  const view = render(
    <DeviceSessionProvider controller={controller}>
      <Session />
      <LastSentPanel />
    </DeviceSessionProvider>,
  );
  const row = (name: string) => view.getByText(name).nextElementSibling?.textContent;
  return { controller, view, row, session: () => session };
}

describe("LastSentPanel", () => {
  test("says that nothing was sent when there are no records", () => {
    const { controller, view } = renderPanel();

    expect(view.getAllByText(NOTHING)).toHaveLength(6);
    expect(controller.sent).toHaveLength(0);
    expect(controller.featureReads).toBe(0);
  });

  test("lists every record while the keyboard is disconnected", () => {
    rememberSentLighting({
      config: {
        mode: LightingMode.Scrolling,
        color: { red: 255, green: 0, blue: 16 },
        rainbow: false,
        brightness: 4,
        speed: 2,
        direction: LightingDirection.Down,
      },
      sleepTime: LightingSleepTime.Never,
    });
    rememberSentKeyLayer("base", { [CAPS_LOCK_ID]: { kind: "disabled" } });
    rememberSentKeyLayer("fn", {});
    rememberSentImage({
      fileNames: ["spin.gif"],
      frameCount: 24,
      firstFrame: new Uint8Array(RGB565_FRAME_BYTES),
    });
    const colors = blackKeys();
    colors[A_ID] = { red: 0, green: 255, blue: 0 };
    rememberSentCustomColors(colors);

    const { view, row } = renderPanel();

    expect(row("Lighting effect")).toMatch(/#FF0010 · brightness 4 · speed 2 · direction down$/);
    expect(row("Lighting sleep")).toBe("Never");
    expect(row("Base layer keys")).toMatch(/^Caps.*: Disabled$/i);
    expect(row("Fn layer keys")).toBe("Factory defaults");
    expect(row("Display image")).toBe("spin.gif · 24 frames");
    expect(view.getByRole("img", { name: "First frame of the last sent image" })).toBeTruthy();
    expect(row("Per-key colours")).toBe("1 lit keyA #00FF00");
  });

  test("describes a fixed palette and a dark per-key layout", () => {
    rememberSentLighting({
      config: {
        mode: LightingMode.Static,
        color: { red: 255, green: 0, blue: 0 },
        rainbow: true,
        brightness: 5,
        speed: 2,
        direction: LightingDirection.Right,
      },
    });
    rememberSentCustomColors(blackKeys());

    const { row } = renderPanel();

    expect(row("Lighting effect")).toBe("Static · multicolour palette · brightness 5");
    expect(row("Per-key colours")).toBe("All keys off");
  });

  test("shows a transfer that finishes while the panel is open", async () => {
    const { controller, row, session } = renderPanel();
    await act(() => controller.connect());
    let finish = () => {};
    const transfer = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let sending: Promise<void> | undefined;
    await act(async () => {
      await session()?.connect();
    });
    await act(async () => {
      sending = session()
        ?.runOperation("lighting sleep", () => transfer)
        .then(() => rememberSentLighting({ sleepTime: LightingSleepTime.OneMinute }));
    });
    expect(row("Lighting sleep")).toBe(NOTHING);

    await act(async () => {
      finish();
      await sending;
    });

    expect(row("Lighting sleep")).toBe("1 minute");
  });
});
