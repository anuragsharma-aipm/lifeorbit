# Design system

The visual idea is an orrery: a quiet instrument for seeing where things are. Orbits are used where they carry
meaning (the wheel, progress rings) and nowhere else.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `bg` | `#F8F7F4` Soft Ivory | `#0B1220` Midnight Navy | Page |
| `surface` | `#FFFFFF` | `#121B2E` | Cards |
| `ink` | `#0B1220` | `#EEF0F6` | Text |
| `muted` | `#5A6275` | `#A3ACC0` | Secondary text |
| `primary` | `#4F46E5` Royal Indigo | `#8F8AF8` | Actions, current state |
| `violet` | `#8B5CF6` | `#A78BFA` | Desired state |
| `good` | `#0E8F66` | `#34D399` | Where you want to be |
| `gold` | `#9A7411` | `#E0BE55` | Wants attention |

The brief's emerald and gold are darkened for text on ivory so that they reach 4.5:1.

- **Type.** Tiro Devanagari Hindi for major headings, because one typeface was drawn for both Latin and
  Devanagari. Manrope and Noto Sans Devanagari for the interface. All fonts are self-hosted.
- **Colour has a job.** In the wheel, colour shows the distance between current and desired state, not the
  identity of a life area. Red is reserved for destructive actions, so no life area ever looks like an error.
- **Motion.** 200 to 600 ms ease-out, only on state change, and off when reduced motion is requested.
- **Touch.** Targets are at least 44 px on touch layouts. Every drag has a button equivalent.
- **Charts.** One axis, a table view for each, and text never relies on colour alone.
- **Voice.** Plain, warm and specific. "Not recorded" instead of "missed". No exclamation marks.
