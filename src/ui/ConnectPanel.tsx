import { useState } from "preact/hooks";
import { useDeviceSession } from "../device/DeviceSession";
import { errorMessage } from "./text";

export function ConnectPanel() {
  const { connected, lastResponseAt, activeOperation, connectionError, connect, disconnect } =
    useDeviceSession();
  const [busy, setBusy] = useState(false);

  const onClick = async () => {
    setBusy(true);
    await (connected ? disconnect() : connect());
    setBusy(false);
  };

  return (
    <section className="panel device-card connection-card">
      <div className="card-heading">
        <span className="card-icon" aria-hidden="true">
          USB
        </span>
        <div>
          <p className="eyebrow">Hardware access</p>
          <h2>Connection</h2>
        </div>
      </div>
      <div
        className={`device-health health-${connected ? "connected" : "disconnected"}`}
        role="status"
        aria-live="polite"
      >
        <span className="device-health-dot" aria-hidden="true" />
        <span>
          <strong>{connected ? "USB interfaces open" : "Not connected"}</strong>
          {connected && lastResponseAt && (
            <small>Last successful command {lastResponseAt.toLocaleTimeString()}</small>
          )}
        </span>
      </div>
      {!connected && (
        <p className="hint">
          Connect the keyboard via <strong>USB-C cable</strong> and set the mode switch to{" "}
          <strong>wired</strong>. The TFT configuration interface is not exposed over Bluetooth or
          the 2.4&nbsp;GHz dongle — time sync and image upload will not work in those modes. A
          keyboard you have connected before reconnects by itself.
        </p>
      )}
      <button
        type="button"
        className={
          connected ? "secondary-action full-width-action" : "primary-action full-width-action"
        }
        onClick={onClick}
        disabled={busy || activeOperation !== null}
      >
        {connected ? "Disconnect" : "Connect keyboard"}
      </button>
      {connectionError !== null && (
        <p className="inline-status is-error" role="alert">
          {errorMessage(connectionError, "Connection failed")}
        </p>
      )}
    </section>
  );
}
