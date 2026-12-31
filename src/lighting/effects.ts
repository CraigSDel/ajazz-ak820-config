import {
  type LightingConfig,
  LightingDirection,
  LightingMode,
  type LightingMode as ProtocolEffectId,
} from "../protocol/lighting";

export type EffectAnimationId =
  | "off"
  | "steady"
  | "reactive-on"
  | "reactive-off"
  | "twinkle"
  | "snow"
  | "bloom"
  | "breath"
  | "spectrum"
  | "fountain"
  | "cross-wave"
  | "rolling-wave"
  | "rotating-wave"
  | "burst"
  | "dual-trail"
  | "ripple"
  | "flow"
  | "layered-wave"
  | "diagonal-rain"
  | "shuttle";

export type LightingEffect = {
  /** Stable value selected by the keyboard protocol. */
  protocolId: ProtocolEffectId;
  /** Human-facing, replaceable interpretation of the physical animation. */
  displayName: string;
  description: string;
  /** Picks the icon in the effect list. */
  animationId: EffectAnimationId;
  supportsColor: boolean;
  supportsPalette: boolean;
  supportsSpeed: boolean;
  directions: readonly (readonly [LightingDirection, string])[];
  reactive: boolean;
};

const NONE = [] as const;
const HORIZONTAL = [
  [LightingDirection.Right, "Right"],
  [LightingDirection.Left, "Left"],
] as const;
const VERTICAL = [
  [LightingDirection.Up, "Up"],
  [LightingDirection.Down, "Down"],
] as const;
/**
 * Raw IDs, names, and control capabilities match the current OEM lighting
 * table and the AK820 Pro capture-backed implementations. Descriptions say what
 * firmware 1.13 draws (docs/learnings/lighting.md).
 */
export const LIGHTING_EFFECTS: readonly LightingEffect[] = [
  effect({
    mode: LightingMode.Off,
    name: "Off",
    description: "Turn all key lighting off.",
    animation: "off",
  }),
  effect({
    mode: LightingMode.Static,
    name: "Static",
    description: "Every key stays lit.",
    animation: "steady",
    color: true,
    palette: true,
  }),
  effect({
    mode: LightingMode.SingleKeyOn,
    name: "Single Key On",
    description: "Only the pressed key lights, then fades.",
    animation: "reactive-on",
    color: true,
    palette: true,
    reactive: true,
  }),
  effect({
    mode: LightingMode.SingleKeyOff,
    name: "Single Key Off",
    description: "Only the pressed key goes dark, then returns.",
    animation: "reactive-off",
    color: true,
    palette: true,
    reactive: true,
  }),
  effect({
    mode: LightingMode.Glittering,
    name: "Glittering",
    description: "Each key slowly brightens and dims on its own.",
    animation: "twinkle",
    color: true,
    palette: true,
  }),
  effect({
    mode: LightingMode.Falling,
    name: "Falling",
    description: "Points of light fall down the rows with fading tails.",
    animation: "snow",
    color: true,
    palette: true,
  }),
  effect({
    mode: LightingMode.Colourful,
    name: "Colourful",
    description: "Colour stripes move across, offset on every other row.",
    animation: "bloom",
  }),
  effect({
    mode: LightingMode.Breath,
    name: "Breath",
    description: "The whole keyboard fades in and out.",
    animation: "breath",
    color: true,
    palette: true,
  }),
  effect({
    mode: LightingMode.SpectrumCycle,
    name: "Spectrum Cycle",
    description: "The whole keyboard changes colour together.",
    animation: "spectrum",
  }),
  effect({
    mode: LightingMode.Outward,
    name: "Outward",
    description: "Rings travel out from the centre.",
    animation: "fountain",
    color: true,
    palette: true,
  }),
  effect({
    mode: LightingMode.Scrolling,
    name: "Scrolling",
    description: "A wave travels up or down the rows.",
    animation: "cross-wave",
    color: true,
    palette: true,
    directions: VERTICAL,
  }),
  effect({
    mode: LightingMode.Rolling,
    name: "Rolling",
    description: "A horizontal wave rolls across the keys.",
    animation: "rolling-wave",
    color: true,
    palette: true,
    directions: HORIZONTAL,
  }),
  effect({
    mode: LightingMode.Rotating,
    name: "Rotating",
    description: "A wave turns around the centre.",
    animation: "rotating-wave",
    color: true,
    palette: true,
    directions: HORIZONTAL,
  }),
  effect({
    mode: LightingMode.Explode,
    name: "Explode",
    description: "Light spreads both ways along the pressed row.",
    animation: "burst",
    color: true,
    palette: true,
    reactive: true,
  }),
  effect({
    mode: LightingMode.Launch,
    name: "Launch",
    description: "Two full-height bars leave the pressed key.",
    animation: "dual-trail",
    color: true,
    palette: true,
    reactive: true,
  }),
  effect({
    mode: LightingMode.Ripples,
    name: "Ripples",
    description: "Rings spread from the pressed key.",
    animation: "ripple",
    color: true,
    palette: true,
    reactive: true,
  }),
  effect({
    mode: LightingMode.Flowing,
    name: "Flowing",
    description: "One light runs along each row in turn.",
    animation: "flow",
    color: true,
    palette: true,
    directions: HORIZONTAL,
  }),
  effect({
    mode: LightingMode.Pulsating,
    name: "Pulsating",
    description: "Rings rise from the bottom and fall from the top.",
    animation: "layered-wave",
    color: true,
    palette: true,
  }),
  effect({
    mode: LightingMode.Tilt,
    name: "Tilt",
    description: "Diagonal streaks move sideways.",
    animation: "diagonal-rain",
    color: true,
    palette: true,
    directions: HORIZONTAL,
  }),
  effect({
    mode: LightingMode.Shuttle,
    name: "Shuttle",
    description: "Alternate rows run in opposite directions.",
    animation: "shuttle",
    color: true,
    palette: true,
  }),
];

