# AK820 Pro manual test plan

Use the original AK820 Pro in wired USB-C mode (`0x0c45:0x8009`) with a current
Chromium browser. Do not test through Bluetooth or the 2.4 GHz receiver.

## 1. Connection and time

1. Connect the keyboard from the Device workspace.
2. Confirm the UI reports **Keyboard connected**.
3. Click **Sync now** and check the TFT clock.
4. Reload the page, then unplug and replug the cable.

Pass: connection succeeds, the clock updates without a disconnect or transfer
error, and the app reconnects by itself after the reload and the replug.

## 2. TFT images

1. Upload a square PNG.
2. Upload a wide PNG and confirm the whole image remains visible with padding.
3. Upload a short animated GIF or WebP.
4. Clear the images, add two different images one at a time, and send them.
5. During a second animation upload, disconnect the cable and confirm the app
   reports failure and can reconnect.

Pass: static images match the preview, animation timing is reasonable,
images added one at a time play in the order they were added, and the app
recovers after interruption. Transparent padding should appear black.

## 3. Preset lighting canaries

In Lighting, test each of these three times before running the full sweep:

1. Off
2. Static, red, brightness 5
3. Spectrum Cycle
4. Glittering

Pass: every canary works three consecutive times. Stop here if one fails; a
full sweep would add noise rather than isolate the transport problem.

## 4. All preset effects

1. Open the **Testing** workspace. If it is hidden, set
   `VITE_SHOW_HARDWARE_TESTING=true` and restart or rebuild.
2. Select **Apply to keyboard** to send the current effect. Observe the
   physical keyboard for at least one second.
3. Record the visible motion, palette behavior, and whether color, speed, and
   direction controls visibly change it. For reactive-looking effects, press
   several physical keys.
4. Compare the observation with the displayed frontend name and virtual preview,
   then record Works, Wrong effect, or No lighting. Use the note to describe the
   observed effect when the name or preview is wrong. An explicit application error is
   shown on screen and should be resolved before recording a physical result.
5. If the effect retains the previous state or needs another application, click
   **Reattempt RGB**. Each click reapplies the selected mode and adds its
   reapplication count to the saved/exported result.
6. Saving a result automatically applies the next untested effect. Continue
   until all 20 are recorded, then copy the full report.

Pass: every protocol effect ID has a physical result and enough detail to correct
its presentation metadata. An accepted command alone is not a pass.

## 5. Direction and preview

1. Apply Scrolling with Up, then Down.
2. Apply Rolling, then Rotating in one colour, each with Left, then Right.
3. Apply Breath at speed 3 and time ten fades, from dark to dark.
4. Apply Falling, Spectrum Cycle, Flowing, Explode, Launch and Shuttle in turn at
   speed 3. Compare each with the preview. For Explode and Launch, press the same
   key on the keyboard and on the preview.

Pass: movement matches each label, ten fades take about 38 seconds, and each
effect has the shape, direction and pace of its preview. Record any that does not
before changing the mapping or the preview. If ten fades take another time, all
preview times are wrong by the same factor.

## 6. Sleep

1. Apply a one-minute lighting timeout.
2. Leave the keyboard untouched.

Pass: lighting turns off after approximately one minute and wakes normally.

## 7. Experimental per-key RGB

Connect the AK820 Pro in wired mode before continuing.

1. Select a known built-in lighting effect so it can be restored manually.
2. Paint only Esc red and apply.
3. Repeat with Q, Space, arrows, Delete, Home, Page Up,
   and Page Down.
4. Test Fill all and Clear all.
5. Restore the original built-in effect manually.
6. Reload and power-cycle to record persistence.

Pass: visual keys map to physical LEDs, editing causes no traffic before Apply,
the custom layout remains active while the Per-key panel is open, and leaving
the panel restores the firmware's previous lighting mode.

## 8. Shared-operation safety

