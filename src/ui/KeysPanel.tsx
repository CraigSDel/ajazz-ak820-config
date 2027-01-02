import { useState } from "preact/hooks";
import { useDeviceSession } from "../device/DeviceSession";
import { loadSentKeyLayers, rememberSentKeyLayer, type SentKeyLayers } from "../keymap/storage";
import { AK820_LIGHTING_KEYS } from "../lighting/keyboard-layout";
import { sendKeyLayer } from "../operations";
import {
  encodeKeyAction,
  isKeyLocked,
  type KeyAction,
  type KeyLayer,
  type KeyRemaps,
  keyActionLabel,
} from "../protocol/keymap";
import { KeyActionEditor } from "./KeyActionEditor";
import { LightingKeyboard } from "./LightingKeyboard";
import { classNames, errorMessage } from "./text";

export const LAYERS: readonly KeyLayer[] = ["base", "fn"];
export const LAYER_NAMES: Record<KeyLayer, string> = { base: "Base", fn: "Fn" };

const applyQuestion = (layer: KeyLayer) =>
  `Apply the ${LAYER_NAMES[layer]} layer? This replaces every key on the layer. This browser has no record of sending it, so remaps made in other software will be lost and cannot be recovered.`;
const resetQuestion = (layer: KeyLayer) =>
  `Reset the ${LAYER_NAMES[layer]} layer to factory defaults? This removes every remap on the layer, including those made in other software, and clears your edits to it. They cannot be recovered.`;

function sameRemaps(a: KeyRemaps, b: KeyRemaps): boolean {
  return AK820_LIGHTING_KEYS.every(
    ({ id }) => encodeKeyAction(a[id]).join() === encodeKeyAction(b[id]).join(),
  );
}

/**
 * The state of the key editor. It is held above the workspaces, so that drafts,
 * messages and the result of a transfer survive a visit to another one.
 */
export function useKeyRemapping() {
  const { connected, activeOperation, runOperation } = useDeviceSession();
  // The keyboard can't be queried, so start from what this browser last sent.
  const [records, setRecords] = useState<SentKeyLayers>(loadSentKeyLayers);
  const [drafts, setDrafts] = useState<Record<KeyLayer, KeyRemaps>>(() => ({
    base: records.base ?? {},
    fn: records.fn ?? {},
  }));
  const [layer, setLayer] = useState<KeyLayer>("base");
  const [selectedKeyId, setSelectedKeyId] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [incomplete, setIncomplete] = useState<Record<KeyLayer, boolean>>({
    base: false,
    fn: false,
  });

  const edit = (keyId: number, action: KeyAction | undefined) => {
    setStatus(null);
    setDrafts((current) => {
      const remaps = { ...current[layer] };
      if (action) remaps[keyId] = action;
      else delete remaps[keyId];
      return { ...current, [layer]: remaps };
    });
  };

  const send = async (isReset: boolean) => {
    const target = layer;
    const remaps = isReset ? {} : drafts[target];
    const question = isReset ? resetQuestion(target) : applyQuestion(target);
    if ((isReset || !records[target]) && !window.confirm(question)) {
      setStatus("Nothing was sent.");
      return;
    }
    setStatus(null);
    let started = false;
    try {
      await runOperation("key remapping", (transport) => {
        started = true;
        return sendKeyLayer(transport, target, remaps);
      });
    } catch (error) {
      setStatus(errorMessage(error, "Key remapping failed."));
      if (started) setIncomplete((current) => ({ ...current, [target]: true }));
      return;
    }
    const saved = rememberSentKeyLayer(target, remaps);
    setRecords((current) => ({ ...current, [target]: remaps }));
    if (isReset) setDrafts((current) => ({ ...current, [target]: {} }));
    setIncomplete((current) => ({ ...current, [target]: false }));
    const name = LAYER_NAMES[target];
    const outcome = isReset
      ? `${name} layer reset sent. Check that its keys work normally.`
      : `${name} layer sent. Test the changed keys.`;
    setStatus(
      saved
        ? outcome
        : `${outcome} This browser could not save a record of it, so the editor will start empty after a reload.`,
    );
  };

  const record = records[layer];
  return {
    layer,
    showLayer: (next: KeyLayer) => {
      setLayer(next);
      setStatus(null);
    },
    selectedKeyId,
    selectKey: setSelectedKeyId,
    remaps: drafts[layer],
    edit,
    isLastSent: record !== undefined && sameRemaps(drafts[layer], record),
    connected,
    busy: activeOperation !== null,
    sending: activeOperation === "key remapping",
    status,
    incompleteLayers: LAYERS.filter((item) => incomplete[item]),
    apply: () => send(false),
    reset: () => send(true),
  };
}

