---
paths:
  - "index.html"
  - "about/index.html"
  - "src/App.tsx"
  - "src/index.css"
  - "src/{styles,ui}/**"
---

# User interface

## Behaviour

- Opening a workspace or changing a preview never writes to the keyboard. Every write follows a user action; the only exceptions are clock sync on connect, live per-key RGB, and the Testing sweep after its first Apply.
- Disable device controls while disconnected or while `activeOperation` is set.
- Report progress, success and failure in a `role="status"` or `role="alert"` element. Get error text from `errorMessage`.
- The keyboard cannot report its settings: say "Last sent", never "current". Call previews approximate.
- Treat `localStorage` as optional: wrap access in `try`, validate what you read, and keep working without it.
- Clean up timers, listeners and object URLs when a component unmounts.

## Text and accessibility

- Use British spelling, and the words already on screen. Error messages say what to do next.
- Use native controls. Every control has an accessible name, visible focus and keyboard access.
- Never show state by colour alone. Respect `prefers-reduced-motion`.

## Styles

- Later files in `src/styles/` override earlier ones, so keep the import order in `src/index.css`. Change the existing rule instead of overriding it again. When a later rule with the same selector and media query replaces a declaration, delete the earlier one.
- Reuse the custom properties in `src/styles/01-foundation.css`.
- Write `-webkit-backdrop-filter` before `backdrop-filter`: the minifier drops the wrong one otherwise.
- Nothing may widen the page or scroll sideways at 320 px. The keyboard preview scales to fit.
- Join class names with `classNames` from `src/ui/text.ts`.

## Security

- Do not loosen the Content Security Policy in `index.html`, load anything from another site, or set raw HTML.

## Tests

- Render with `MockDeviceController` inside `DeviceSessionProvider`, and find elements by role or label, as `src/ui/__tests__/TimeSyncPanel.test.tsx` does.
