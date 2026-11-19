# Skinwalker Paradise

A social deduction horror game built from a notebook concept. Fifteen people are sealed in
Paradise, a room with big TV screens in the middle. Four of them are skinwalkers wearing
borrowed faces. Find them and vote them out before the humans drop below their number.

Every portrait in the game is cut straight from the notebook cast sheet (seats 1–15), and the
Red Walker (ID 5942, seat #11) gets his own mode.

## Play

Open `index.html` in a browser (no build step, no server needed), or serve the folder:

```
python3 -m http.server
```

## What's in it

- **Enter Paradise** — pick your face, then survive rounds of talk → vote → lights out.
  Four threat types, one each: the Observer, the Mimic, the Fake Friend, the Group Maker.
  Each has a tell and a human "red herring" that behaves a bit like it.
- **Case 5942** — the notebook game: you are #1, and #3 Mimic, #5 Fake Friend,
  #8 Observer, #11 Group Maker.
- **Clues on the screens** — every human death sharpens a clue about one skinwalker:
  phrase → behaviour → row → who it sits beside → odd/even.
- **Your moves** — accuse (with a reason; matching reasons convince people), defend,
  question, and mark faces in your notebook. Every face has a file: lines spoken,
  accusations, defences, orders, vote history.
- **The Red Walker** — a top-down night hunt. Throw the Shield of Doom, burn skin for
  Doom's Curse, and take the skinwalkers' skin back. Everyone looks human in your light;
  skinwalkers flicker and their eyes shine in the dark. Plays after a skinwalker win as an
  epilogue, or endlessly from the menu.

## Files

- `js/data.js` — cast names, threat types, clue wording and all dialogue. Rename characters here.
- `js/engine.js` — the deduction AI (no DOM).
- `js/ui.js` — screens and the round loop.
- `js/hunt.js` — the Red Walker canvas game.
- `js/audio.js` — synthesized sound.
- `tools/sim.js` — balance check: `node tools/sim.js 300` plays hundreds of games with
  scripted players. Knobs live in `Engine.K` in `engine.js`.
