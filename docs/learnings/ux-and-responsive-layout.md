# UX and responsive layout

[Learning index](README.md)

## Information architecture

The app separates five tasks:

- Lighting: preset and per-key configuration
- Keys: experimental remapping of the base and Fn layers
- Display: TFT image and animation upload
- Device: connection and time sync
- Testing: optional physical effect validation

Only the active workspace is rendered. One compact sticky header holds the
brand, the tabs and the connection status, which links to recovery controls.
There is no visible page title; each workspace keeps an `h2` for screen
readers. The Testing workspace is hidden by
default and can be shown with `VITE_SHOW_HARDWARE_TESTING=true`. Opening a
workspace must never write to the keyboard; every write follows a click.

## Keys workspace

It shares the Lighting layout and virtual keyboard. Remapped keys have a dot and
appear in a text list, and locked keys have a dashed border. Its state is held
above the workspaces, so drafts and the outcome of a transfer survive a visit to
another one.

## Lighting workspace

Preset and per-key editing share one persistent virtual keyboard. Switching
modes changes controls and key interaction without remounting the keyboard,
losing the per-key draft, or shifting the page.

Above 1024 px the keyboard and lighting sleep sit beside the inspector;
narrower, they stack, with sleep after the effect controls. The Apply button
with its hint and result (and the per-key Apply/Stop button with its result) is
sticky at the bottom of the screen while its controls are in view. In a browser
without WebHID it is not sticky, because nothing can be applied there. A sticky
element in a grid can be held inside its own row, so its parent is a flex
container.

The effect picker shows human-facing names and small visual signatures from a
presentation catalogue keyed by immutable protocol IDs. Names, descriptions,
control capabilities, and virtual-keyboard animations can be corrected from
physical observations without changing the ID sent to the keyboard. The preview
is explicitly approximate; Apply is the only preset hardware write.

## Testing workspace

Hardware validation is kept out of normal configuration. After the first Apply,
each Works, Wrong effect, or No lighting result is saved and the next untested
mode is applied automatically, making the primary loop one click per mode.
Connection errors stop the sequence; a note is required before recording Wrong
effect so diagnostic identity is not lost. Progress remains visible, and the
plain-text report stays collapsed until needed. Reactive modes remind the user
to press physical keys.

## Feedback and safety

- One dominant Apply action per task.
- Device operations share a global lock.
- Controls disable while an operation is active.
- Status messages use explicit live regions.
- Preview changes are distinguished from settings already applied.
- Destructive or experimental writes require clear context and recovery paths.

## Responsive behavior

Desktop layouts keep preview and controls together without exceeding the
content width, and the Device cards sit side by side above 1024 px. Narrow
layouts stack panels, keep controls full-width, and avoid horizontal overflow.
The virtual keyboard scales to the available width and never scrolls.

At 620 px and below:

- The header is one row, and the tabs form a bar at the bottom of the screen.
  Apply sticks just above that bar.
- The whole keyboard fits the screen. The per-key and Keys editors can enlarge
  its left or right half; the arrow keys switch halves when focus crosses the middle.
- The effect preview stays below the header while its controls scroll, if the
  screen is at least 600 px high.
- Lighting sleep and the live-lighting explanation start closed, and
  introductory text is hidden.

A backdrop filter on the header would hold the fixed tab bar inside it, so the
narrow header is opaque. Touch pointers stay captured by the key they start on,
so the per-key editor releases the capture to let a drag paint other keys.

The connection text is shown at every width. Scroll padding keeps a focused control clear of the header and the
sticky Apply bar. Touch targets are at least 44 px high.

## Accessibility

- Native buttons, labels, fieldsets, ranges, and selects are preferred.
- Every icon-only or visual control has an accessible name.
- Focus indicators remain visible.
- Color is never the only state indicator.
- Decorative preview keys are removed from tab order; editable per-key controls
  become keyboard accessible.
- Reduced-motion preferences disable nonessential animations.

## Regression checks

- Only one virtual keyboard is mounted across Lighting modes.
- Switching workspaces reveals one task at a time.
- The Testing workspace can be both shown and hidden.
- At 390 px width, no element expands the document horizontally.
- Applied, busy, error, and disconnected states remain readable.

See [Validation](validation.md) for the automated and physical boundary.

## Stylesheet layering

`src/index.css` imports ordered files from `src/styles/`; later passes refine
earlier ones, so the import order is part of the design. Declarations fully
overridden by a later rule with the same selector and media context were
removed, which was verified by comparing every element's computed style across
all workspaces, widths, and colour schemes before and after.

Write `-webkit-backdrop-filter` **before** `backdrop-filter`. When the unprefixed
property came first, the production CSS minifier kept only the prefixed one,
which Chrome ignores, so the header and navigation silently lost their blur in
deployed builds.
