# Plays whole games by dragging pawns (mouse pointer), then confirms each with the button. Reports how often the first drop hit the intended pair.
import sys, asyncio, pathlib, json
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
ARGS = sys.argv[1:] + [None] * 8      # width height pixel-ratio mode(2p|ai) screenshot-prefix ...
W, H, DPR, MODE = int(ARGS[0] or 890), int(ARGS[1] or 626), float(ARGS[2] or 2), ARGS[3] or '2p'
PREFIX = ARGS[4] or str(SHOTS / 'play_through_')
SKILL = int(sys.argv[6]) if len(sys.argv) > 6 else 0          # the computer's level, 1 to 6 (0: as the page starts out)
FIRST = sys.argv[7] if len(sys.argv) > 7 else 'turns'         # who places first against it: turns, you or computer
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        ctx = await b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=DPR, has_touch=True)
        if SKILL: await ctx.add_init_script("localStorage.setItem('lacuna.prefs.v1', JSON.stringify({ sound: true, skill: %d, first: '%s', pace: 2 }))" % (SKILL, FIRST))
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await page.goto(URL); await page.wait_for_timeout(500)
        await page.locator('#mainMenu button').nth(0 if MODE == '2p' else 1).click(); await page.wait_for_timeout(1300)
        think = []; t_wait = None
        first = 0; cycled = 0; other = 0; turns = 0; shot_ai = False
        while True:
            st = await page.evaluate("() => ({ phase: __lacuna.game.state.phase, turn: __lacuna.game.state.turn, lock: __lacuna.ui.lock, human: __lacuna.game.mode === '2p' || __lacuna.game.state.turn === 0, auto: !!__lacuna.ui.auto })")
            if st['phase'] not in ('bonus', 'place'): break
            if not st['human'] or st['lock']:
                if t_wait is None and not st['human'] and st['phase'] == 'place': t_wait = (await page.evaluate("() => performance.now()"), await page.evaluate("() => __lacuna.game.state.pawns.length"))
                if st['auto'] and not shot_ai: await page.wait_for_timeout(650); await page.screenshot(path=PREFIX + 'ai_move.png'); shot_ai = True
                await page.wait_for_timeout(50); continue
            if t_wait is not None: think.append((12 - t_wait[1], round(await page.evaluate("() => performance.now()") - t_wait[0]))); t_wait = None
            seat = '#seat%d' % st['turn']
            if st['phase'] == 'bonus':
                f = await page.evaluate("() => __lacuna.offerScreen(4)")
                await page.mouse.click(f['x'], f['y']); await page.wait_for_timeout(120); await page.locator(seat + ' .acts button.go').click(); await page.wait_for_timeout(2300); continue
            mv = await page.evaluate("() => { const L = __lacuna.logic, g = __lacuna.game.state, m = L.chooseMove(g, 1, Math.random), a = g.flowers[m.i], b = g.flowers[m.j]; return { i: m.i, j: m.j, t: m.t, s: __lacuna.matPoint(a.x + (b.x - a.x) * m.t, a.y + (b.y - a.y) * m.t), rack: __lacuna.rackScreen(g.turn) }; }")
            await page.mouse.move(mv['rack']['x'], mv['rack']['y']); await page.mouse.down()
            for s in range(1, 11): await page.mouse.move(mv['rack']['x'] + (mv['s']['x'] - mv['rack']['x']) * s / 10, mv['rack']['y'] + (mv['s']['y'] - mv['rack']['y']) * s / 10); await page.wait_for_timeout(10)
            if turns == 1: await page.screenshot(path=PREFIX + 'dragging.png')
            await page.mouse.up(); await page.wait_for_timeout(80)
            sel = await page.evaluate("() => { const s = __lacuna.ui.sel; return s ? [s.line.i, s.line.j] : null; }")
            if sel == [mv['i'], mv['j']]: first += 1
            else:
                got = False
                for _ in range(6):
                    if sel is None: break
                    await page.mouse.click(mv['s']['x'], mv['s']['y']); await page.wait_for_timeout(60)
                    sel = await page.evaluate("() => { const s = __lacuna.ui.sel; return s ? [s.line.i, s.line.j] : null; }")
                    if sel == [mv['i'], mv['j']]: got = True; break
                if got: cycled += 1
                else:
                    other += 1
                    if sel is None:   # nothing there: tap the two flowers instead
                        ab = await page.evaluate("(m) => [__lacuna.screenOf(m.i), __lacuna.screenOf(m.j)]", mv)
                        await page.wait_for_timeout(400); await page.mouse.click(ab[0]['x'], ab[0]['y']); await page.wait_for_timeout(80); await page.mouse.click(ab[1]['x'], ab[1]['y']); await page.wait_for_timeout(80)
            turns += 1
            if turns == 5: await page.screenshot(path=PREFIX + 'pending.png')
            await page.locator(seat + ' .acts button.go').click(); await page.wait_for_timeout(450)
        sped = False
        for _ in range(220):
            if await page.evaluate("() => __lacuna.fx.final"): break
            if not sped and await page.evaluate("() => !!__lacuna.count && __lacuna.count.log.length >= 3"):      # watch three pawns at full pace, then hold a finger on the pond to hurry the rest, like a player would
                await page.mouse.move(W / 2, H / 2); await page.mouse.down(); sped = True
            await page.wait_for_timeout(400)
        if sped: await page.mouse.up()
        await page.wait_for_timeout(700); await page.screenshot(path=PREFIX + 'final.png')
        fin = await page.evaluate("() => ({ say: document.querySelector('#seat0 .say').textContent, pawns: __lacuna.game.state.pawns.length, btn0: [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent), btn1: [...document.querySelectorAll('#seat1 .acts button')].map(b => b.textContent) })")
        print('%s %dx%d: %d human turns | first drop on the intended pair %d, reached by tapping the pawn %d, other %d | %s | buttons %s / %s | page errors: %s' % (MODE, W, H, turns, first, cycled, other, fin['say'], fin['btn0'], fin['btn1'], errs or 'none'))
        if think: print('   level %s, computer\'s turns start to finish (pawns to go: ms): %s' % (SKILL or 'default', ', '.join('%d: %d' % x for x in think)))
        await b.close()
asyncio.run(main())
