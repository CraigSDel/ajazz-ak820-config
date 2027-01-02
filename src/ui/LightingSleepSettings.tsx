import { useState } from "preact/hooks";
import { useDeviceSession } from "../device/DeviceSession";
import { rememberSentLighting } from "../lighting/storage";
import { setLightingSleepTime } from "../operations";
import { LightingSleepTime, type LightingSleepTime as SleepTime } from "../protocol/lighting-sleep";
import { NarrowScreenDetails } from "./NarrowScreenDetails";
import { errorMessage } from "./text";

export const SLEEP_TIME_LABELS: Record<SleepTime, string> = {
  [LightingSleepTime.Never]: "Never",
  [LightingSleepTime.OneMinute]: "1 minute",
  [LightingSleepTime.FiveMinutes]: "5 minutes",
  [LightingSleepTime.ThirtyMinutes]: "30 minutes",
};

/** The lighting sleep timer. It is sent on its own, separately from the effect. */
export function LightingSleepSettings({ initial }: { initial: SleepTime | undefined }) {
  const { connected, activeOperation, runOperation } = useDeviceSession();
  const [sleepTime, setSleepTime] = useState<SleepTime>(initial ?? LightingSleepTime.Never);
  const [sentSleepTime, setSentSleepTime] = useState<SleepTime | null>(initial ?? null);
  const [sleepStatus, setSleepStatus] = useState<string | null>(null);
  const busy = activeOperation !== null;

  const applySleep = async () => {
    setSleepStatus("Applying sleep timeout…");
    try {
      await runOperation("lighting sleep", (operationController) =>
        setLightingSleepTime(operationController, sleepTime),
      );
      setSentSleepTime(sleepTime);
      rememberSentLighting({ sleepTime });
      setSleepStatus("Sleep timeout applied");
    } catch (error) {
      setSleepStatus(errorMessage(error, "Sleep timeout update failed"));
    }
  };

  return (
    <NarrowScreenDetails className="sleep-section" summary={<h3>Lighting sleep</h3>}>
      <div className="sleep-section-controls">
        <label>
          Turn lighting off after
          <select
            aria-label="Lighting sleep timeout"
            value={sleepTime}
            disabled={busy}
            onChange={(event) => {
              setSleepTime(Number(event.currentTarget.value) as SleepTime);
              setSleepStatus(null);
            }}
          >
            {Object.values(LightingSleepTime).map((value) => (
              <option key={value} value={value}>
                {SLEEP_TIME_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!connected || busy} onClick={applySleep}>
          Apply sleep timeout
        </button>
        {sentSleepTime !== null && sentSleepTime !== sleepTime && (
          <p className="lighting-feedback">Not sent yet.</p>
        )}
        {sleepStatus && (
          <p className="lighting-feedback" role="status" aria-live="polite">
            {sleepStatus}
          </p>
        )}
      </div>
    </NarrowScreenDetails>
  );
}
