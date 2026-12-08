---
name: Tråkk
description: Dark indoor-cycling cockpit, read from a TV at three metres; the seven power zones are its only colour.
colors:
  ground: "oklch(0.155 0.012 250)"
  surface: "oklch(0.19 0.014 250)"
  surface-raised: "oklch(0.235 0.016 250)"
  surface-high: "oklch(0.28 0.018 250)"
  hairline: "oklch(0.31 0.016 250)"
  hairline-strong: "oklch(0.42 0.02 250)"
  ink: "oklch(0.97 0.004 250)"
  ink-soft: "oklch(0.85 0.01 250)"
  ink-muted: "oklch(0.72 0.014 250)"
  zone-1-recovery: "oklch(0.56 0.012 250)"
  zone-2-endurance: "oklch(0.72 0.13 238)"
  zone-3-tempo: "oklch(0.79 0.16 152)"
  zone-4-threshold: "oklch(0.87 0.16 96)"
  zone-5-vo2max: "oklch(0.74 0.17 50)"
  zone-6-anaerobic: "oklch(0.58 0.2 22)"
  zone-7-neuromuscular: "oklch(0.66 0.19 330)"
  status-ok: "oklch(0.8 0.15 152)"
  status-warn: "oklch(0.86 0.15 90)"
  status-bad: "oklch(0.7 0.19 28)"
typography:
  numeral:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "min(54cqh, 46cqw)"
    fontWeight: 700
    lineHeight: 0.92
    letterSpacing: "-0.01em"
    fontFeature: "'tnum' 1"
    fontVariation: "'wdth' 78"
  wordmark:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.06em"
    fontVariation: "'wdth' 112"
  display:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "44px"
    fontWeight: 750
    lineHeight: 1.05
  headline:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 750
    lineHeight: 1.15
    letterSpacing: "0.01em"
    fontVariation: "'wdth' 104"
  title:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "0.01em"
  metric:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.1
    fontFeature: "'tnum' 1"
  body:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "'tnum' 1"
  label:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    letterSpacing: "0.14em"
rounded:
  none: "0"
  circle: "50%"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "40px"
  s7: "64px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 24px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.ink-soft}"
    textColor: "{colors.ground}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 24px"
    height: "48px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.none}"
    padding: "0 24px"
    height: "48px"
  button-danger:
    backgroundColor: "transparent"
    textColor: "{colors.status-bad}"
    rounded: "{rounded.none}"
    padding: "0 24px"
    height: "48px"
  icon-button:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.circle}"
    size: "40px"
  input:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "48px"
  choice-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.none}"
    padding: "8px 16px"
    height: "44px"
  device-chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.none}"
    padding: "0 12px"
    height: "36px"
  tag:
    backgroundColor: "transparent"
    textColor: "{colors.ink-soft}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 8px"
    height: "24px"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "24px"
  metric-tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.numeral}"
    rounded: "{rounded.none}"
---

# Design System: Tråkk

## Overview

**Creative North Star: "The Pit Wall Instrument"**

Tråkk is an instrument panel, not a dashboard. It is built for one situation above all: a rider on a trainer in a dim room, glancing at a TV two to three metres away for one second at a time, sweaty and at high heart rate. Everything follows from that read: a single dark theme, numerals that fill their tiles, hairline structure instead of decoration, and colour that is never ornamental. The grammar is motorsport telemetry (sharp edges, big condensed numbers, tracked uppercase labels); the identity is the seven Coggan power zones, which are the only chromatic family in the interface and always mean an intensity.

The desk screens (today, workouts, plan, history, settings) use the same materials at reading density: flat hairline panels on a near-black blue ground, white rectangular primary actions, zone-coloured workout profiles as the main imagery. The system refuses the light SaaS dashboard with rounded cards and one brand accent, and it refuses the game HUD over a 3D world; the optional landscape view sits behind the tiles as a muted blue-hour backdrop, never as the subject.