export function KeysPanel({ editor }: { editor: ReturnType<typeof useKeyRemapping> }) {
  const { layer, selectedKeyId, remaps, connected, busy, sending, status } = editor;
  const layerName = LAYER_NAMES[layer];
  const selectedKey = AK820_LIGHTING_KEYS.find(({ id }) => id === selectedKeyId);
  const remapped = AK820_LIGHTING_KEYS.flatMap(({ id, label }) => {
    const action = remaps[id];
    return action ? [{ id, name: label, action: keyActionLabel(action) }] : [];
  });

  return (
    <section className="panel lighting-panel lighting-workbench">
      <div className="lighting-page-toolbar">
        <div>
          <p className="lighting-page-copy">
            Choose a layer, select a key and give it a new action.
          </p>
        </div>
        <fieldset className="segmented-control">
          <legend className="visually-hidden">Layer</legend>
          {LAYERS.map((item) => (
            <button
              type="button"
              className={classNames(layer === item && "is-active")}
              aria-pressed={layer === item}
              onClick={() => editor.showLayer(item)}
              key={item}
            >
              {LAYER_NAMES[item]}
            </button>
          ))}
        </fieldset>
      </div>
      <LightingKeyboard
        mode="remap"
        remapLabels={new Map(remapped.map(({ id, action }) => [id, action]))}
        lockedKeyIds={
          new Set(AK820_LIGHTING_KEYS.map(({ id }) => id).filter((id) => isKeyLocked(layer, id)))
        }
        selectedKeyId={selectedKeyId}
        onKey={editor.selectKey}
      />
      <p className="keyboard-context">
        Select a key to edit it · a dot marks a remapped key · nothing is sent until you apply.
      </p>
      <div className="lighting-editor">
        <div className="lighting-controls settings-card">
          <div className="settings-card-heading">
            <div>
              <p className="eyebrow">Key remapping</p>
              <h3>{layerName} layer</h3>
            </div>
            <span className={`draft-state ${editor.isLastSent ? "is-saved" : "is-dirty"}`}>
              {editor.isLastSent ? "Last sent" : "Not sent"}
            </span>
          </div>
          <p className="effect-behavior" role="note">
            <strong>Experimental.</strong> Sending replaces the whole layer. The keyboard cannot be
            read back, so remaps made in other software cannot be recovered.
          </p>
          {!selectedKey && <p>No key selected.</p>}
          {selectedKey && isKeyLocked(layer, selectedKey.id) && (
            <p>This key cannot be changed on the {layerName} layer.</p>
          )}
          {selectedKey && !isKeyLocked(layer, selectedKey.id) && (
            <KeyActionEditor
              keyName={selectedKey.label}
              action={remaps[selectedKey.id]}
              disabled={busy}
              onChange={(action) => editor.edit(selectedKey.id, action)}
            />
          )}
          {remapped.length > 0 ? (
            <ul className="remapped-keys" aria-label="Remapped keys">
              {remapped.map(({ id, name, action }) => (
                <li key={id}>
                  <strong>{name}</strong>: {action}
                </li>
              ))}
            </ul>
          ) : (
            <p>No keys are remapped on this layer.</p>
          )}
          <div className="lighting-apply-bar">
            <span>
              {connected
                ? "Apply sends the whole layer. Reset restores its factory defaults."
                : "Connect your keyboard to send this layer."}
            </span>
            <button type="button" disabled={!connected || busy} onClick={editor.reset}>
              Reset layer
            </button>
            <button
              type="button"
              className="primary-action"
              disabled={!connected || busy}
              aria-busy={sending}
              onClick={editor.apply}
            >
              {sending ? "Sending…" : "Apply layer"}
            </button>
            {status && (
              <p className="lighting-feedback" role="status">
                {status}
              </p>
            )}
            {editor.incompleteLayers.map((item) => (
              <p className="lighting-feedback" role="alert" key={item}>
                The {LAYER_NAMES[item]} layer may be incomplete. Apply it again or reset it.
              </p>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
