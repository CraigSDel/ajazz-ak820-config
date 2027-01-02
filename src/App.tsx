import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { DeviceSessionProvider, useDeviceSession } from "./device/DeviceSession";
import { isWebHidSupported, WebHIDDeviceController } from "./device/webhid-controller";
import { ConnectPanel } from "./ui/ConnectPanel";
import { ImagePanel } from "./ui/ImagePanel";
import { KeysPanel, useKeyRemapping } from "./ui/KeysPanel";
import { LastSentPanel } from "./ui/LastSentPanel";
import { LightingPanel } from "./ui/LightingPanel";
import { TimeSyncPanel } from "./ui/TimeSyncPanel";
import { UnsupportedBrowser } from "./ui/UnsupportedBrowser";

export default function App() {
  const [controller] = useState(() => new WebHIDDeviceController());

  return (
    <DeviceSessionProvider controller={controller}>
      {!isWebHidSupported() && <UnsupportedBrowser />}
      <Configurator />
    </DeviceSessionProvider>
  );
}

type Workspace = "lighting" | "keys" | "display" | "testing" | "device";

const BASE_WORKSPACES: {
  id: Workspace;
  label: string;
  description: string;
}[] = [
  {
    id: "lighting",
    label: "Lighting",
    description: "Effects, colour and sleep",
  },
  {
    id: "keys",
    label: "Keys",
    description: "Experimental key remapping",
  },
  {
    id: "display",
    label: "Display",
    description: "TFT image upload",
  },
  {
    id: "testing",
    label: "Testing",
    description: "Hardware effect validation",
  },
  {
    id: "device",
    label: "Device",
    description: "Connection and time",
  },
];

// The Testing workspace writes effects to the keyboard as part of a guided
// hardware sweep. It is a contributor tool, so production builds hide it
// unless explicitly enabled.
const DEFAULT_SHOW_TESTING = import.meta.env.VITE_SHOW_HARDWARE_TESTING === "true";

export function Configurator({ showTesting = DEFAULT_SHOW_TESTING }: { showTesting?: boolean }) {
  const [workspace, setWorkspace] = useState<Workspace>("lighting");
  const { connected } = useDeviceSession();
  const keyRemapping = useKeyRemapping();
  const workspaces = showTesting
    ? BASE_WORKSPACES
    : BASE_WORKSPACES.filter((item) => item.id !== "testing");
  const current = workspaces.find((item) => item.id === workspace) ?? workspaces[0];

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 32 32">
                <title>Keyboard</title>
                <rect x="4.5" y="7.5" width="23" height="17" rx="4.5" />
                <path d="M9 13h1M14 13h1M19 13h1M23 13h1M9 18h1M14 18h1M19 18h5" />
              </svg>
            </span>
            <h1>AJAZZ AK820 Pro</h1>
          </div>
          <nav className="workspace-nav" aria-label="Configurator sections">
            {workspaces.map((item) => (
              <button
                type="button"
                key={item.id}
                className={workspace === item.id ? "is-active" : ""}
                aria-label={`${item.label}: ${item.description}`}
                aria-current={workspace === item.id ? "page" : undefined}
                onClick={() => setWorkspace(item.id)}
              >
                <WorkspaceIcon workspace={item.id} />
                <strong>{item.label}</strong>
              </button>
            ))}
          </nav>
          <button
            type="button"
            className={`connection-pill health-${connected ? "connected" : "disconnected"}`}
            onClick={() => setWorkspace("device")}
            aria-label={`${connectionText(connected)}. Open device settings.`}
          >
            <span className="device-health-dot" aria-hidden="true" />
            <span>{connectionText(connected)}</span>
          </button>
        </div>
      </header>

      <main className={`workspace workspace-${workspace}`}>
        <h2 className="visually-hidden">{current.label}</h2>

        <div className="workspace-content" key={workspace}>
          {workspace === "lighting" && <LightingPanel />}
          {workspace === "keys" && <KeysPanel editor={keyRemapping} />}
          {workspace === "display" && <ImagePanel />}
          {workspace === "testing" && showTesting && <TestingWorkspace />}
          {workspace === "device" && (
            <div className="device-workspace">
              <ConnectPanel />
              <TimeSyncPanel />
              <LastSentPanel />
            </div>
          )}
        </div>
      </main>

      <aside className="risk-notice" aria-label="Important safety notice">
        <span className="notice-icon" aria-hidden="true">
          !
        </span>
        <p>
          <strong>Community hardware tool — use at your own risk</strong>
          <span>
            Sends reverse-engineered commands directly to your keyboard. Keep the official driver
            available and do not disconnect during an operation.
          </span>
        </p>
      </aside>

      <footer className="about-link">
        {/* A new tab, because leaving this page would cut off a transfer to the keyboard. */}
        <a href="about/" target="_blank" rel="noopener">
          About this configurator
        </a>
      </footer>
    </div>
  );
}

/**
 * The Testing workspace is a contributor tool that production hides, so it is
 * split into its own chunk and only downloaded when someone opens it.
 */
function TestingWorkspace() {
  const [Panel, setPanel] = useState<ComponentType | null>(null);
  useEffect(() => {
    let active = true;
    void import("./ui/EffectTestingPanel").then(({ EffectTestingPanel }) => {
      if (active) setPanel(() => EffectTestingPanel);
    });
    return () => {
      active = false;
    };
  }, []);
  return Panel ? <Panel /> : <p className="inline-status">Loading testing tools…</p>;
}

function WorkspaceIcon({ workspace }: { workspace: Workspace }) {
  return (
    <svg className="workspace-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      {workspace === "lighting" && (
        <path d="M9 18h6M10 22h4M8.2 14.7A6 6 0 1 1 15.8 14.7C14.7 15.5 14 16.4 14 18h-4c0-1.6-.7-2.5-1.8-3.3Z" />
      )}
      {workspace === "keys" && (
        <path d="M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1ZM7 10h.01M12 10h.01M17 10h.01M8 14h8" />
      )}
      {workspace === "display" && (
        <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 15.5v-10ZM9 21h6M12 17v4" />
      )}
      {workspace === "testing" && (
        <path d="M9 3h6M10 3v3l-4.5 8.2A4 4 0 0 0 9 20h6a4 4 0 0 0 3.5-5.8L14 6V3M8 13h8" />
      )}
      {workspace === "device" && (
        <path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" />
      )}
    </svg>
  );
}

function connectionText(connected: boolean): string {
  return connected ? "Keyboard connected" : "Not connected";
}
