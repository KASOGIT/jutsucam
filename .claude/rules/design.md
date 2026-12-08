---
paths:
  - "src/popup/**"
  - "src/styles/**"
---
# Design lock

Direction: **Sharingan dark**. Near-black surfaces with one glowing red accent, echoing the red-eye moment of the effect. Technical, cinematic, quiet until the action.

## Tokens (`src/styles/tokens.css`)

| Token | Value | Role |
|---|---|---|
| `--color-surface` | #0E0E10 | page background |
| `--color-raised` | #18181C | panels, preview frame |
| `--color-line` | #2A2A30 | borders |
| `--color-text` | #ECE8E4 | body text |
| `--color-muted` | #8A857F | secondary text |
| `--color-accent` | #E5322D | primary action, countdown ring, focus ring |
| `--color-accent-hover` | #FF4A44 | primary hover |
| `--color-on-accent` | #0E0E10 | text on the accent |
| `--color-error` | #FF6B66 | error text |
| `--color-success` | #4CC38A | success text |
| `--glow-accent` | 0 0 12px rgba(229, 50, 45, 0.55) | accent glow (focus, countdown) |
| `--font-display` | "Space Grotesk", system-ui, sans-serif | titles, countdown digit |
| `--font-body` | system-ui, sans-serif | body |
| `--text-sm` / `--text-md` / `--text-lg` / `--text-xl` | 12px / 14px / 18px / 40px | type scale |
| `--space-1` .. `--space-5` | 4 / 8 / 12 / 20 / 32px | spacing scale |
| `--radius` | 6px | every rounded corner |
| `--motion` | 160ms ease-out | transitions |

Space Grotesk ships with the extension (`fonts/SpaceGrotesk.ttf`, OFL, fetched with a checksum by `scripts/fetch-models.mjs`).

## Do
- Reuse these tokens; adding one is a design change: ask first.
- One accent element per screen: the primary action or the countdown, never both glowing at once.
- Hierarchy from scale and contrast: display font only for the title and the countdown digit.

## Do not
- No literal colors, fonts, spacing or radii outside `tokens.css`.
- No gradients, no shadows other than `--glow-accent`, no emoji as icons.
