# AJAZZ AK820 Pro Web Configurator

Configure the lighting and 128 × 128 TFT display on an AJAZZ AK820 Pro from a
Chromium browser. Nothing needs to be installed: the app communicates directly
with the keyboard over USB using WebHID.

**[Open the configurator](https://ajazz-ak820.github.io/)**

> [!WARNING]
> This is an independent, community-built project based on a reverse-engineered
> protocol. It is not affiliated with or endorsed by AJAZZ. Commands are sent
> directly to your keyboard, so use a stable wired connection and do not unplug
> or switch modes while an operation is running. Firmware differences may cause
> a failed transfer, lost settings, or require a keyboard reset. The software is
> provided without warranty; keep a recovery method for your keyboard revision.

## Before you start

This configurator has been hardware-tested with the original **AJAZZ AK820 Pro
with the 128 × 128 TFT display**.

| Requirement | Supported |
| --- | --- |
| Keyboard | Original AK820 Pro TFT (`VID 0x0c45`, `PID 0x8009`) |
| Connection | USB-C cable with the keyboard in wired mode |
| Browser | Chrome, Edge, Opera, or Arc (Chromium 94+) |
| Operating system | Windows, macOS, or Linux |

Phones, Safari and Firefox can view the site but cannot connect a keyboard,
because they do not support WebHID. Bluetooth and the 2.4 GHz receiver do not
expose the configuration interface. Other AK820 variants—including Max, HE,
V2, and Sonix-based models—are not supported.

## Use the configurator

1. Connect the keyboard with a **data-capable USB-C cable**.
2. Set the keyboard's mode switch to **wired**.
3. Open the [web configurator](https://ajazz-ak820.github.io/)
   in Chrome or Edge.
4. Select **Device → Connect keyboard**, then choose the keyboard in the browser
   prompt. Grant access to both vendor HID interfaces if prompted. After that,
   the app reconnects by itself after a reload or replug.
5. Choose a workspace:

   - **Lighting** changes effects, colour, brightness, speed, direction, and the
     lighting sleep timer.
   - **Keys** remaps the base and Fn layers (experimental). Each send replaces a
     whole layer.
   - **Display** uploads a static image, animated image, or ordered image
     sequence to the TFT screen.
   - **Device** manages the USB connection and synchronises the TFT clock. By
     default the clock is synced automatically each time the keyboard connects.

Changes are written directly to the keyboard. There is no account, cloud
service, or AJAZZ desktop driver involved.

## What works

- Synchronise the TFT clock with the computer's system time, automatically on
  connect or on demand.
- Upload PNG, JPEG, WebP, animated GIF, and animated WebP images, by choosing or
  dropping files. Images can be previewed before a keyboard is connected, and an
  upload can be cancelled before the keyboard saves it.
- Upload ordered multi-image sequences. Images can be added in several steps, and
  cleared to start again.
- Configure preset RGB effects, colour, brightness, speed, rainbow mode, and
  direction.
- Preview lighting effects on an approximate keyboard layout.
- Set the lighting sleep timeout.
- See what this browser last sent, on the Device workspace: lighting, sleep, key
  layers, the display image and per-key colours. The keyboard cannot report its
  current settings, so the app labels them **Last sent** rather than claiming
  they are what the keyboard is using.
- Paint live per-key RGB colours with fill and clear tools (experimental).
- Remap keys on the base and Fn layers to another key, a media or mouse action,
  or nothing, and reset a layer to factory defaults (experimental, ANSI layout).
  It has not been confirmed on a keyboard. Sending replaces the whole layer, and
  remaps made in other software cannot be read back or recovered.

Macro recording is not implemented because its device protocol and a safe
restoration path have not yet been confirmed.

### Image limits

| Input | Limit |
| --- | --- |
| Static PNG, JPEG, or WebP | 10 MB |
| Animated GIF or WebP | 20 MB, 2048 × 2048 px, 255 frames |
| One multi-file selection | 50 MB and 255 files total |
| Keyboard display | 128 × 128 px, RGB565 colour |

Images are scaled to fit without cropping. Opaque images use a detected
dominant colour for padding; images with transparency use black because the
display format has no alpha channel. Stills and animation frames share one
supersampling resizer, and ordered dithering hides most banding when colours
are reduced to RGB565. Animations keep one border colour for every frame.

The display stores each frame's delay in 2 ms units up to 510 ms. Longer frames
are repeated to keep their timing, and the app says so before uploading. GIF
delays of 10 ms or less play at 100 ms, as they do in browsers.

Animated GIF and WebP files are decoded by the browser's WebCodecs
`ImageDecoder`, which composites every frame, so the app ships no GIF decoder.
Size, dimension, and frame-count limits are checked from the file header before
anything is decoded.

The bundled presets are 128 × 128 WebP files, so they need no scaling and load
only when the Display workspace opens. Sunset, Orbit, and Aurora are original
artwork created by [`scripts/generate-presets.mjs`](scripts/generate-presets.mjs).
Java Duke is the Java mascot, released under the BSD license.

### Experimental per-key lighting

Custom RGB uses a write-only feature-report transaction recovered from OEM
driver captures. The keyboard firmware returns to its stored preset unless the
custom table is continuously streamed, so live RGB runs only while the per-key
panel is open and the tab is in the foreground (browsers slow timers in
background tabs). It stops if the keyboard disconnects and does not restart on
reconnect. Refreshes are scheduled start-to-start so USB transfer time does
not create a visible gap. The app cannot read or restore a previous custom
layout.

The hidden Testing workspace has an experimental button that asks the keyboard
for its per-key colours and shows the raw replies. No keyboard has been confirmed
to answer it.

## Troubleshooting

### The keyboard is missing from the device picker

- Confirm that the cable supports data, not charging only.
- Put the keyboard in wired mode and disconnect the 2.4 GHz receiver.
- Unplug and reconnect the USB cable, then select **Connect keyboard** again.
- Verify that the device identity is `0x0c45:0x8009`.

### The app says that this browser cannot connect

Use a Chromium browser on a computer, and open the app over HTTPS or `localhost`.
WebHID is not available on phones or in Safari or Firefox, and does not work in
an insecure browser context.

### The keyboard stops responding

Press a key to wake it, then retry. After a disconnection the app reconnects a
known keyboard by itself; otherwise select **Connect keyboard** in the Device
workspace. If it keeps dropping, connect it directly rather than through a USB
hub. Unplug the keyboard only after the current operation has finished.

### The browser could not open the keyboard

Close other keyboard software and other tabs that use it, then try again.

### Linux reports access denied

The browser may not have permission to open the keyboard's HID interfaces. Add
an appropriate `udev` rule for vendor ID `0c45` and product ID `8009`, then
restart the browser. The exact rule location and group vary by distribution.

### Revoke browser access

Chrome remembers WebHID permission until it is revoked. Remove it from
`chrome://settings/content/hid` (or the equivalent HID settings page in your
Chromium browser).

When reporting a hardware problem, include your OS, browser version, exact
keyboard model, connection mode, USB vendor/product IDs, firmware version if
known, the operation attempted, and the complete error message.

## Local development

Prerequisites: Node.js 22 (or a compatible current release) and npm.

```bash
git clone https://github.com/ajazz-ak820/ajazz-ak820.github.io.git
cd ajazz-ak820.github.io
npm ci
npm run dev
```

Open <http://localhost:5173/ajazz-ak820-config/>. The app has no backend and the
AJAZZ desktop driver is not required.

`.npmrc` stops packages from running scripts when they are installed. The tests
need one exception, `canvas`, which downloads a prebuilt binary. Run this after
each `npm ci`, before you run the tests:

```bash
npm rebuild canvas --ignore-scripts=false
```

### Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run test` | Run unit and component tests once |
| `npm run test:coverage` | Run tests and enforce coverage thresholds |
| `npm run test:watch` | Re-run tests while files change |
| `npm run lint` | Check `src/` with Biome |
| `npm run format` | Format `src/` with Biome |
| `npm run format:check` | Check the formatting of `src/` without changing it |
| `npm run build` | Type-check and create a production build |
| `npm run preview` | Preview the production build locally |

You can also run `./start.sh`; it installs locked dependencies when needed,
stops an older development server from this checkout, and starts on port 5173
without silently moving to another port. Set `APP_PORT` to choose a different
port, and pass additional arguments to Vite as usual, such as `./start.sh --host`.

The hardware Testing workspace is a contributor tool for validating lighting
effects on physical hardware, and it is hidden by default. To show it, copy
`.env.example` to `.env.local`, set the following value, and restart the dev
server:

```dotenv
VITE_SHOW_HARDWARE_TESTING=true
```

The Testing workspace only writes to the keyboard when you click **Apply to
keyboard** or record a result and continue.

To regenerate the bundled preset images, install libwebp (for `img2webp`) and
run `node scripts/generate-presets.mjs`. Regenerating changes their regression
hashes only if the drawing code changes.

## Project structure

```text
about/           Static page that describes the site to visitors and search engines
public/          Files served unchanged: icon, robots.txt and sitemap.xml
src/
├── device/      WebHID and mock device controllers
├── image/       Image decoding, resizing, and RGB565 conversion
├── keymap/      Last-sent storage for key layers
├── lighting/    Lighting effects, colours, keyboard layout, last-sent storage
├── protocol/    Pure byte-level command builders
├── styles/      Ordered stylesheet layers imported by index.css
├── ui/          Preact interface components
└── operations.ts  High-level device operations
```

Further documentation:

- [Feature status and research backlog](docs/features.md)
- [Research, responsive contract, and RGB verification gates](docs/research-and-quality.md)
- [Protocol notes](docs/protocol-notes.md)
- [Physical hardware test plan](docs/manual-test.md)
- [Reverse-engineering notes and lessons](docs/learnings/README.md)
- [Code quality plan, partly implemented](docs/code-quality-plan.md)

## Contributing

Bug reports, protocol findings, tests, and focused pull requests are welcome.
Before submitting code, run:

```bash
scripts/check.sh
```

It runs the tests with coverage, the linter, a format check, the production
build, and a search for unused exports and CSS custom properties. Full logs are
in `.run/checks/`.

Coverage includes all application TypeScript and TSX except test setup and the
browser entry point. CI enforces minimum coverage of **70% statements**, **60%
branches**, **70% functions**, and **70% lines**. Every workflow run shows the
measured totals in its GitHub Actions summary and provides a downloadable HTML
report for 14 days. Thresholds are regression guards, not targets: new behavior
should include focused tests for its important success, failure, and boundary
paths.

Protocol changes should include byte-level fixtures or tests and, when possible,
the corresponding non-destructive check from the
[hardware test plan](docs/manual-test.md). Do not release key remapping until it
passes section 10 of that plan, and do not expose macros until their packet
formats and safe restoration paths are verified on physical hardware.

## Security and privacy

Image processing and USB communication happen locally in the browser. The app
does not upload keyboard data or selected images to a server. Its production
bundle uses a restrictive Content Security Policy and allows no third-party
scripts, frames, forms, media, workers, or plugin content.

Because GitHub Pages does not support custom response headers, policies that
must be delivered as HTTP headers cannot all be enforced. In particular,
`frame-ancestors` is ignored when supplied through a `<meta>` element.

## Deployment

GitHub Actions tests, lints, and builds pull requests to `main`. Pushes to
`main` run the same checks and deploy to GitHub Pages. The base path comes from
the repository's Pages settings. For a first deployment, select **GitHub
Actions** as the source under **Settings → Pages**.

The canonical links, `robots.txt` and `sitemap.xml` contain the address of the
public site. Change them if the site moves.

## Credits

Protocol research builds on:

- [gohv/EPOMAKER-Ajazz-AK820-Pro](https://github.com/gohv/EPOMAKER-Ajazz-AK820-Pro)
  — AK820 Pro time synchronisation.
- [aar-rafi/aks075-linux](https://github.com/aar-rafi/aks075-linux) — image
  upload for a sibling keyboard.
- [TaxMachine/ajazz-keyboard-software-linux](https://github.com/TaxMachine/ajazz-keyboard-software-linux)
  — AK820 Pro cross-checks.
- [Beattrey/ajazz-ak820-config](https://github.com/Beattrey/ajazz-ak820-config)
  — reference implementation.
- [AJAZZ web application](https://ajazz.driveall.cn/) — supplementary AK820
  family metadata; it does not support this AK820 Pro.

## License

[MIT](LICENSE)
