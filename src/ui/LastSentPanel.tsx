import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useDeviceSession } from "../device/DeviceSession";
import { loadSentImage } from "../image/storage";
import { loadSentKeyLayers } from "../keymap/storage";
import { rgbToHex } from "../lighting/color";
import { loadSentCustomColors } from "../lighting/custom-storage";
import { effectForMode } from "../lighting/effects";
import { AK820_LIGHTING_KEYS } from "../lighting/keyboard-layout";
import { loadSentLighting } from "../lighting/storage";
import { SCREEN_HEIGHT, SCREEN_WIDTH } from "../protocol/constants";
import { type KeyRemaps, keyActionLabel } from "../protocol/keymap";
import { type LightingConfig, LightingMode, type RGBColor } from "../protocol/lighting";
import { LAYER_NAMES, LAYERS } from "./KeysPanel";
import { SLEEP_TIME_LABELS } from "./LightingSleepSettings";
import { drawFrame } from "./screen-canvas";
import { plural } from "./text";

const loadRecords = () => ({
  lighting: loadSentLighting(),
  keyLayers: loadSentKeyLayers(),
  image: loadSentImage(),
  colors: loadSentCustomColors(),
});

/** Everything this browser remembers sending. It never contacts the keyboard. */
export function LastSentPanel() {
  const { activeOperation } = useDeviceSession();
  const [{ lighting, keyLayers, image, colors }, setRecords] = useState(loadRecords);

  // A transfer started in another workspace can finish while this one is open.
  useEffect(() => {
    if (activeOperation === null) setRecords(loadRecords());
  }, [activeOperation]);

  return (
    <section className="panel device-card last-sent-card">
      <div>
        <p className="eyebrow">Saved in this browser</p>
        <h2>Last sent from this browser</h2>
      </div>
      <p className="card-copy">
        The keyboard cannot report its settings. Changes made in other software, in another browser
        or with Fn shortcuts do not appear here. If you use more than one keyboard, this shows the
        last one you sent to.
      </p>
      <dl className="last-sent-list">
        <Row name="Lighting effect">{lighting.config && describeLighting(lighting.config)}</Row>
        <Row name="Lighting sleep">
          {lighting.sleepTime !== undefined && SLEEP_TIME_LABELS[lighting.sleepTime]}
        </Row>
        {LAYERS.map((layer) => {
          const remaps = keyLayers[layer];
          return (
            <Row name={`${LAYER_NAMES[layer]} layer keys`} key={layer}>
              {remaps && <SentKeys remaps={remaps} />}
            </Row>
          );
        })}
        <Row name="Display image">
          {image && (
            <>
              <SentFrame frame={image.firstFrame} />
              <span>
                {image.fileNames.join(", ")} · {plural(image.frameCount, "frame")}
              </span>
            </>
          )}
        </Row>
        <Row name="Per-key colours">{colors && <SentColors colors={colors} />}</Row>
      </dl>
    </section>
  );
}

function Row({ name, children }: { name: string; children: ComponentChildren }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children || "Nothing sent from this browser"}</dd>
    </div>
  );
}

function SentKeys({ remaps }: { remaps: KeyRemaps }) {
  const remapped = AK820_LIGHTING_KEYS.flatMap(({ id, label }) => {
    const action = remaps[id];
    return action ? [`${label}: ${keyActionLabel(action)}`] : [];
  });
  return <>{remapped.length > 0 ? remapped.join(", ") : "Factory defaults"}</>;
}

function SentFrame({ frame }: { frame: Uint8Array }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => drawFrame(canvasRef.current, frame), [frame]);
  return (
    <canvas
      ref={canvasRef}
      width={SCREEN_WIDTH}
      height={SCREEN_HEIGHT}
      role="img"
      aria-label="First frame of the last sent image"
    />
  );
}

function SentColors({ colors }: { colors: readonly RGBColor[] }) {
  const lit = AK820_LIGHTING_KEYS.flatMap(({ id, label }) => {
    const hex = rgbToHex(colors[id]);
    return hex === "#000000" ? [] : [{ id, label, hex }];
  });
  if (lit.length === 0) return <>All keys off</>;
  return (
    <details>
      <summary>{plural(lit.length, "lit key")}</summary>
      <ul className="sent-colors">
        {lit.map(({ id, label, hex }) => (
          <li key={id}>
            <span className="sent-color-swatch" style={{ background: hex }} aria-hidden="true" />
            {label} {hex.toUpperCase()}
          </li>
        ))}
      </ul>
    </details>
  );
}

function describeLighting(config: LightingConfig): string {
  const effect = effectForMode(config.mode);
  const details = [effect.displayName];
  if (effect.supportsPalette && config.rainbow) details.push("multicolour palette");
  else if (effect.supportsColor) details.push(rgbToHex(config.color).toUpperCase());
  if (config.mode !== LightingMode.Off) details.push(`brightness ${config.brightness}`);
  if (effect.supportsSpeed) details.push(`speed ${config.speed}`);
  const direction = effect.directions.find(([value]) => value === config.direction);
  if (direction) details.push(`direction ${direction[1].toLowerCase()}`);
  return details.join(" · ");
}
