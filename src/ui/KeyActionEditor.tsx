import {
  KEY_USAGES,
  type KeyAction,
  keyActionLabel,
  MEDIA_KEYS,
  MODIFIERS,
  MOUSE_INPUTS,
} from "../protocol/keymap";

const ACTION_TYPES = [
  ["default", "Default"],
  ["disabled", "Disabled"],
  ["key", "Keyboard key"],
  ["media", "Media"],
  ["mouse", "Mouse"],
] as const;
type ActionType = (typeof ACTION_TYPES)[number][0];

/** The action a key gets when its type is chosen; undefined is Default. */
function initialAction(type: ActionType): KeyAction | undefined {
  switch (type) {
    case "default":
      return undefined;
    case "disabled":
      return { kind: "disabled" };
    case "key":
      return { kind: "key", modifiers: 0, usage: KEY_USAGES[0].value };
    case "media":
      return { kind: "media", usage: MEDIA_KEYS[0].value };
    case "mouse":
      return { kind: "mouse", input: MOUSE_INPUTS[0].input };
  }
}

function actionType(action: KeyAction | undefined): ActionType {
  if (!action) return "default";
  return action.kind === "modifier" ? "key" : action.kind;
}

type Props = {
  keyName: string;
  action: KeyAction | undefined;
  disabled: boolean;
  onChange(action: KeyAction | undefined): void;
};

export function KeyActionEditor({ keyName, action, disabled, onChange }: Props) {
  return (
    <fieldset className="key-action-editor" disabled={disabled}>
      <legend>{keyName} key</legend>
      <label>
        Action
        <select
          value={actionType(action)}
          onChange={(event) => onChange(initialAction(event.currentTarget.value as ActionType))}
        >
          {ACTION_TYPES.map(([type, label]) => (
            <option key={type} value={type}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {(action?.kind === "key" || action?.kind === "modifier") && (
        <KeyboardKeyFields action={action} onChange={onChange} />
      )}
      {action?.kind === "media" && (
        <label>
          Media key
          <select
            value={action.usage}
            onChange={(event) =>
              onChange({ kind: "media", usage: Number(event.currentTarget.value) })
            }
          >
            {MEDIA_KEYS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {action?.kind === "mouse" && (
        <label>
          Mouse action
          <select
            value={action.input}
            onChange={(event) => onChange({ kind: "mouse", input: event.currentTarget.value })}
          >
            {MOUSE_INPUTS.map(({ input, label }) => (
              <option key={input} value={input}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="key-action-summary">{action ? keyActionLabel(action) : "Factory default"}</p>
    </fieldset>
  );
}

function KeyboardKeyFields({
  action,
  onChange,
}: {
  action: Extract<KeyAction, { kind: "key" | "modifier" }>;
  onChange(action: KeyAction): void;
}) {
  const target =
    action.kind === "key" ? `usage:${action.usage}` : `modifier:${String(action.modifier)}`;
  const modifiers = action.kind === "key" ? action.modifiers : 0;

  const chooseTarget = (choice: string) => {
    const [kind, value] = choice.split(":");
    onChange(
      kind === "modifier"
        ? { kind: "modifier", modifier: Number(value) }
        : { kind: "key", modifiers, usage: Number(value) },
    );
  };

  return (
    <>
      <label>
        Key
        <select value={target} onChange={(event) => chooseTarget(event.currentTarget.value)}>
          {KEY_USAGES.map(({ value, label }) => (
            <option key={value} value={`usage:${value}`}>
              {label}
            </option>
          ))}
          {MODIFIERS.map(({ value, label }) => (
            <option key={label} value={`modifier:${value}`}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {action.kind === "key" && (
        <fieldset className="modifier-grid">
          <legend>Held with</legend>
          {MODIFIERS.map(({ value, label }) => (
            <label className="checkbox-label" key={value}>
              <input
                type="checkbox"
                checked={(modifiers & value) !== 0}
                onChange={(event) =>
                  onChange({
                    ...action,
                    modifiers: event.currentTarget.checked ? modifiers | value : modifiers & ~value,
                  })
                }
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}