**Key Characteristics:**
- One dark theme, chosen from the use scene (TV in a dim room); no light mode.
- The seven zone colours are the only chromatic family and always encode power intensity.
- Zero radius everywhere; the only circles are icon buttons.
- One typeface, Saira variable, stretched by role: wide for the wordmark, condensed for numerals, tabular figures throughout.
- Flat surfaces, hairline borders, 2px gutters between tiles; depth comes from tone, not shadow.
- The zone stripe and the seven-segment zone ladder are the signature.

## Colors

A near-black blue neutral ramp plus seven zone hues; white ink does the work of an accent.

### Primary
- **Cockpit White** (ink): the action colour. Fills primary buttons, selected choices, toggled switches, the active nav underline, the on-target frame on the watt tile, the live power trace and the cursor on the ride profile. Because there is no brand hue, white is what "do this" and "this is now" look like.

### Secondary (zone family)
- **Recovery Slate** (zone-1-recovery): Z1, a deliberately desaturated grey-blue so easy spinning reads as "nothing happening".
- **Endurance Blue** (zone-2-endurance): Z2.
- **Tempo Green** (zone-3-tempo): Z3.
- **Threshold Yellow** (zone-4-threshold): Z4; the brightest zone, the one riders spend the most hard time in.
- **VO2 Orange** (zone-5-vo2max): Z5.
- **Anaerobic Red** (zone-6-anaerobic): Z6.
- **Neuromuscular Magenta** (zone-7-neuromuscular): Z7.

Zones colour workout profile segments, lap swatches, week-strip day bars, the ride zone ladder, the accent bar on top of ride tiles, and the zone stripe. Adjacent zones were checked for colour-vision-deficiency and normal-vision separation on the ground colour and pass. Their lightness is intentionally uneven (Z4 at 0.87, Z6 at 0.58): legibility of each hue on a dark TV was preferred over an even lightness band.

### Tertiary (status)
- **Status Green / Amber / Red** (status-ok, status-warn, status-bad): connection state dots, toasts, form errors, the reconnect warning, the danger button. They share hue neighbourhoods with Z3, Z4 and Z6 but are a separate functional set; they never appear as decoration.

### Neutral
- **Night Ground** (ground): page and ride-screen background; also input and choice fill, so fields read as cut into a panel.
- **Panel** (surface): panels, stat tiles, ride tiles (at 92 % over the landscape), dialogs, open plan weeks.
- **Raised** (surface-raised): hover and selected rows, icon buttons, ride-screen secondary buttons, toasts.
- **High** (surface-high): unlit zone-ladder segments, empty progress bars, switch track, phase bands.
- **Hairline** (hairline) and **Hairline Strong** (hairline-strong): 1px borders and dividers; the strong one for inputs, choices, tags and quiet buttons.
- **Ink Soft** (ink-soft) and **Ink Muted** (ink-muted): secondary text, then labels, units, axis text and the dashed FTP line.

