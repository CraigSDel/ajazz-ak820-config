import type { CSSProperties, TargetedKeyboardEvent, TargetedPointerEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { rgbToHex } from "../lighting/color";
import { type KeyPress, previewLights } from "../lighting/effect-preview";
import { effectForMode } from "../lighting/effects";
import {
  AK820_KEY_ROWS,
  AK820_LED_POSITIONS,
  AK820_LIGHTING_KEYS,
  type ArrowKey,
  type KeyboardHalf,
  keyboardHalf,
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

type RemapKeyboardProps = {
  mode: "remap";
  /** What each remapped key does, by key ID. */
  remapLabels: ReadonlyMap<number, string>;
  lockedKeyIds: ReadonlySet<number>;
  selectedKeyId: number | null;
  onKey: (keyId: number) => void;
};

export type LightingKeyboardProps = EffectKeyboardProps | PerKeyKeyboardProps | RemapKeyboardProps;

type LitKey = LightingKey & { id: number };

const ARROW_KEYS: readonly string[] = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
/** Rail keys above this row sit above the screen; the rest sit below it. */
const SCREEN_ROW = 4;
/** Every key-press effect has finished by then, even at the slowest speed. */
const PRESS_LIFETIME_MS = 4000;
/** Shown instead of motion when the visitor prefers less of it. Breath is lit here. */
const STILL_FRAME_MS = 1500;

/** The part of the keyboard that fills a narrow screen in an editor. */
type VisiblePart = "all" | KeyboardHalf;
/** The full names tell these buttons apart from the Left and Right arrow keys. */
const VISIBLE_PARTS: readonly { part: VisiblePart; text: string; name: string }[] = [
  { part: "all", text: "All", name: "All keys" },
  { part: "left", text: "Left", name: "Left half" },
  { part: "right", text: "Right", name: "Right half" },
];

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
 * One persistent keyboard canvas. Effects, per-key editing and remapping alter
 * the same frame, rows, and key elements instead of swapping separate render
 * trees.
 *
 * On narrow screens the whole keyboard fits the width, and the editors can
 * enlarge one half. Wider screens ignore `visiblePart` and hide its buttons.
 *
 * `useEffectPreview` lights the keys of an effect without re-rendering.
 */
export function LightingKeyboard(props: LightingKeyboardProps) {
  const perKey = props.mode === "per-key";
  // The per-key and remapping editors have keys that can be used; effects are a picture.
  const interactive = props.mode !== "effect";
  const config = props.mode === "effect" ? props.config : null;
  const effect = config ? effectForMode(config.mode) : null;
  const [focusedId, setFocusedId] = useState(
    (props.mode === "remap" && props.selectedKeyId) || AK820_LIGHTING_KEYS[0].id,
  );
  const [visiblePart, setVisiblePart] = useState<VisiblePart>("all");
  const buttonRefs = useRef(new Map<number, HTMLButtonElement>());

  const pressKey = useEffectPreview(config, buttonRefs.current);
  const color = config && rgbToHex(config.color);
  let label = "Interactive AK820 Pro per-key lighting editor";
  if (props.mode === "remap") label = "Interactive AK820 Pro key remapping editor";
  if (effect) {
    label = `Virtual AK820 Pro lighting preview, ${effect.displayName} effect, ${color}, approximate animation`;
  }

  const showPart = (part: VisiblePart) => {
    setVisiblePart(part);
    if (part === "all" || keyboardHalf(focusedId) === part) return;
    // Tab must not move focus to a key outside the visible half.
    const firstKey = AK820_LIGHTING_KEYS.find((key) => keyboardHalf(key.id) === part);
    if (firstKey) setFocusedId(firstKey.id);
  };

  const onKeyDown = (event: TargetedKeyboardEvent<HTMLButtonElement>, keyId: number) => {
    if (!interactive || !ARROW_KEYS.includes(event.key)) return;
    event.preventDefault();
    const nextId = neighbouringKeyId(keyId, event.key as ArrowKey);
    if (nextId === undefined) return;
    setFocusedId(nextId);
    if (visiblePart !== "all") setVisiblePart(keyboardHalf(nextId));
    buttonRefs.current.get(nextId)?.focus();
  };

  const onPointerDown = (event: TargetedPointerEvent<HTMLButtonElement>, keyId: number) => {
    if (effect?.reactive) pressKey(keyId);
    if (!perKey || event.buttons !== 1) return;
    // A touch stays captured by its first key, so the other keys would not see the drag.
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    props.onPaintKey(keyId);
  };

  const renderKey = (key: LitKey) => {
    const { id } = key;
    const remapping = props.mode === "remap" ? props : null;
    const remapLabel = remapping?.remapLabels.get(id);
    const locked = remapping?.lockedKeyIds.has(id);
    let name = key.label;
    if (remapLabel) name = `${key.label}, remapped to ${remapLabel}`;
    if (locked) name = `${key.label}, locked`;
    const style = {
      ...(!key.rail && { flexGrow: key.width ?? 1 }),
      ...(perKey && { "--custom-key-color": rgbToHex(props.colors[id]) }),
    } as CSSProperties;

    return (
      <button
        type="button"
        className={classNames(
          "keyboard-key",
          `is-${key.group}`,
          key.accent && "is-accent-key",
          remapLabel && "is-remapped",
          locked && "is-locked",
        )}
        style={style}
        aria-hidden={interactive ? undefined : true}
        aria-label={interactive ? name : undefined}
        aria-pressed={remapping ? remapping.selectedKeyId === id : undefined}
        tabIndex={interactive && focusedId === id ? 0 : -1}
        ref={(element) => {
          if (element) buttonRefs.current.set(id, element);
          else buttonRefs.current.delete(id);
        }}
        onFocus={() => interactive && setFocusedId(id)}
        onKeyDown={(event) => onKeyDown(event, id)}
        onClick={() => props.mode !== "effect" && props.onKey(id)}
        onPointerDown={(event) => onPointerDown(event, id)}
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
    <div className={classNames("keyboard-stage", !interactive && "is-effect-preview")}>
      {interactive && (
        <fieldset className="segmented-control keyboard-part-switch">
          <legend className="visually-hidden">Visible part of the keyboard</legend>
          {VISIBLE_PARTS.map(({ part, text, name }) => (
            <button
              type="button"
              className={classNames(visiblePart === part && "is-active")}
              aria-label={name}
              aria-pressed={visiblePart === part}
              onClick={() => showPart(part)}
              key={part}
            >
              {text}
            </button>
          ))}
        </fieldset>
      )}
      <figure
        className={classNames(
          "keyboard-preview",
          perKey && "is-per-key",
          props.mode === "remap" && "is-remapping",
          interactive && `shows-${visiblePart}`,
        )}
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
    </div>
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
