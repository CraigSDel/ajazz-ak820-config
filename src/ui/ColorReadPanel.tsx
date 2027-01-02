import { useState } from "preact/hooks";
import { useDeviceSession } from "../device/DeviceSession";
import { type ColorReadResult, readCustomColors } from "../operations";
import { copyReport } from "./clipboard";
import { errorMessage, plural } from "./text";

/** Shows the raw replies, because no source settles how to decode them. */
export function ColorReadPanel() {
  const { connected, activeOperation, runOperation } = useDeviceSession();
  const [report, setReport] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const read = async () => {
    setReport(null);
    setStatus("Reading…");
    try {
      const result = await runOperation("colour read", readCustomColors);
      setReport(buildReport(result));
      setStatus(`The keyboard sent ${plural(result.replies.length, "reply", "replies")}.`);
    } catch (error) {
      setStatus(errorMessage(error, "Colour read failed."));
    }
  };

  return (
    <section className="effect-validation settings-card" aria-labelledby="color-read-title">
      <div>
        <p className="eyebrow">Experimental</p>
        <h3 id="color-read-title">Read per-key colours</h3>
      </div>
      <p className="validation-instruction">
        Asks the keyboard for its per-key colours and shows the raw replies. This has never been
        confirmed on a keyboard, and it ends with the save command. If the keyboard misbehaves,
        unplug it and plug it in again.
      </p>
      <button type="button" disabled={!connected || activeOperation !== null} onClick={read}>
        Read colours
      </button>
      {status && (
        <p className="lighting-feedback" role="status">
          {status}
        </p>
      )}
      {report && (
        <>
          <button type="button" onClick={async () => setStatus(await copyReport(report))}>
            Copy replies
          </button>
          <label>
            Raw replies
            <textarea className="effect-report" readOnly value={report} rows={12} />
          </label>
        </>
      )}
    </section>
  );
}

function buildReport({ replies, saveReply }: ColorReadResult): string {
  return [
    "# AK820 Pro per-key colour read (04 F5)",
    `Replies: ${replies.length}`,
    ...replies.map((reply, index) => `${index + 1}: ${hexBytes(reply)}`),
    `Reply to 04 02: ${hexBytes(saveReply)}`,
  ].join("\n");
}

function hexBytes(reply: DataView | null): string {
  if (!reply || reply.byteLength === 0) return "none";
  return Array.from({ length: reply.byteLength }, (_, offset) =>
    reply.getUint8(offset).toString(16).padStart(2, "0"),
  ).join(" ");
}
