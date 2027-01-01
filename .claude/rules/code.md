---
paths:
  - "**/*.{css,html,json,mjs,sh,ts,tsx,yml}"
---

# Code

## Duplication and names

- Extract logic on its second occurrence and update every copy. Put the helper in the narrowest place that serves all callers, named after what it means.
- Keep code apart when it looks alike but would change for different reasons.
- Name unexplained literals as constants, with the unit: `CHUNK_ACK_TIMEOUT_MS`.
- Use full words. Single letters only in short lambdas and for coordinates and loop indexes.
- Use one word per concept, as the code does now: packet, chunk, frame, effect, workspace, operation.
- Name booleans for the positive case.

## Functions

- One function does one thing at one level of detail. Return early; no nested ternaries.
- Pass more than four parameters as an object.
- Export only what another file uses.

## Comments and docs

- Comments explain why. If one explains what the code does, make the code clearer instead.
- Never leave commented-out code. A `TODO` says what is missing and what it waits for.
- Update `README.md` and `docs/` in the same change as the behaviour they describe. Each subject has one home, listed in `docs/learnings/README.md`.

## Tests

- Tests live in `__tests__/` beside the code.
- Every behaviour change has a test. Every bug fix has a test that fails without the fix.
- Name a test after the expected behaviour, and test one behaviour. Cover failures and boundaries.
- When a second test needs the same setup, move it into a helper in that file, such as `renderPanel`.
- Assert on what a user sees or what is sent to the device, not on internal state.
- Do not depend on the real time, the network, a real device or test order. Use `vi.useFakeTimers()` for delays.
- Never lower the coverage thresholds in `vite.config.ts`.
