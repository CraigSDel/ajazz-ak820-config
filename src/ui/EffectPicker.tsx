import { useRef } from "preact/hooks";
import { LIGHTING_EFFECTS } from "../lighting/effects";
import type { LightingMode } from "../protocol/lighting";
import { classNames } from "./text";

type LightingEffect = (typeof LIGHTING_EFFECTS)[number];

export function EffectPicker({
  selected,
  onChange,
}: {
  selected: LightingEffect;
  onChange(mode: LightingMode): void;
}) {
  const picker = useRef<HTMLDetailsElement>(null);

  return (
    <fieldset className="control-effect">
      <legend>Effect</legend>
      <details className="effect-picker" ref={picker}>
        <summary aria-label="Lighting effect">
          <EffectGlyph animationId={selected.animationId} />
          <span>
            <strong>{selected.displayName}</strong>
            <small>{selected.description}</small>
          </span>
          <span className="effect-picker-chevron" aria-hidden="true" />
        </summary>
        <fieldset className="effect-options">
          <legend className="visually-hidden">Available lighting effects</legend>
          {LIGHTING_EFFECTS.map((effect) => (
            <button
              type="button"
              aria-label={effect.displayName}
              className={classNames(
                "effect-option",
                effect.protocolId === selected.protocolId && "is-active",
              )}
              aria-pressed={effect.protocolId === selected.protocolId}
              onClick={() => {
                onChange(effect.protocolId);
                if (picker.current) picker.current.open = false;
              }}
              key={effect.protocolId}
            >
              <EffectGlyph animationId={effect.animationId} />
              <span>
                <strong>{effect.displayName}</strong>
                <small>{effect.description}</small>
              </span>
            </button>
          ))}
        </fieldset>
      </details>
    </fieldset>
  );
}

function EffectGlyph({ animationId }: { animationId: LightingEffect["animationId"] }) {
  return <span className={`effect-glyph is-${animationId}`} aria-hidden="true" />;
}
