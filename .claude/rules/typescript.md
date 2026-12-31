---
paths:
  - "**/*.{mjs,ts,tsx}"
---

# TypeScript

- No `any`, non-null `!` or `@ts-ignore`. Outside data starts as `unknown` and is checked before use.
- Cast only where the types cannot express what is known, never to silence an error.
- Strict mode is on, for tests too (`tsconfig.test.json`). It does not catch a missing array element or record key: handle that `undefined` yourself.
- Model alternatives as a union with a `kind`, as `DeviceError` does, and let `switch` cover every case.
- Await every promise, or mark it with `void` when its errors are handled inside.
- Syntax must be erasable: no enums, namespaces or constructor parameter properties. Use an `as const` object, as `Command` does.
- Scripts are `.mjs` files that run on Node 22 without a build or extra dependencies.