### Named Rules
**The Zones Mean Watts Rule.** A zone colour appears only where it encodes a power intensity (a step, a lap, a day's dominant zone, the current zone). Nothing else gets a hue; if something needs emphasis it gets white.

**The One Theme Rule.** The dark theme is the product, chosen for a dim room and a TV. Do not add a light theme or tint the ground away from blue-black.

## Typography

**Display Font:** Saira variable (wght 100–900, wdth 50–125), self-hosted, with ui-sans-serif / system-ui fallback
**Body Font:** Saira (same file)
**Label/Mono Font:** Saira for labels; system monospace only inside inline code

**Character:** One technical sans whose width axis does the work a second typeface would: stretched wide it is a badge, condensed it is a timing screen. Tabular figures are on at the body level so every number column and countdown holds still.

### Hierarchy
- **Numeral** (700, condensed wdth 78, sized by the tile with container units, line-height 0.92): the live ride values. Watt uses min(54cqh, 46cqw), time min(60cqh, 38cqw), the others min(56cqh, 36cqw); units sit at 0.24em in Ink Muted at normal width.
- **Wordmark** (800, wide wdth 112, 22px, tracked 0.06em): "TRÅKK" in the header, with a 3px zone stripe beneath.
- **Display** (750, 44px, 1.05; 32px under 760px): today's session title.
- **Headline** (750, 34px, wdth 104): page titles.
- **Title** (700, 20px): panel and section headings.
- **Metric** (700, 28–30px, 1.1): desk metric and stat values; big single figures (FTP, weeks left) go to 56px at wdth 90.
- **Body** (400, 16px, 1.5): text, capped at 68–70ch for leads and prose.
- **Label** (700, 12px, tracked 0.14em, uppercase, Ink Muted): names the value directly beneath it on metric and stat tiles, and heads table columns. On the ride screen the same role is scaled to 2.1 viewport units and tracked 0.16em.

### Named Rules
**The Stretch By Role Rule.** Width encodes role: wide is identity, 100 % is reading, condensed (78–92 %) is a number or a ride-screen step name. Never set running text condensed.

**The Label Names A Value Rule.** Tracked uppercase is for labels that sit on a value (tile labels, column heads, day names in the week strip) and for interactive chrome (nav links, buttons, tags). It never floats above a heading as a kicker or eyebrow.

## Layout

The desk views sit in a 1360px max container with 24px side padding and a 64px sticky header (blurred ground at 92 %). The home layout is a two-column grid (about 1.65fr / 1fr, right column min 320px); the workout library is three columns (categories, list, sticky detail). Spacing steps through s1–s7 (4, 8, 12, 16, 24, 40, 64px): 24px panel padding and gaps between major columns, 16px between stacked items, 12px row padding. Tiles that belong together (stats, week strip, ride grid) are separated by 2px gutters so the ground reads as a grid line.

The ride screen is a fixed full-viewport grid: top strip (zone ladder, step name, total time left), a 3×2 tile grid with the watt tile spanning two rows, a full-width profile chart, and a bottom row with the coach message left and controls right. Every ride-screen dimension is in a 16:9 unit, min(1vh, 0.5625vw), so the layout scales as a whole on any TV. Each tile is a size container, so its numeral grows to fill whatever the tile becomes. The landscape variant moves the tiles into a single five-tile band at the bottom over the 3D scene.

Breakpoints: at 1100px two- and three-column layouts collapse to one; at 760px the nav becomes a horizontally scrolling row under the brand, stats go to two columns, list rows keep only their first and last columns, and the ride grid becomes two columns with watt spanning the full width.

## Elevation & Depth

Flat. There are no drop shadows. Depth is tonal: ground, panel, raised, high, with 1px hairlines at the edges. The only box-shadows are inset or zero-offset rings that mark state: the on-target frame on the watt tile, today's cell in the week strip, and the focused input.

### Shadow Vocabulary
- **On-target frame** (`box-shadow: inset 0 0 0 calc(var(--unit) * 0.4) var(--ink)`): the watt tile while power is within ±5 % of target.
- **Today frame** (`box-shadow: inset 0 0 0 1px var(--ink)`): the current day in the week strip.
- **Field focus ring** (`box-shadow: 0 0 0 1px var(--ink)`): doubles the white border of a focused input.

### Named Rules
**The Tone Not Shadow Rule.** Separate surfaces with a step in the neutral ramp or a hairline. A white inset frame means "this is the one", and nothing else.

## Shapes

Square corners everywhere (0): panels, buttons, inputs, choices, tags, tiles, dialogs, toasts, the switch and its knob, status dots. The one exception is the circular icon button (50 %), which keeps small icon-only controls distinct from labelled rectangular actions. Borders are 1px; dashed borders mark empty states, drop zones and rest-week tags. Bars are flat rectangles: 4px zone stripe, 4px step progress, the comparison bar on the watt tile.

## Components

### Buttons
Rectangular, tracked uppercase, confident; white is the only fill.
- **Shape:** square corners (0); 48px high, 24px side padding; sm 36px, lg 56px.
- **Primary:** Cockpit White fill, Night Ground text, 14px / 700 / 0.12em uppercase.
- **Secondary:** transparent with a 1px white border and white text; hover adds a 10 % white wash.
- **Quiet:** Hairline Strong border, Ink Soft text; hover lifts both a step.
- **Danger:** Status Red border and text, 14 % red wash on hover.
- **Hover / Focus / Active:** 160ms colour transitions; press scales to 0.97 with the ease-out curve; focus-visible is a 2px white outline at 2px offset; disabled is 45 % opacity.
- **Ride-screen buttons:** Raised fill with Hairline Strong border, sized in ride units, keyboard shortcut shown in a bordered kbd; the primary action (pause/resume) is white.

### Chips (device status)
- **Style:** Panel fill, 1px hairline, 36px, 13px / 600; a square 8px status dot (Ink Muted idle, Status Green connected, blinking Status Amber while connecting) and a right-aligned live value.
- **State:** hover raises the fill; press scales to 0.97.

### Cards / Containers
- **Corner Style:** square (0).
- **Background:** Panel on Night Ground.
- **Shadow Strategy:** none; see Elevation & Depth.
- **Border:** 1px Hairline.
- **Internal Padding:** 24px; stacked panels 16px apart.

### Inputs / Fields
- **Style:** 48px, Night Ground fill, 1px Hairline Strong border, square, 16px text; field labels 14px / 600 Ink Soft (sentence case).
- **Focus:** border turns white and is doubled by a 1px white ring.
- **Choices:** radio/checkbox pills are square 44px boxes; selected fills white with ground text. Switches are square tracks that fill white when on.
- **Error:** 14px / 600 Status Red text below the field.

### Navigation
- **Style:** centred row of 14px / 600 uppercase links tracked 0.1em, Ink Muted; hover to white; the current page is white with a 2px white underline. Under 760px the row scrolls horizontally beneath the wordmark with a fade at the right edge.

### Zone Ladder and Zone Stripe (signature)
The stripe is seven equal flat bands, Z1 to Z7, 3–4px tall, under the wordmark. The ladder is the ride-screen version: seven stacked segments, Z7 at the top, lit in their zone colour up to the current zone and High grey above it. Both are reference scales, never progress bars.

### Ride Metric Tile (signature)
A Panel tile (92 % over the landscape) with a label on top, a numeral that fills the tile via container units, and a footer line (target, next step, averages). The interval and time tiles carry a zone-coloured top bar for the current step. The watt tile spans two rows, shows a comparison bar (target tick at centre, ±tolerance band, moving white marker), and gains the white inset frame when on target. Pausing desaturates the tiles and shows a white "PAUSE" plate.

### Workout Profile
SVG bars per step filled with their zone colour, ramps as trapezoids, free and max steps at 55 % opacity, a dashed Ink Muted FTP line. After a ride, targets drop to 32 % behind a white power line and a dashed Ink Muted heart-rate line.

## Do's and Don'ts

### Do:
- **Do** colour a step, lap, day or segment with its zone (Z1–Z7) and nothing else; use white for emphasis and action.
- **Do** size ride-screen numerals with container units inside their tile, and ride-screen chrome with the 16:9 ride unit, so the TV read holds at any resolution.
- **Do** keep tabular figures on for every number, and set big numerals condensed (wdth 78–90).
- **Do** keep every corner square; use the circle only for icon-only buttons.
- **Do** separate surfaces with the neutral ramp and 1px hairlines, and tiles with 2px gutters.
- **Do** use Phosphor icons (regular and bold), inline SVG.
- **Do** respect reduced motion: no press scaling, no blinking, no dialog entrance.

### Don't:
- **Don't** introduce a brand accent or any hue outside the zone family and the three status colours.
- **Don't** add a light theme.
- **Don't** round corners or add drop shadows.
- **Don't** put tracked uppercase eyebrows or kickers above headings; uppercase labels sit on values, column heads and controls.
- **Don't** use a second typeface; change Saira's width instead.
- **Don't** let the 3D landscape compete with the numbers: it stays muted blue-hour behind semi-opaque tiles.
