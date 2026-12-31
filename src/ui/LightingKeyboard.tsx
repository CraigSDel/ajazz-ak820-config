import type { CSSProperties, TargetedKeyboardEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { rgbToHex } from "../lighting/color";
import { type KeyPress, previewLights } from "../lighting/effect-preview";
import { effectForMode } from "../lighting/effects";
import {
  AK820_KEY_ROWS,
  AK820_LED_POSITIONS,
  AK820_LIGHTING_KEYS,
  type ArrowKey,
  type LightingKey,
  neighbouringKeyId,
} from "../lighting/keyboard-layout";
import { type LightingConfig, LightingMode, type RGBColor } from "../protocol/lighting";
import { classNames } from "./text";

type EffectKeyboardProps = {
  mode: "effect";
  config: LightingConfig;
};

type PerKeyKeyboardProps = {
  mode: "per-key";
  colors: readonly RGBColor[];
  onKey: (keyId: number) => void;
  onPaintKey: (keyId: number) => void;
};

export type LightingKeyboardProps = EffectKeyboardProps | PerKeyKeyboardProps;

type LitKey = LightingKey & { id: number };

const ARROW_KEYS: readonly string[] = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
/** Rail keys above this row sit above the screen; the rest sit below it. */
const SCREEN_ROW = 4;
/** Every key-press effect has finished by then, even at the slowest speed. */
const PRESS_LIFETIME_MS = 4000;
/** Shown instead of motion when the visitor prefers less of it. Breath is lit here. */
const STILL_FRAME_MS = 1500;

/** Shorter keycap legends for keys whose full name is only for screen readers. */
const KEYCAP_LEGENDS: Record<string, string> = {
  Left: "←",
  Right: "→",
  Up: "↑",
  Down: "↓",
  "Alt Gr": "Alt",
  "Right Ctrl": "Ctrl",
  "Right Shift": "Shift",
};

/**
 * One persistent keyboard canvas. Effects and per-key editing alter the same
 * frame, rows, and key elements instead of swapping separate render trees.
 *
 * `useEffectPreview` lights the keys of an effect without re-rendering.
 */
export function LightingKeyboard(props: LightingKeyboardProps) {
  const perKey = props.mode === "per-key";
  const config = props.mode === "effect" ? props.config : null;
  const effect = config ? effectForMode(config.mode) : null;
  const [focusedId, setFocusedId] = useState(AK820_LIGHTING_KEYS[0].id);
  const buttonRefs = useRef(new Map<number, HTMLButtonElement>());

  const pressKey = useEffectPreview(config, buttonRefs.current);
  const color = config && rgbToHex(config.color);
  const label = effect
    ? `Virtual AK820 Pro lighting preview, ${effect.displayName} effect, ${color}, approximate animation`
    : "Interactive AK820 Pro per-key lighting editor";

  const onKeyDown = (event: TargetedKeyboardEvent<HTMLButtonElement>, keyId: number) => {
    if (!perKey || !ARROW_KEYS.includes(event.key)) return;
    event.preventDefault();
    const nextId = neighbouringKeyId(keyId, event.key as ArrowKey);
    if (nextId === undefined) return;
    setFocusedId(nextId);
    buttonRefs.current.get(nextId)?.focus();
  };

  const renderKey = (key: LitKey) => {
    const { id } = key;
    const style = {
      ...(!key.rail && { flexGrow: key.width ?? 1 }),
      ...(perKey && { "--custom-key-color": rgbToHex(props.colors[id]) }),
    } as CSSProperties;

    return (
      <button
        type="button"
        className={classNames("keyboard-key", `is-${key.group}`, key.accent && "is-accent-key")}
        style={style}
        // In effect mode the keyboard is a picture; only the per-key editor is interactive.
        aria-hidden={perKey ? undefined : true}
        aria-label={perKey ? key.label : undefined}
        tabIndex={perKey && focusedId === id ? 0 : -1}
        ref={(element) => {
          if (element) buttonRefs.current.set(id, element);
          else buttonRefs.current.delete(id);
        }}
        onFocus={() => perKey && setFocusedId(id)}
        onKeyDown={(event) => onKeyDown(event, id)}
        onClick={() => perKey && props.onKey(id)}
        onPointerDown={() => effect?.reactive && pressKey(id)}
        onPointerEnter={(event) => perKey && event.buttons === 1 && props.onPaintKey(id)}
        key={id}
      >
        {KEYCAP_LEGENDS[key.label] ?? key.label}
      </button>
    );
  };

  const renderRail = (aboveScreen: boolean) =>
    AK820_LIGHTING_KEYS.filter(
      (key, index) => key.rail && AK820_LED_POSITIONS[index].row < SCREEN_ROW === aboveScreen,
    ).map(renderKey);

  return (
    <figure
      className={classNames("keyboard-preview", perKey && "is-per-key")}
      aria-label={label}
      data-keyboard-canvas="ak820"
    >
      <div className="keyboard-deck">
        <div className="keyboard-keys">
          {AK820_KEY_ROWS.map((row) => (
            <div className="keyboard-row" key={`keyboard-row-${row[0].label}`}>
              {row
                .filter((key) => !key.rail)
                .map((key) =>
                  key.id === undefined ? (
                    <span
                      className="keyboard-spacer"
                      style={{ flexGrow: key.width ?? 1 }}
                      aria-hidden="true"
                      key={key.label}
                    />
                  ) : (
                    renderKey(key as LitKey)
                  ),
                )}
            </div>
          ))}
        </div>
        <div className="keyboard-side">
          <span className="keyboard-knob" aria-hidden="true" />
          {renderRail(true)}
          <span className="keyboard-status-lights" aria-hidden="true">
            <i>C</i>
            <i>W</i>
          </span>
          <span className="keyboard-screen" aria-hidden="true">
            <i>12/9</i>
            <b>01:38:51</b>
          </span>
          {renderRail(false)}
        </div>
      </div>
    </figure>
  );
}

/**
 * Draws an effect on the key buttons, frame by frame. Returns a function that
 * tells effects which react to typing that a key was pressed.
 */
function useEffectPreview(
  config: LightingConfig | null,
  buttons: ReadonlyMap<number, HTMLButtonElement>,
): (keyId: number) => void {
  const animation = useRef<{ mode: LightingMode; startedAtMs: number; presses: KeyPress[] }>(null);
  const drawRef = useRef<() => void>(null);

  useEffect(() => {
    if (!config) {
      animation.current = null;
      return;
    }
    // Changing a colour or level continues the animation; a new effect starts over.
    if (animation.current?.mode !== config.mode) {
      animation.current = { mode: config.mode, startedAtMs: performance.now(), presses: [] };
    }
    const current = animation.current;
    const still =
      config.mode === LightingMode.Off ||
      config.mode === LightingMode.Static ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const draw = () => {
      const elapsedMs = performance.now() - current.startedAtMs;
      current.presses = current.presses.filter(({ atMs }) => elapsedMs - atMs < PRESS_LIFETIME_MS);
      const lights = still
        ? previewLights(
            config,
            STILL_FRAME_MS,
            current.presses.slice(-1).map((press) => ({ ...press, atMs: STILL_FRAME_MS })),
          )
        : previewLights(config, elapsedMs, current.presses);
      lights.forEach(({ color, level }, index) => {
        const style = buttons.get(AK820_LIGHTING_KEYS[index].id)?.style;
        style?.setProperty("--key-light", rgbToHex(color));
        style?.setProperty("--key-level", level.toFixed(2));
      });
    };
    draw();
    drawRef.current = draw;
    if (still) return;

    let frame = requestAnimationFrame(function drawNext() {
      draw();
      frame = requestAnimationFrame(drawNext);
    });
    return () => cancelAnimationFrame(frame);
  }, [buttons, config]);

  return (keyId) => {
    const current = animation.current;
    if (!current) return;
    const index = AK820_LIGHTING_KEYS.findIndex((key) => key.id === keyId);
    const atMs = performance.now() - current.startedAtMs;
    current.presses.push({ ...AK820_LED_POSITIONS[index], atMs });
    drawRef.current?.();
  };
}