type EffectDefinition = {
  mode: ProtocolEffectId;
  name: string;
  description: string;
  animation: EffectAnimationId;
  /** Accepts a user-chosen colour. */
  color?: boolean;
  /** Offers the built-in multicolour palette. */
  palette?: boolean;
  directions?: LightingEffect["directions"];
  /** Animates in response to key presses. */
  reactive?: boolean;
};

/** Fill in what an entry leaves out. Every effect except Off and Static has a speed. */
function effect(definition: EffectDefinition): LightingEffect {
  const { mode } = definition;
  return {
    protocolId: mode,
    displayName: definition.name,
    description: definition.description,
    animationId: definition.animation,
    supportsColor: definition.color ?? false,
    supportsPalette: definition.palette ?? false,
    supportsSpeed: mode !== LightingMode.Off && mode !== LightingMode.Static,
    directions: definition.directions ?? NONE,
    reactive: definition.reactive ?? false,
  };
}

export function effectForMode(protocolId: ProtocolEffectId): LightingEffect {
  return LIGHTING_EFFECTS.find((effect) => effect.protocolId === protocolId) ?? LIGHTING_EFFECTS[0];
}

/**
 * Clear settings the selected effect has no control for, so a choice made for
 * one effect (palette, direction) never leaks into another's preview or
 * packet. Unused values fall back to the defaults the hardware sweep tested:
 * palette off and direction 0.
 */
export function configForEffect(config: LightingConfig): LightingConfig {
  const effect = effectForMode(config.mode);
  const directions = effect.directions.map(([direction]) => direction);
  return {
    ...config,
    rainbow: effect.supportsPalette && config.rainbow,
    direction: directions.includes(config.direction)
      ? config.direction
      : (directions[0] ?? LightingDirection.Right),
  };
}
