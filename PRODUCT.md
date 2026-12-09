# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/JavaScript (ES modules, no build step), hosted on GitHub Pages (https). Chosen by the brief: "nettapp i Chrome på Macen", "ingenting å installere". three.js is vendored for the optional landscape view.

## Users

One rider (the owner) training indoors on a JetBlack Victory Smart trainer. The Mac runs Chrome next to the bike; the screen is mirrored to a TV (AirPlay or HDMI) 2-3 m away. During a ride he glances at the TV for a second at a time, sweaty and at high heart rate. Before and after rides he sits at the Mac to plan, import workouts and give feedback.

## Product Purpose

Replace both Zwift and TrainerRoad for indoor cycling: run structured ERG workouts, record them as .fit files, and build research-based training plans (period plan, week plans, ERG workouts) that work and are fun. Success: he rides the plan week after week, sees progress, and every session and plan step can show why it is there and which source it rests on.

## Positioning

A rule engine (no AI in v1) that picks sessions from the rider's own answers about what makes training fun and what he dislikes, chooses intensity distribution (pyramid, polarised, or threshold/sweet spot when time is short) from goal and hours, and shows the research behind each choice.

## Operating Context

- Trainer: JetBlack Victory Smart with Zwift Cog. Bluetooth FTMS (service 0x1826, Indoor Bike Data 0x2AD2, Control Point 0x2AD9), ERG holds the target watts. Max 1800 W, ±2 %.
- Heart rate: the trainer's Bluetooth bridge first (0x180D / 0x2A37), heart-rate strap directly as fallback. Garmin Fenix watch.
- Chrome on Mac (Web Bluetooth, File System Access). Safari/Apple TV do not support Web Bluetooth.
- No Apple Developer Program, no App Store, no tvOS app.
- .fit files saved automatically to a folder chosen once; .zwo files are the main workout source until intervals.icu.

## Capabilities and Constraints

v1: connect trainer + HR; ERG workouts with auto targets; big TV display (watt, puls, kadens, intervall, tid igjen); pause/resume, next/previous interval; .fit per ride + history list; .zwo import; built-in ramp test with FTP suggestion + manual FTP; plan assistant (rule engine) with questions (goal, date, hours, days, experience, FTP, other training, fun likes/dislikes), period plan with peak at target date, week plans, ERG workouts, explanation + source per session and plan step, progression from post-ride feedback, stagnation helper.
Garmin via intervals.icu (2026-12-08): the rider pastes an intervals.icu API key; the app fetches all activities (football, running, outdoor rides, gym) and wellness (HRV, resting HR, sleep, weight, VO2max, steps), shows fitness/fatigue/form, weekly hours per sport, intensity distribution, health trends against his own normal range, a daily readiness verdict with sources, and an eFTP suggestion; the stagnation helper uses the same signals. Finished Tråkk rides are uploaded to intervals.icu (toggle, on by default).
v0.3 (2026-12-09), after studying the Zwift × TrainerRoad integration: post-workout "How did it feel?" on the TV with keys 1–5, free riding after the last step (ERG released, recording continues, auto-save after a 30 s countdown), per-interval hit markers on the ride profile with an "On target" counter (first 8 s of each interval excluded while ERG settles), planned and actual time in zones, plan reminder for rides without feedback.

v0.2 (2026-12-09): the plan adapts itself (readiness from Garmin, post-ride feel with RPE and fun score, other training, days away; every change shows reason and source and can be undone); routes in SIM mode (four invented routes, grade sent over FTMS with adjustable trainer difficulty, speed from a physics model, climb segments, personal records, ghost of the best ride, altitude and grade in .fit); power curve with critical power and W′; FTP found in ordinary rides (95 % of best 20 min or 90 % of best 8 min, upward only); three-week fitness/fatigue/form forecast from the plan; levels per energy system; badges, XP, steps, weekly goal and streak.
Later: push the plan to intervals.icu, more and longer routes, group rides, optional AI.
Virtual gearing (Zwift Cog) is not needed. All app text in Norwegian (bokmål).

## Brand Commitments

Name: Tråkk (chosen 2026-12-08). Visual direction pinned by the user: dark cockpit, built for reading on a TV at distance.

## Evidence on Hand

Peer-reviewed sources verified 2026-12-08 (listed in js/plan/sources.js with DOI). No user history, testimonials or benchmarks exist; none may be invented. The ramp-test 75 % factor is practice, not a validated constant, and must be presented as such.

## Product Principles

1. The ride screen is read in one glance from 3 m: size and contrast before anything else.
2. Every plan decision is explainable: a short reason and a real source, honest about weak evidence.
3. Fun is a planning input, not decoration: likes and dislikes change which sessions are picked.
4. The rider owns the data: files go to his folder; nothing leaves the machine except to intervals.icu, and only after he connects it with his own key.
5. Never lose a ride: recording survives dropouts, reconnects and crashes.

## Accessibility & Inclusion

Large type and high contrast for distance reading; full keyboard control during rides; reduced-motion respected.
