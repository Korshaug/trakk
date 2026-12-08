---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

Scope: the whole Tråkk web app (single page, hash routes). Visitor mode: Operate. Two scenes: (1) at the Mac before/after riding: plan, library, history, settings; (2) on the bike, reading the TV at 3 m during a workout.

Audience and job: one rider who wants Zwift + TrainerRoad replaced: connect trainer and HR, ride ERG workouts, keep .fit files, follow a research-based plan that adapts to feedback and to what he finds fun.

Constraints: Chrome on Mac (Web Bluetooth, File System Access), GitHub Pages, all copy in Norwegian bokmål, no fabricated data or claims, dark scene (TV in a dim room).

## Direction contract

THESIS: A motorsport-style instrument panel whose only colour is the seven power zones. It refuses the category default of a light SaaS dashboard with cards and one accent, and the Zwift default of a game HUD over a 3D world.

OWN-WORLD: Near-black blue ground (oklch 0.155 0.012 250), hairline panels, zero radius except circular icon buttons, Saira variable (wide for the wordmark, condensed 78 % for numerals, tabular figures), uppercase tracked labels only on metric tiles, white rectangular buttons, the 7-colour zone stripe as signature on brand, profiles and tile accents.

STORY: At the Mac the rider sees today's session with its profile, why it was chosen and its sources, then starts it. On the bike he reads watt, interval time left, heart rate, cadence and what comes next without thinking, and controls everything from the keyboard. Afterwards he sees what he did, gives feedback, and the plan adjusts.

FIRST VIEWPORT: Ride screen at 1920x1080: top strip with zone bar, interval name (uppercase, ~58 px) and total time left; a 3x2 grid of tiles filling the middle (watt tile spans two rows, numerals sized by container units to fill each tile); full-width zone-coloured workout profile with cursor and live power trace; bottom row with coach message left and controls right. Home at 1440x900: today's session panel with title, profile, metrics, primary Start, reasons and citations; right column for equipment, FTP, recent rides.

FORM: Pinned by the user (dark cockpit) and the bmw-m grammar; no concept-seed roll (user-pinned direction beats the roll). Seed key: none (pinned).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
