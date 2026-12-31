import { useState } from "preact/hooks";
import { useDeviceSession } from "../device/DeviceSession";
import { hexToRgb, rgbToHex } from "../lighting/color";
import { DEFAULT_LIGHTING_CONFIG } from "../lighting/default-config";
import { configForEffect, effectForMode } from "../lighting/effects";
import { loadSentLighting, rememberSentLighting } from "../lighting/storage";
import { setLighting } from "../operations";
import {
  type LightingConfig,
  type LightingDirection,
  type LightingLevel,
  LightingMode,
} from "../protocol/lighting";
import { ColorControl } from "./ColorControl";
import { useCustomLightingEditor } from "./CustomLightingEditor";
import { EffectPicker } from "./EffectPicker";
import { LightingKeyboard, type LightingKeyboardProps } from "./LightingKeyboard";
import { LightingSleepSettings } from "./LightingSleepSettings";
import { classNames, errorMessage } from "./text";

const EDITING_MODES = [
  ["effects", "Effects"],
  ["per-key", "Per-key"],
] as const;
type EditingMode = (typeof EDITING_MODES)[number][0];

export function LightingPanel() {
  const { connected, activeOperation, runOperation } = useDeviceSession();
  // The keyboard can't be queried, so start from what this browser last sent.
  const [lastSent] = useState(loadSentLighting);
  const [config, setConfig] = useState<LightingConfig>(() =>
    configForEffect(lastSent.config ?? DEFAULT_LIGHTING_CONFIG),
  );
  const [appliedConfig, setAppliedConfig] = useState<LightingConfig | null>(
    lastSent.config ?? null,
  );
  const [status, setStatus] = useState<string | null>(null);
  const [editingMode, setEditingMode] = useState<EditingMode>("effects");
  const selectedEffect = effectForMode(config.mode);
  const customEditor = useCustomLightingEditor(editingMode === "per-key");
  const busy = activeOperation !== null;
  const applyingLighting = activeOperation === "lighting";
  const hasChanges = !appliedConfig || !sameLightingConfig(config, appliedConfig);
  const keyboardProps: LightingKeyboardProps =
    editingMode === "effects"
      ? { mode: "effect", config }
      : { mode: "per-key", ...customEditor.keyboard };

  const updateConfig = <K extends keyof LightingConfig>(key: K, value: LightingConfig[K]) =>
    setConfig((current) => ({ ...current, [key]: value }));

  const changeMode = (mode: LightingMode) => {
    setConfig((current) => configForEffect({ ...current, mode }));
  };

  const applyLighting = async () => {
    // The button exposes the in-progress state. Keep the live region for the
    // outcome so the same update is not announced twice.
    setStatus(null);
    try {
      await runOperation("lighting", (operationController) =>
        setLighting(operationController, config),
      );
      const sent = { ...config, color: { ...config.color } };
      setAppliedConfig(sent);
      rememberSentLighting({ config: sent });
      setStatus(`Lighting applied · ${selectedEffect.displayName}`);
    } catch (error) {
      setStatus(errorMessage(error, "Lighting update failed"));
    }
  };

  let applyHint = "Connect your keyboard to send these settings.";
  if (connected) {
    applyHint = hasChanges
      ? "Your preview has changes that haven't been sent yet."
      : "These are the last settings sent from this browser.";
  }
  let applyLabel = hasChanges ? "Apply to keyboard" : "Reapply to keyboard";
  if (applyingLighting) applyLabel = "Applying…";

  return (
    <section className="panel lighting-panel lighting-workbench">
      <div className="lighting-page-toolbar">
        <div>
          <p className="lighting-page-copy">
            Choose a numbered effect or paint an exact static layout on the same keyboard.
          </p>
        </div>
        <fieldset className="lighting-mode-switch">
          <legend className="visually-hidden">Lighting editing mode</legend>
          {EDITING_MODES.map(([mode, label]) => (
            <button
              type="button"
              className={classNames(editingMode === mode && "is-active")}
              aria-pressed={editingMode === mode}
              onClick={() => setEditingMode(mode)}
              key={mode}
            >
              {label}
            </button>
          ))}
        </fieldset>
      </div>
      <LightingKeyboard {...keyboardProps} />
      <p className="keyboard-context">
        {editingMode === "effects" ? (
          <>
            {selectedEffect.reactive && "Press a key on the preview to see this effect · "}
            The preview approximates each animation · nothing is sent until you apply.
            <span className="mobile-pan-hint"> Swipe sideways to inspect every key.</span>
          </>
        ) : (
          <>
            Click or drag to paint · use arrow keys to move · Apply starts live RGB.
            <span className="mobile-pan-hint"> Swipe sideways to reach every key.</span>
          </>
        )}
      </p>
      {editingMode === "effects" && (
        <div className="lighting-editor">
          <fieldset className="lighting-controls settings-card" disabled={busy}>
            <div className="settings-card-heading">
              <div>
                <p className="eyebrow">Keyboard effect</p>
                <h3>Choose an effect</h3>
              </div>
              <span className={`draft-state ${hasChanges ? "is-dirty" : "is-saved"}`}>
                {hasChanges ? "Not sent" : "Last sent"}
              </span>
            </div>
            <EffectPicker selected={selectedEffect} onChange={changeMode} />
            {!selectedEffect.supportsColor && config.mode !== LightingMode.Off && (
              <p className="effect-behavior" role="note">
                Fixed-palette effect — this animation chooses its own colors.
              </p>
            )}
            {selectedEffect.supportsColor && (
              <ColorControl
                color={rgbToHex(config.color)}
                onChange={(hex) => updateConfig("color", hexToRgb(hex))}
              />
            )}
            {selectedEffect.supportsPalette && (
              <label className="checkbox-label control-rainbow">
                <input
                  type="checkbox"
                  checked={config.rainbow}
                  onChange={(event) => updateConfig("rainbow", event.currentTarget.checked)}
                />
                Built-in multicolor palette
              </label>
            )}
            <div className="level-controls">
              {config.mode !== LightingMode.Off && (
                <LevelSelect
                  label="Brightness"
                  value={config.brightness}
                  onChange={(value) => updateConfig("brightness", value)}
                />
              )}
              {selectedEffect.supportsSpeed && (
                <LevelSelect
                  label="Speed"
                  value={config.speed}
                  onChange={(value) => updateConfig("speed", value)}
                />
              )}
            </div>
            {selectedEffect.directions.length > 0 && (
              <label>
                Direction
                <select
                  aria-label="Direction"
                  value={config.direction}
                  onChange={(event) =>
                    updateConfig(
                      "direction",
                      Number(event.currentTarget.value) as LightingDirection,
                    )
                  }
                >
                  {selectedEffect.directions.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="lighting-apply-bar">
              <span>{applyHint}</span>
              <button
                type="button"
                className="primary-action"
                disabled={!connected || busy}
                aria-busy={applyingLighting}
                onClick={applyLighting}
              >
                {applyLabel}
              </button>
              {status && (
                <p className="lighting-feedback" role="status" aria-live="polite">
                  {status}
                </p>
              )}
            </div>
          </fieldset>
        </div>
      )}
      {editingMode === "per-key" && customEditor.controls}
      {editingMode === "effects" && <LightingSleepSettings initial={lastSent.sleepTime} />}
    </section>
  );
}

function sameLightingConfig(a: LightingConfig, b: LightingConfig): boolean {
  return (
    a.mode === b.mode &&
    a.color.red === b.color.red &&
    a.color.green === b.color.green &&
    a.color.blue === b.color.blue &&
    a.rainbow === b.rainbow &&
    a.brightness === b.brightness &&
    a.speed === b.speed &&
    a.direction === b.direction
  );
}

function LevelSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: LightingLevel;
  onChange(value: LightingLevel): void;
}) {
  return (
    <label className="range-control">
      <span>
        {label}
        <span className="range-value" aria-hidden="true">
          {value}
        </span>
      </span>
      <input
        aria-label={label}
        type="range"
        min={1}
        max={5}
        step={1}
        value={value}
        onInput={(event) => onChange(Number(event.currentTarget.value) as LightingLevel)}
      />
    </label>
  );
}
