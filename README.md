# Lacuna

Lacuna, the two-player flower-collecting game from CMYK, as a touch game for one phone or tablet. Two people play face to face across the device, or one plays the computer.

**Play:** https://alxhague.github.io/lacuna/

On an iPhone or iPad, open it in Safari and choose Share → Add to Home Screen. From the home screen it runs full screen, with no browser bars.

## What it does

- Scatters the 49 flowers on the pond at their real size relative to the mat, so lines are blocked the way they are on the table.
- You place by dragging a pawn onto the pond. It catches the clear lines it crosses and rings the two flowers it would collect. Slide it along the line, let go, then press Place pawn.
- At the end it counts pawn by pawn, and measures the close calls with a ruler under a magnifier.
- Two players get controls facing each of them. One player gets a computer opponent at three levels.
- A game in progress is kept on the device, so closing the page doesn't lose it.

## Running it

The whole game is `index.html`. It has no dependencies and makes no network requests; the only link out is to the rules video. Open the file in a browser, or serve this folder from any static host. GitHub Pages serves it from `main`.

## Changing it

`index.html` is built. Edit the files below, then run `python3 build.py`.

| File | What is in it |
| --- | --- |
| `src/logic.js` | The rules: the scatter, which lines are clear, where a pawn fits, the count, scoring, and the computer player. No drawing code; the tests use it directly. |
| `src/app.js` | Everything on screen: layout for each screen shape, drawing, dragging, the end count, sound, menus, saving. |
| `src/index.template.html` | Page shell, styles and the how-to-play sheet. |
| `src/shapes.js` | Turns the flower art into the outlines the rules use for blocking. |
| `assets/` | Art prepared from the production files: flower tokens and wordmark as paths (`vectors.json`), the pond's ripples (`pond.json`), the mat border, and the two pawns rendered from the sculpt. |
| `icons/`, `manifest.webmanifest` | Home-screen icon and install details for the hosted page. `icons/make_icons.py` redraws the icon. |

`python3 build.py page.html --bare` writes the same page without the icon and manifest links, for use as one standalone file.

## Tests

    node test/rules.test.js

checks the rules engine against the rulebook's placement and scoring examples, and plays 500 random games.

The browser tests drive the built page in headless Chromium through Playwright (`pip install playwright`, then `playwright install chromium`, or point `CHROME` at a browser you already have):

    python3 test/browser/drag.py            # dragging, snapping, confirming
    python3 test/browser/spacing.py         # a pawn needs room: never over a flower, its own two included
    python3 test/browser/count.py           # the end-of-game count
    python3 test/browser/count_corners.py   # pausing, rotating, early endings, leaving and returning
    python3 test/browser/layout_audit.py    # nothing overlaps or leaves the screen, on 18 screen sizes
    python3 test/browser/play_through.py    # a whole game played by dragging

## Credits

Game design Mark Gerrits. Art Nick Liefhebber. Pawn sculpts Lloyd3DProjects. Published by CMYK.

This repository has no open-source license. The game and its artwork remain the property of their owners.
