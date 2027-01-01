import type { CSSProperties } from "preact";
import { classNames } from "./text";

// The keyboard's own Fn+→ colour cycle (user manual), as full-saturation LED
// values. The firmware's exact orange and purple values are unconfirmed.
const COLOR_PRESETS = [
  ["Red", "#ff0000"],
  ["Orange", "#ff8000"],
  ["Yellow", "#ffff00"],
  ["Green", "#00ff00"],
  ["Cyan", "#00ffff"],
  ["Blue", "#0000ff"],
  ["Purple", "#8000ff"],
  ["White", "#ffffff"],
] as const;

export function ColorControl({ color, onChange }: { color: string; onChange(hex: string): void }) {
  return (
    <fieldset className="control-color">
      <legend>Color</legend>
      <div className="color-picker-control">
        <input
          className="lighting-color-input"
          aria-label="Lighting color"
          type="color"
          value={color}
          onInput={(event) => onChange(event.currentTarget.value)}
        />
        <span>
          <strong>{color.toUpperCase()}</strong>
          <small>Custom color</small>
        </span>
      </div>
      <fieldset className="color-presets">
        <legend className="visually-hidden">Color presets</legend>
        {COLOR_PRESETS.map(([name, preset]) => (
          <button
            type="button"
            className={classNames(color === preset && "is-active")}
            style={{ "--swatch-color": preset } as CSSProperties}
            aria-label={`Use ${name}`}
            aria-pressed={color === preset}
            onClick={() => onChange(preset)}
            key={preset}
          />
        ))}
      </fieldset>
    </fieldset>
  );
}
