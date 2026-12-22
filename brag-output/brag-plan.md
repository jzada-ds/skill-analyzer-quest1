# Brag Plan: Joby

## What is this app?
A Telegram bot that scores a job against your real profile and answers with a one-page CV where every line has a source.

## The angle
I built a bot to find me a job, and the first thing it did was tell me the truth. The honesty is the joke and the feature: five judges for one score, and a CV line that nobody can prove gets cut.

## Hook (first 2-3 seconds)
"I built a bot to find me a job." A big gold number rolls and lands: "It gave me a 60/100."

## Key moments (the middle)
- `/tailor <job link>` is typed and sent, five judges weigh in, the score card lands: 60 of 100, Stretch.
- The CV: lines link to My CV, GitHub, My site. One line has no source, and it is cut.
- The weekly report: three gaps, one task, and Linux moves from "To learn" to "In progress".

## Outro / punchline
Joby. "Still a 60?" "Working on it." (the bot's own reply text)

## User flow worth showing
Send `/tailor` with a job link → five judges score it → score card with a one-page CV attached.

## Tone
- Preset: default
- Creative direction: dry, self-deprecating, first person like the README
- Interpretation: comfortable pace, one idea per scene, the joke is said once and never explained

## Format: landscape — 1920x1080
## Duration: 24.5 seconds

## Visual identity (from `docs/images/cover.png` and `how-it-works.png`)
- Background: #20263a with the diagram's dot grid
- Accent: #d6b888 (gold); green #93c0aa, pink #d1a0b0, blue #94b4d3, violet #b1abda carry met / missing / sources
- Text: #e9ebf3, secondary #b4bacd
- Display and body font: Figtree
- Strongest visual element: the CV page with lines wired to their sources

## Share copy (draft)
I built a bot to find me a job. It gave me a 60/100.

## Audio direction
- Role: warm bed that opens up when the score lands
- Music: happy-beats-business-moves-vol-1 (120 BPM), entered at 8.02s of the track
- Music treatment: volume 0.46, fade out over the last 1.5 seconds; the final mix is raised to about -16 LUFS
- Music cue guidance: bundled preset. The track steps up in energy at 16.02s, which is 8.0s in the film: the score card. Other strong cues used: 20.0s (track 28.0s) for the logo. Beat grid every 0.5s for judges, chips, sources and gaps
- Audio-reactive treatment: subtle; a soft glow behind the product follows the music's energy
- SFX posture: moderate, motion-matched
- Audio-coupled moments: number roll, typed command, send, judges, score card, source links, the cut, status change, logo
- Restraint rule: nothing louder than the score hit, no sound on plain text

## Storyboard

### Scene 1 — Hook — 4s (0-4)
"I built a bot to find me a job." Then the number rolls and lands at 2.0s: "It gave me a 60/100".
Sequential/interaction: number roll
Audio-coupled idea: soft ticks on the roll, one hit on landing
Transition mood: whip up → Scene 2

### Scene 2 — /tailor — 7s (4-11)
Joby's chat. The command is typed (4.35-5.0) and sent at 5.0. "Working on it: match score and a tailored CV" at 5.5. Five judges light up from 6.5 to 8. At 8.0 the card lands: Junior Data Scientist, 60 of 100: Stretch, 4 met, 3 partial, 2 missing. The attached CV is pressed at 10.5.
Captions: "Send a job." "Five judges score it." "Get an honest score."
Sequential/interaction: typing, send press, judges one by one, chips one by one, press on the PDF
Audio-coupled idea: key ticks, click, one tick per judge, hit on the card
Transition mood: the PDF grows into the page → Scene 3

### Scene 3 — The CV — 5s (11-16)
"And a CV where every line has a source." Three lines get wired to My CV, GitHub, My site. A fourth finds none: "No source? No line." It is cut at 14.5.
Sequential/interaction: links draw one by one, scissors cut a line
Audio-coupled idea: one soft sound per link, a snip
Transition mood: sideways whip → Scene 4

### Scene 4 — Weekly report — 4s (16-20)
"Then it tells me what to learn next." Three gaps, the week's task, then a click moves Linux to "In progress".
Sequential/interaction: rows arrive, cursor click
Audio-coupled idea: card sounds, one click
Transition mood: quick blur into the logo, on the beat → Scene 5

### Scene 5 — Outro — 4.5s (20-24.5)
Joby. "The honest job-search bot." The repo link. "Still a 60?" "Working on it." lands at 22.0 and holds for 2.5s.
Audio intent: open, then resolve
Transition mood: music fades out

**Music mood for this video:** upbeat
**Audio summary:** a light groove under the setup, a lift when the score lands, and a clean fade under the punchline.

## What is real and what is a stand-in
- Real, from the README and its screenshots: 60/100 Stretch, 4 met / 3 partial / 2 missing, the matches and the gap, five judges, the three weekly gaps and the task, the statuses, the bot's reply text.
- Condensed: the statuses live in Airtable; here they sit on the report card.
- Illustrative: which CV line fails the check. Its wording is a real requirement the bot marked as missing.
- Left out on purpose: the hiring company and the author's personal details.
