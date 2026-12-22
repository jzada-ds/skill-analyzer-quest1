# Hyperframes Composition Brief: Joby

## Objective
Create a short launch-style brag video for Joby.

## Output
- Composition directory: `brag-output/composition/`
- Rendered video: `brag-output/brag.mp4`
- Format: landscape — 1920x1080, 30 fps
- Duration: 24.5s

## Source Material
- Project root: the repository root
- Primary files read: README.md, docs/images (cover, how-it-works, telegram-tailor, telegram-weekly-report, airtable-skills), src/tailor/build_reply.js, src/score/combine_samples.js, src/bot/route.js
- Product name: Joby
- Strongest claim: "Send a job. Get an honest score and a CV where every line has a source."
- Key visual to recreate: the score card and the CV wired to its sources, both from the cover
- Copy that must appear verbatim:
  - `/tailor <job link>`
  - Working on it: match score and a tailored CV
  - 60 of 100: Stretch
  - 4 met, 3 partial, 2 missing

## Creative Direction
- Tone preset: default
- Creative direction: dry, self-deprecating, first person
- Interpretation: titles land and hold still; the product moves
- Angle: the bot's first act is to be honest with its own maker
- Hook: "I built a bot to find me a job. It gave me a 60/100."
- Outro / punchline: "Still a 60?" "Working on it."
- Avoid: generic SaaS language, abstract filler, any restyling away from the cover

## Visual Identity
- Background #20263a, card #2e364f, line #454d72, user bubble #575a86
- Text #e9ebf3 / #b4bacd; accent gold #d6b888; green #93c0aa; pink #d1a0b0; blue #94b4d3; violet #b1abda; paper #eef0f5
- Font: Figtree (local woff2)
- Icons: Lucide, as on the cover; tool logos from Simple Icons

## Storyboard
`brag-output/brag-plan.md` is the creative contract.
1. Hook — 4s — the line and the 60/100
2. /tailor — 7s — command, judges, score card
3. The CV — 5s — three sources, one cut
4. Weekly report — 4s — three gaps, one task, one click
5. Outro — 4.5s — name, line, link, punchline

## Audio
- Music: happy-beats-business-moves-vol-1-by-ende-dot-app.mp3 from 8.02s, volume 0.46, fade out in the last 1.5s
- Cues: `assets/music/cues/…vol-1….music-cues.json`; lock the score card to track 16.02s (film 8.0s)
- Audio-reactive: subtle glow behind the product, driven by RMS
- SFX: chosen after the motion exists; low high-frequency risk for repeated sounds
- Credit: Sascha Ende, ende.app (CC BY 4.0)

## Hyperframes Instructions
Follow the current `hyperframes`, `hyperframes-cli` and `media-use` skills. One scene per sub-composition, local assets only, `hyperframes check` before the render, no publishing.
