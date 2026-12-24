# Lacuna

Lacuna, the two-player flower-collecting game from CMYK, as a touch game for one phone or tablet. Two people play face to face across the device, or one plays the computer.

**Play:** https://alxhague.github.io/lacuna/

On an iPhone or iPad, open it in Safari and choose Share → Add to Home Screen. From the home screen it runs full screen, with no browser bars.

## What it does

- The starting player takes one flower before the pour, so only its color is a choice. The other 48 are then scattered on the pond at their real size relative to the mat, so lines are blocked the way they are on the table.
- You place by dragging a pawn onto the pond. It catches the clear lines it crosses and rings the two flowers it would collect. Slide it along the line, let go, then press Place pawn.
- At the end it counts pawn by pawn, one flower at a time, and then measures the close calls with a ruler under a magnifier. The ruler always comes last: once it is out, no pawn goes back to picking up flowers. Within that, the pawns and then the ruler's calls are taken in the order that keeps the winner in doubt longest, so the call with the most riding on it is the last one measured.
- The count keeps its own pace. A finger held anywhere on the screen, or on the button that says so, hurries it along for as long as it is held, and letting go puts the pace back; at a keyboard the space bar does the same. Nobody touches the screen while it plays, so the page asks the browser to keep the screen awake until a little after it ends (the Screen Wake Lock API, where there is one).
- Two players get controls facing each of them. One player gets a computer opponent at six levels.
- The daily game is one pond a day, the same for everyone, against the computer on Medium. The scatter, who places first, the opening flower and the computer's dice all follow from the date where the player is, so two people who make the same moves get the same game. Nobody chooses the opening flower in a daily game: whoever places first is given the day's flower.
- A daily game ends on Share, which copies the result as a few lines of plain text to paste anywhere (and offers the device's own share sheet where there is one): the day, the score, and a row of seven hearts for each color, in that color for the player's flowers and white for the computer's. (Hearts are the one set of emoji that comes in all seven colors: teal is the light blue heart and olive the brown one. The pink and light blue hearts joined emoji in 2022, so a device not updated since shows those two as empty boxes.) If the game came down to a measurement, the text says by how much and marks the color it turned on. Playing a day's pond again is marked as a second or later try; the first result is the one kept, and the played day's row on the title opens it.
- There are 163 achievements to find, from the first pawn placed to a game finished at 11:11: some for winning, some for what the ruler did or where the pawns went, and a good many for coincidences and odd habits. One found during a game pops up on the rim of the pond, on the side of whoever found it and facing them. Nothing pops up over the count; what turned up then, and the rest of what the game earned, is listed on the pond when the count ends. The title and the menu open the full list, which names the ones still to find as clues and keeps ten out of sight until they are found. They are kept on the device. [ACHIEVEMENTS.md](ACHIEVEMENTS.md) has every one and how it is found.
- Settings holds the computer's level, who places first against it, how fast the end count plays, sound, and whether achievements are announced right away, at the end of the game, or not at all (they are collected either way).
- A game in progress is kept on the device, so closing the page doesn't lose it.

## Running it

The whole game is `index.html`. It has no dependencies and makes no network requests; the only link out is to the rules video. Open the file in a browser, or serve this folder from any static host. GitHub Pages serves it from `main`.

## Changing it

`index.html` is built. Edit the files below, then run `python3 build.py`.

| File | What is in it |
| --- | --- |
| `src/logic.js` | The rules: the scatter, which lines are clear, where a pawn fits, the count and scoring, and the order the count is played in. No drawing code; the tests use it directly. It also holds a plain reference player, which the tests play games with. |
| `src/ai.js` | The computer player and its six levels. It builds lookup tables from the rules once per scatter, so it can try every spot, test the replies and, at the top level, play out the last four pawns exactly. |
| `src/awards.js` | The achievements: the list, and the rule that decides when each is found. Like the rules engine it draws nothing, and it never looks at the clock or at storage for itself: the page tells it what happened and it answers with what was found. |
| `src/app.js` | Everything on screen: layout for each screen shape, drawing, dragging, the end count, the daily game, achievement pop-ups and their page, sound, menus, settings, saving. |
| `src/index.template.html` | Page shell, styles, and the how-to-play and settings sheets. |
| `src/shapes.js` | Turns the flower art into the outlines the rules use for blocking. |
| `assets/` | Art prepared from the production files: flower tokens and wordmark as paths (`vectors.json`), the pond's ripples (`pond.json`), the mat border, and the two pawns rendered from the sculpt. |
| `icons/`, `manifest.webmanifest` | Home-screen icon and install details for the hosted page. `icons/make_icons.py` redraws the icon. |
| `tools/achievements-md.js` | Writes `ACHIEVEMENTS.md` from the list in `src/awards.js`. Run it after adding or rewording an achievement: `node tools/achievements-md.js > ACHIEVEMENTS.md`. |

`python3 build.py page.html --bare` writes the same page without the icon and manifest links, for use as one standalone file.

## Tests

    node test/rules.test.js
    node test/ai.test.js
    node test/count.test.js
    node test/awards.test.js

The first checks the rules engine against the rulebook's placement and scoring examples and plays 500 random games. The second checks the computer player against the rules engine: the same legal spots, the same count, and endgames that agree with a plain exhaustive search. It takes about half a minute. The third checks the order of the end count on 400 finished games against a search written another way: the ruler comes last, and with it last no order of the pawns' turns leaves fewer flowers to score after the one that wins the game. It also checks what a shared result says a game came down to: a measurement is named only where handing that one flower to the other side would have changed who won. The fourth checks the achievements: every one has a case that earns it and, where its rule has an edge, a case one step short that does not; the facts the rules go by are worked out a second way over 120 simulated games; and one player's collection is carried through 60 games to see that nothing is found twice and the running counts hold. It ends by printing how often the commonest ones and the coincidences turn up in a first game.

## The computer's levels

| Level | How it chooses a spot |
| --- | --- |
| 1 Beginner | Looks at two spots picked at random and takes the better. |
| 2 Easy | The best of six. |
| 3 Medium | The best of sixteen. |
| 4 Hard | The best spot on the pond, by a one-move estimate of who ends up with each flower. |
| 5 Expert | Its fourteen best spots, each tested against the other side's best reply. |
| 6 Master | As Expert, and from four pawns before the end it searches for a spot that wins against every line of play. |

The levels were spaced by playing them against each other with the seats swapped. Over 600 games a pairing, each level won between 66% and 80% of its games against the one below, and at least 89% against the one two below, except Master, which won 79% against Hard.

    node test/ladder.js 600 --all

prints that table, in about nine minutes. On the page the top level's search is given a second and a half. A phone a few times slower than a laptop will often run out with four pawns to go, and then plays that pawn as Expert would; working out the last three takes a small fraction of that.

The browser tests drive the built page in headless Chromium through Playwright (`pip install playwright`, then `playwright install chromium`, or point `CHROME` at a browser you already have):

    python3 test/browser/opening.py         # one flower taken before the pour, then the pour
    python3 test/browser/drag.py            # dragging, snapping, confirming
    python3 test/browser/spacing.py         # a pawn needs room: never over a flower, its own two included
    python3 test/browser/count.py           # the end-of-game count
    python3 test/browser/count_corners.py   # pausing, holding to hurry, the screen kept awake, rotating, early endings, leaving and returning
    python3 test/browser/settings.py        # the settings sheet, and that the game does what it says
    python3 test/browser/daily.py           # the daily game: same pond, same opening flower, same computer, what is kept
    python3 test/browser/share.py           # sharing a daily result: the text, the clipboard, tries, small screens
    python3 test/browser/awards.py          # achievements: pop-ups, the list at the end, their page, two players, what is kept
    python3 test/browser/layout_audit.py    # nothing overlaps or leaves the screen, on 18 screen sizes
    python3 test/browser/play_through.py    # a whole game played by dragging
    python3 test/browser/think_time.py      # how long the computer takes to choose, at every level

## Credits

Game design Mark Gerrits. Art Nick Liefhebber. Pawn sculpts Lloyd3DProjects. Published by CMYK.

This repository has no open-source license. The game and its artwork remain the property of their owners.
