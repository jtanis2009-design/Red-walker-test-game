# Skinwalker's Paradise

A horror game about finding the skinwalkers before they take every face.
Up to 15 people sit in a room with big TV screens. Four of them are not people.
All the faces are the author's own drawings.

This is the remake. The first version is still in `v1/`.

## Play
- **Alone:** open `public/index.html` in a browser. Computer players fill the chairs.
- **With friends:** needs the server (Cloudflare). One person makes a room and shares the code.

## What is in it
- Play as a human or as one of the four skinwalkers. Each has its own power.
- Every human has one flashlight that works for one night.
- True clues on the TV every time a human dies.
- The notebook game (Case 5942), where the Red Walker chose the skinwalkers' side.
- The Red Walker night hunt.

## Files
- `public/js/data.js`: names, lines and clue texts. Change names here.
- `public/js/core.js`: the rules and the computer players. Solo and online both use it.
- `public/js/ui.js`, `public/css/`: what you see.
- `public/js/hunt.js`: the Red Walker hunt.
- `server/worker.js`, `wrangler.jsonc`: the online rooms.

## Tests
- `node tools/sim.js 300`: plays whole games with computer players and shows who wins.
- `node tools/online_test.js`: four players in one online room. Also checks that secrets stay secret.
