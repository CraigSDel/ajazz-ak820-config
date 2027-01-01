# Lighting and sleep

[Learning index](README.md)

## Supported hardware

Preset lighting targets the original wired AJAZZ AK820 Pro with the 128 × 128
TFT and USB identity `0x0c45:0x8009`. Other AK820 variants are not assumed to
share this protocol.

## Preset transaction

Every preset uses five 64-byte feature reports on the control interface:

1. START (`0x04 0x18`)
2. MODE_PREAMBLE (`0x04 0x13`)
3. MODE_DATA (the first byte is the requested mode, ending `AA 55`)
4. COMMIT (`0x04 0x02`)
5. FINISH (`0x04 0xf0`)

This is **reference evidence, awaiting our hardware check**; the sources are in
[protocol notes](../protocol-notes.md#rgb-lighting-mode). Read a best-effort
feature acknowledgement after the four command packets, never after MODE_DATA.

Send the complete five-report transaction twice with a short settling delay.
With the earlier transaction, which had no COMMIT, the firmware sometimes
acknowledged the first send without committing it. The repeat stays until the
[manual test](../manual-test.md) passes.

The 2026-07-27 wired sweep (effects 1–19 passed, Off not graded) was of the
earlier transaction, so it does not verify this one.

Preset brightness and speed are levels 1–5. The frontend selection `Off` is
transmitted with its raw report ID 0 and both levels 0. Effects 1–19 are also
transmitted with their raw selected report IDs. This matches the captured
AK820 Pro mode packet and the OEM lighting table; aliases to other animations
must not be substituted.

The optional `0xff67` command interface is not used for presets. Hardware tests
showed that its generic SET-effect command could acknowledge a write while most
AK820 Pro effects remained dark.

## Effect catalogue

The keyboard-facing identity and frontend interpretation are deliberately
separate:

- `LightingMode` values (0–19) are stable protocol selections and the only
  identities allowed in packet-building code. Their identifiers (`Static`,
  `Breath`, `Tilt`, …) are the OEM driver's labels for each number, so code
  reads by name. They say which number is sent, not how the effect looks.
- `LightingEffect.displayName`, `description`, `animationId`, and control
  capabilities are replaceable presentation metadata.
- `configForEffect` clears settings the selected effect has no control for
  (palette, direction), so a hidden choice never reaches the preview or the
  packet. Unused values fall back to palette off and direction 0.
- A renamed or corrected animation must never change its `protocolId`.

The AK820 Pro manual confirms 20 cyclic lighting effects and controls for
colour, direction, brightness, and speed. The current OEM web-driver table
maps effects 1–19 to the same raw IDs and capabilities as the captured
implementations. Physical observations on USB `0x0c45:0x8009` remain
authoritative where sources disagree.

| Protocol selection | Provisional frontend interpretation |
|---|---|
| 0 | Off |
| 1 | Static |
| 2–3 | Single Key On / Single Key Off |
| 4–5 | Glittering / Falling |
| 6 | Fixed-palette Colourful |
| 7 | Breath |
| 8 | Fixed-palette Spectrum Cycle |
| 9–12 | Outward, Scrolling, Rolling, and Rotating |
| 13–15 | Key-reactive Explode, Launch, and Ripples |
| 16–19 | Flowing, Pulsating, Tilt, and Shuttle |
| 128 | Experimental static per-key RGB |

Effects 2, 3, and 13–15 are provisionally reactive. Effects 6 and 8 are
provisionally fixed-palette. Direction controls appear only where presentation
metadata indicates support. Incorrect physical observations should update this
table and `src/lighting/effects.ts`, never the numeric protocol constants.

## How the keyboard draws effects

The app sends only an effect number and its settings; the keyboard draws the
animation. `src/lighting/effect-preview.ts` models that drawing for the preview.

**Evidence: stock firmware 1.13, not the physical keyboard.** The public
`0x0c45:0x8009` image in
[fpb/ajazz-ak820-pro](https://github.com/fpb/ajazz-ak820-pro) is not encrypted.
Its effect code was run in a small emulator in December 2026 and the LED values
were recorded. `src/lighting/__tests__/fixtures/effect-frames.json` keeps some of
those frames, and the model is tested against them. Versions 1.14, 1.16 and 1.20
also exist and were not examined. Neither the firmware nor the emulator is in
this repository.

Common to all effects:

- The LEDs form a grid of 6 rows. Effects follow this grid, not the key widths.
- Brightness levels 0–5 are 0, 48, 96, 168, 200 and 255 out of 255. Level 0 is
  dark.
- An effect advances in steps. Speed levels 0–5 multiply its step length by 2.55,
  1.85, 1.5, 1, 0.75 and 0.4, so 0 is a usable slowest speed and 5 is the fastest.
- A light left behind by a moving point fades out in 382 ms at any speed.
- Directions 0 and 3 act alike (right, down), as do 1 and 2 (left, up).

Step lengths below are for speed 3 and **assume a 48 MHz clock**. If the clock
differs, every time is wrong by the same factor.

| ID | Effect | Step (ms) | One colour | Multicolour, where the drawing differs |
|---|---|---|---|---|
| 1 | Static | – | All keys lit | Fixed rainbow, blue in the centre to red at the edges |
| 2 | Single Key On | 20 | The pressed key lights, then fades | |
| 3 | Single Key Off | 20 | The pressed key goes dark, then returns | |
| 4 | Glittering | 37.5 | Keys fade up and down at random | |
| 5 | Falling | 87.5 | Points drop one row per step with a fading trail | |
| 6 | Colourful | 12.5 | – | Moving colour stripes, alternate rows offset, always bright |
| 7 | Breath | 30 | The board fades to fully dark and back in 128 steps | A new colour each breath |
| 8 | Spectrum Cycle | 25 | – | The whole board is one changing colour |
| 9 | Outward | 12.5 | Rings leave the centre | Moving rainbow, no dark parts, 10 ms |
| 10 | Scrolling | 12.5 | A wave moves by row | Moving rainbow, no dark parts |
| 11 | Rolling | 10 | A wave moves by column | Moving rainbow, no dark parts |
| 12 | Rotating | 10 | A wave turns around the centre | Moving rainbow, no dark parts |
| 13 | Explode | 18.5 | Light spreads left and right along the pressed row only | |
| 14 | Launch | 50 | Two full-height bars move apart from the pressed column | |
| 15 | Ripples | 30 | A diamond spreads from the pressed key | |
| 16 | Flowing | 25 | One light runs along each row in turn | |
| 17 | Pulsating | 50 | Rings start in turn from the bottom and top edges, 7 steps apart | |
| 18 | Tilt | 75 | Repeating diagonal streaks | |
| 19 | Shuttle | 43.5 | Alternate rows run in opposite directions | Moving rainbows, no dark parts, 10 ms |

Direction details:

- Rotating (one colour), Flowing and Tilt reset the direction the first time
  they are selected and obey it when the same settings arrive again. The app
  sends every preset twice, so its direction choice takes effect.
- Multicolour Rotating and multicolour Outward ignore direction.
- One-colour Outward (direction 1 moves inwards) and Shuttle obey direction,
  although the app offers no control for either and sends 0.

Known limits of the preview:

- Glittering and mixed colours are random on the keyboard, so only their
  character matches. The preview uses 16 of the firmware's mixed colours.
- Tilt to the left can be about one step out on some rows, and multicolour
  Rotating can differ slightly in colour.
- Whether Single Key On and Off wait for the key's release was not established.
  The preview starts the fade at the press.

## Experimental per-key RGB

Per-key RGB uses the AK820 Pro's normal 64-byte feature interface. OEM-driver
captures show `0x04 0x20` setup, eight table reports, and `0x04 0x02` commit.
The first six table reports contain the 81 records `[device key ID, red, green,
blue]`; the final two are zero padding. Device IDs follow the captured OEM
table rather than the editor's sparse preview IDs.

Only writing is implemented. Reading and automatic restore remain disabled
until equivalent AK820 Pro captures establish those transactions. The firmware
resumes its stored preset after a single table. The app uses a deadline-based
100 ms start-to-start refresh, leaving margin below the OEM driver's observed
approximately 130 ms retransmission cadence without adding transfer time to the
refresh period. Streaming stops when the user leaves the Per-key panel,
presses Stop, or the keyboard disconnects; a reconnect does not restart it.

## Sleep

Sleep uses START, SLEEP_PREAMBLE (`0x04 0x17 0x01`), then an unnumbered data
packet. Byte 8 selects Never (`0`), 1 minute (`1`), 5 minutes (`2`), or
30 minutes (`3`). Do not read a feature acknowledgement after the data packet.

## UI and validation

The Lighting workspace contains normal effect and per-key controls. Hardware
validation lives in the separate Testing workspace, which is hidden unless
`VITE_SHOW_HARDWARE_TESTING=true`.

The virtual keyboard draws each effect from the model described in
[How the keyboard draws effects](#how-the-keyboard-draws-effects). The UI still
labels it approximate. `animationId` only selects the small icon in the effect
picker. The Testing
workspace stores manual observations locally, applies the next untested effect automatically,
can reapply the selected effect, and exports a text report. Reapplication counts
are persisted per effect and included in the report. Changing the preset
transport increments the storage version so results from incompatible
implementations are not mixed.

## Lessons retained

- A successful HID acknowledgement does not prove visible lighting.
- Keep preset and experimental custom-RGB transports separate.
- Do not expose level 6 for presets; the hardware feature packet supports 0–5.
- Keep protocol identity neutral; human names and previews are firmware-specific
  observations rather than packet semantics.
- Serialize every operation that shares a HID endpoint.

## Remaining hardware checks

Open protocol questions found in code review (none can be settled without the
keyboard):

- The manual advertises **six** brightness and speed levels, but the UI offers
  1–5. Firmware 1.13 has a slower speed 0 and a dark brightness 0. Confirm both
  before offering them.
- Time sync reads a feature acknowledgement after TIME and SAVE only, while
  both references read after every SET. It works on hardware, but confirm the
  clock still sets reliably when the keyboard is busy.
- Live per-key RGB commits each table with `04 02` (the SAVE command) about ten
  times a second, as the OEM driver does. Confirm it does not write flash.
- Uploads of up to 255 frames (about 8 MB) are allowed by the header; confirm
  the AK820 Pro's flash accepts the largest upload.

- Run the [manual test plan](../manual-test.md) sections 1 and 3–5 on the
  five-report transaction: connection with reload and replug, the canaries, all
  20 effects including Off, and all four directions.
- Compare the preview with the keyboard and time Breath, as in section 5 of the
  manual test plan. This settles the 48 MHz assumption and whether the
  keyboard's firmware draws like 1.13.
- Confirm persistence across reconnect and power cycle.
- Confirm sleep timing and wake behavior.
- Validate per-key mapping and restore on `0x8009`, including ANSI/ISO differences.

See the [manual test plan](../manual-test.md) for the short procedure.
