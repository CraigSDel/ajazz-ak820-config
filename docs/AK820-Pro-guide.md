# Ajazz AK820 Pro: lighting effects and controls

How sure each part is:

- **Manual:** read from the official Ajazz PDF manual.
- **Code:** read from AK820 Pro Modder, an open-source project based on Ajazz's web driver.
- **Firmware:** recorded by running the stock firmware, version 1.13, in an emulator. Other versions may differ, and this has not been compared with a real keyboard yet. [Lighting and sleep](learnings/lighting.md#how-the-keyboard-draws-effects) has the details.
- **Inferred:** worked out from names only.

## Lighting effects

The manual advertises 20 effects but shows 19 names. The code lists the same number plus "Off", which is probably the 20th.

IDs, English names and directions come from the code. On-screen names come from the manual. The pairing of Chinese and English names is inferred. What each effect looks like comes from the firmware.

### Always-on effects

| ID | Effect | On screen | Direction setting | What it looks like (firmware) |
|---|---|---|---|---|
| `0x01` | Static | 静态恒亮 | None | All keys lit steadily; in multicolour, a fixed rainbow from blue in the centre to red at the edges |
| `0x04` | Glittering | 繁星点点 | None | Keys fade up and down at random |
| `0x05` | Falling | 漫天飞雪 | None | Points of light drop row by row with fading trails |
| `0x06` | Colourful | 百花争艳 | None | Colour stripes move across the board, with alternate rows offset |
| `0x07` | Breath | 动态呼吸 | None | Whole board fades to dark and back |
| `0x08` | Spectrum | 光谱循环 | None | Whole board is one colour, which keeps changing |
| `0x09` | Outward | 彩泉涌动 | None | Rings travel out from the centre |
| `0x0A` | Scrolling | 多彩纵横 | Up / down | A smooth wave moves between the top and bottom rows |
| `0x0B` | Rolling | 随波逐流 | Left / right | A smooth wave moves sideways |
| `0x0C` | Rotating | 峰回路转 | None | A wave turns around the centre |
| `0x10` | Flowing | 川流不息 | Left / right | One light with a trail runs along a row, then the next row |
| `0x11` | Pulsating | 重峦叠嶂 | None | Rings spread in turn from the bottom and top edges |
| `0x12` | Tilt | 斜风细雨 | Left / right | Repeating diagonal streaks |
| `0x13` | Shuttle | 来回穿梭 | None | Alternate rows run in opposite directions |

### Effects that react to typing (firmware)

| ID | Effect | On screen | Direction setting | What it looks like (firmware) |
|---|---|---|---|---|
| `0x02` | Single On | 单点亮 | None | Pressed key lights up, then fades |
| `0x03` | Single Off | 单熄灭 | None | Pressed key goes dark, then returns |
| `0x0D` | Explode | 一触即发 | None | Light spreads left and right along the pressed row |
| `0x0E` | Launch | 一石二鸟 | None | Two full-height bars move apart from the pressed column |
| `0x0F` | Ripples | 涟漪扩散 | None | A diamond-shaped ring spreads from the pressed key |

### Other modes

| ID | Mode | What it does |
|---|---|---|
| `0x00` | Off | Backlight off |
| `0x80` | Custom | Shows a colour set for each key by software |

### How the effects work (code)

- Software sends only the effect number, colours, colour mode, brightness, speed and direction. The keyboard draws the animation itself.
- Effects can run in one chosen colour or in a multicolour mode. In multicolour, Outward, Scrolling, Rolling, Rotating and Shuttle become a moving rainbow with no dark parts (firmware).
- On some versions of the keyboard, Static is Breath with the speed set to zero.

## Lighting controls (manual)

| Keys | Action |
|---|---|
| FN + \\ | Next effect |
| FN + ↑ / ↓ | Brightness up / down, six levels; the lowest turns the backlight off |
| FN + = / - | Speed up / down, six levels |
| FN + ← | Switch direction, where the effect supports it |
| FN + → | Next colour: RGB, red, orange, yellow, green, cyan, blue, purple, white |
| FN + X | Backlight on / off |
| FN + Space (hold 3–5 seconds) | Factory reset; also clears recorded lighting |

The backlight flashes three times when you reach maximum brightness or either speed limit, and when a reset completes.

## Custom lighting (manual)

There are three slots, all white by default.

| Keys | Preset | Lit keys |
|---|---|---|
| FN + 1 | FPS | W A S D and arrows |
| FN + 2 | LOL | Q W E R D G F B V, left Ctrl, left Alt, Tab, Space, 1–6, Esc |
| FN + 3 | Office | A–Z, `[ ] ; ' . , /` and arrows |

To change a slot:

1. Select it with FN + 1, 2 or 3.
2. Press FN + ~ to start recording.
3. Press a key repeatedly to step through the 8 colours.
4. Press FN + ~ again to save.

## Knob (manual)

| Action | Result |
|---|---|
| Turn right | Volume up |
| Turn left | Volume down |
| Press | Mute |
| FN + knob | Open the settings menu on the screen |

## Screen (manual)

| Keys | Action |
|---|---|
| FN + Del | Switch between the animation and the main page |
| FN + Home | Screen on / off |

**Main page:** date, time, battery, Mac/Windows mode, connection (Bluetooth, 2.4G or USB), Win lock, Caps Lock and number-pad status.

**Battery colour:** green when full, yellow at 20–80%, red at 20%.

**Settings menu:** turn the knob to move and press it to confirm.

- Lighting effect
- Lighting colour
- Brightness, 0–100% in steps of 20%
- Speed, 0–100% in steps of 20%
- Screen language, Chinese or English

## Function keys (manual)

| Keys | Windows | Mac |
|---|---|---|
| FN + F1 | Media player | Screen brightness down |
| FN + F2 | Volume down | Screen brightness up |
| FN + F3 | Volume up | Mission Control |
| FN + F4 | Mute | Console |
| FN + F5 | Play / stop | Keyboard backlight down |
| FN + F6 | Previous track | Keyboard backlight up |
| FN + F7 | Play / pause | Previous track |
| FN + F8 | Next track | Play / pause |
| FN + F9 | Mail | Next track |
| FN + F10 | Browser | Mute |
| FN + F11 | My Computer | Volume down |
| FN + F12 | Calculator | Volume up |

| Keys | Action |
|---|---|
| FN + PgUp | Print Screen |
| FN + PgDn | Pause |
| FN + Win | Lock / unlock the Win key |

## Not covered

Bluetooth and 2.4G pairing, charging and switch replacement are in the manual but not in this guide.

## Sources

- [AK820 Pro manual (PDF)](https://ajazzstore.com/cdn/shop/files/AK820_PRO_manual.pdf?v=12999892779057840978)
- [AK820 Pro Modder source code](https://github.com/wsclx/ak820pro-modder)
- [Stock firmware 1.13](https://github.com/fpb/ajazz-ak820-pro)
- [Ajazz web driver](https://ajazz.driveall.cn/#/): its own code could not be read directly
