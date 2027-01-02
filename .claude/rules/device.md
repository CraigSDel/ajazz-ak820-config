---
paths:
  - "src/{device,image,keymap,lighting,protocol}/**"
  - "src/operations.ts"
  - "src/__tests__/**"
---

# Protocol and device

## Layers

- `src/protocol/` builds bytes: pure functions, with no device, timer, storage or DOM.
- `src/operations.ts` and `src/lighting/custom.ts` send packets in order, through a `DeviceTransport`.
- `src/device/` is the only code that calls `navigator.hid`.
- Components reach the device only through `runOperation` from `useDeviceSession`, which holds the lock and stops work after a disconnect.

## Bytes

- Do not change a byte, its order, a delay or a handshake read without evidence: a USB capture, a reference implementation or a recorded hardware result. Record it in `docs/protocol-notes.md` or `docs/learnings/`.
- Read `docs/protocol-notes.md` by section: list the headings with `rg -n "^#"` first. Code quoted from other projects goes in `docs/protocol-source-excerpts.md`.
- Follow "Handshake rule" and "Timing" in `docs/learnings/hardware-and-transport.md`. An extra read can leave the keyboard dark.
- Build packets with `commandPacket` and `dataPacket`, and name commands and offsets.
- Validate values in the builder, so that an invalid packet cannot be built.
- Change key remapping only as "Key remapping" in `docs/protocol-notes.md` describes. Do not add macros or the `0xAA` lighting protocol: `docs/features.md` and `docs/research-and-quality.md` say what evidence they need first.
- Accept only the devices in `AK820_PRO_PRODUCT_IDS`.

## Failures

- Throw `DeviceFailure` with a `kind`. Its message tells the user what happened.
- Every wait for the device has a timeout. A missing image acknowledgement stops the upload.
- Bound everything that a device or file can make grow: queues, dimensions, frames and bytes. Check limits before decoding.

## Tests

- A new or changed packet has a test on its exact bytes.
- `src/__tests__/wire-golden.test.ts` records all traffic. Change its fixture only when the plan says that the bytes change, with `UPDATE_GOLDEN=1 node_modules/.bin/vitest run src/__tests__/wire-golden.test.ts` and then `command npm run format`. Check that only the intended entries differ.
- Add a scenario there for each new operation.