1. Start a large animation upload.
2. Confirm time, lighting, sleep, and connection actions are disabled.
3. Repeat while disconnecting the keyboard.

Pass: operations never overlap, the active operation clears after failure, and
reconnection works.

## 9. Layout

With the keyboard unplugged, open every workspace at 320, 390, 768, 1024 and
1440 px wide, and at 200% zoom.

1. Confirm the header shows the tabs and the connection text, with the tabs in
   a bar at the bottom of the screen at 620 px and below.
2. In Chrome or Edge, scroll Lighting in both modes and confirm Apply stays
   visible while the controls scroll. At 620 px and below, confirm the effect
   preview stays visible too.
3. Confirm lighting sleep sits under the keyboard above 1024 px, and after the
   effect controls otherwise. Confirm the connection and time cards sit side by
   side only above 1024 px, with the last-sent card below them.
4. Tab through every control, and open the effect list near the bottom of the
   screen.
5. On a touch screen at 620 px or below, open Per-key, choose Left and then
   Right, and drag a finger across several keys. Confirm each one is painted and
   the page does not scroll.
6. After a failed Apply, in a short window (1280 x 600 and 320 x 640), tab
   forwards and backwards through every control again. To make Apply fail,
   connect the keyboard and unplug it while the transfer runs, or use a browser
   stub; skip this step if you cannot.

7. At 320 px, open Keys. On both the Base and Fn layers, select a key, choose
   Keyboard key so that the modifier grid is open, and confirm nothing scrolls
   sideways. Do this again with the Testing tab shown, which makes five tabs
   (`VITE_SHOW_HARDWARE_TESTING=true`).

Pass: the page never scrolls sideways, nothing sticky covers a focused control,
and the effect list appears above the Apply bar.

With the keyboard connected, apply one effect, a sleep timeout, a per-key
layout (then Stop), one image and a clock sync.

Pass: each result appears next to its button, and the Device workspace lists
what was sent, also after a reload.

## 10. Experimental key remapping

This is the release gate: key remapping must not reach `main` until it passes. A
person does it, never an agent. Keep a mouse and a second keyboard ready. Each
Apply or Reset replaces a whole layer, and remaps made in other software are
lost. Note the status of any refusal the app reports. If a reset fails, try
holding Fn+Space for 3–5 seconds (the factory reset in the manual; its effect on
remaps is unknown).

1. Base layer: remap Caps Lock to Left Ctrl, apply, and check that neighbouring
   keys are unchanged.
2. Replug the keyboard and record whether the remap persists.
3. Reset the layer and check that Caps Lock works normally. Stop here if it does
   not.
4. Try one disabled key, key with modifier, media key, mouse button and wheel
   action.
5. Try Esc, Del, Home, PgDn, Right Ctrl and the arrows.
6. Remap and reset one Fn-layer key, and check that the factory Fn shortcuts
   still work.
7. Check that lighting, clock and screen still work.

## 11. Experimental colour read

A person does this, never an agent. It ends with the save command, so it is not
purely a read. Start the app with `VITE_SHOW_HARDWARE_TESTING=true`.

1. On Lighting, apply Static in red. On Testing, choose Read colours, then copy
   and keep the replies.
2. Apply Static in blue, read again and compare. Replies that change suggest the
   current colours. Replies that stay the same suggest a saved table, or nothing
   useful.
3. Check that typing, lighting and the display still work. Replug the keyboard
   and check again.

Record the replies in `protocol-notes.md`, including a refusal or no reply.

## Known boundary

Preset lighting uses the AK820 Pro feature-report transaction. Per-key RGB is a
separate experimental protocol. TFT framing still combines AK820 Pro-specific
and closely related AKS075 evidence; alternatives are preserved in
[`protocol-notes.md`](protocol-notes.md) if physical display tests fail.
Key remapping rests on decompilations of the vendor driver, not on a capture or
a hardware result, until section 10 passes.
