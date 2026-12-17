# The opening: the starting player takes one flower before the pour, so only its color is a choice; then the other
# forty-eight are poured onto the pond.
import asyncio, pathlib, json, sys
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
ok = 0; bad = 0
def check(name, cond, detail=''):
    global ok, bad
    if cond: ok += 1; print('  ok   ' + name)
    else: bad += 1; print('  FAIL ' + name + ('  -> ' + str(detail)[:400] if detail != '' else ''))
# how many of the scatter's flowers show on the canvas: a flower is brighter than the black pond under it
LIT = """() => { const cv = document.querySelector('#stage'), g = cv.getContext('2d'), L = __lacuna.layout, F = __lacuna.game.state.flowers, ring = __lacuna.offerScreen(0); let n = 0, looked = 0;
  const far = Math.hypot(ring.x - L.bcx, ring.y - L.bcy) + ring.size;                       // leave out the middle, where the offered flowers are held
  for (let i = 0; i < F.length; i++) { const p = __lacuna.screenOf(i); if (F[i].owner !== -1 || Math.hypot(p.x - L.bcx, p.y - L.bcy) < far) continue; looked++;       // the flower taken never reaches the pond
    const r = Math.max(2, Math.round(L.flower * L.dpr * 0.3)), d = g.getImageData(Math.round(p.x * L.dpr) - r, Math.round(p.y * L.dpr) - r, 2 * r, 2 * r).data;
    let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k] + d[k + 1] + d[k + 2]; if (s / (d.length / 4) > 90) n++; }
  return { lit: n, looked: looked, waiting: __lacuna.view.fl.filter((v, i) => v.loc === 'mat' && F[i].owner === -1 && v.pourT0 > performance.now()).length }; }"""
STATE = """() => { const g = __lacuna.game.state, v = __lacuna.view.fl; return { phase: g.phase, turn: g.turn, start: g.start, pawns: g.pawns.length, onPond: g.flowers.filter(f => f.owner === -1).length,
  held: [0, 1].map(p => g.flowers.filter(f => f.owner === p).map(f => f.c)), tray: v.filter(x => x.loc === 'tray').length, flying: v.filter(x => x.loc === 'fly').length, offer: !!__lacuna.fx.offer, pick: __lacuna.ui.bonus,
  say: [0, 1].map(p => document.querySelector('#seat' + p + ' .say').textContent), btn: [0, 1].map(p => [...document.querySelectorAll('#seat' + p + ' .acts button')].map(b => b.textContent)), names: window.LACUNA_ASSETS.flowers.map(f => f.name) }; }"""
async def main():
    async with async_playwright() as p:
        br = await launch(p)
        ctx = await br.new_context(viewport={'width': 890, 'height': 626}, device_scale_factor=2, has_touch=True)
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await page.goto(URL); await page.wait_for_timeout(400)

        print('two players')
        await page.evaluate("() => __lacuna.start('2p', { start: 1 })"); await page.wait_for_timeout(1100)
        s = await page.evaluate(STATE); lit = await page.evaluate(LIT)
        check('before anything is taken the pond is empty: none of the %d scattered flowers outside the offer shows' % lit['looked'], s['phase'] == 'bonus' and lit['lit'] == 0 and lit['looked'] >= 25 and s['onPond'] == 49, (s['phase'], lit))
        check('the starting player is asked to take one before the rest are poured; the other side is told who starts',
              s['say'][1] == 'Silver goes first. Take one flower before the rest are poured.' and s['say'][0] == 'Silver goes first.' and s['btn'] == [[], []], s['say'])
        spots = [await page.evaluate("(c) => __lacuna.offerScreen(c)", c) for c in range(7)]
        gaps = [((spots[a]['x'] - spots[b]['x']) ** 2 + (spots[a]['y'] - spots[b]['y']) ** 2) ** 0.5 for a in range(7) for b in range(a)]
        check('seven flowers are held out, one of each color, far enough apart for a fingertip (%d px between neighbours, %d px across)' % (min(gaps), spots[0]['size']), min(gaps) >= 44 and spots[0]['size'] >= 30, min(gaps))
        await page.mouse.click(spots[3]['x'], spots[3]['y']); await page.wait_for_timeout(120)
        s = await page.evaluate(STATE)
        check('tapping one names its color and offers to take it', s['pick'] == 3 and s['say'][1] == 'Take this %s flower?' % s['names'][3] and s['btn'][1] == ['Take this flower'] and s['btn'][0] == [], (s['pick'], s['say'], s['btn']))
        await page.mouse.click(spots[5]['x'] + 6, spots[5]['y'] - 5); await page.wait_for_timeout(120)
        s = await page.evaluate(STATE)
        check('tapping another changes the choice; nothing is taken yet', s['pick'] == 5 and s['say'][1] == 'Take this %s flower?' % s['names'][5] and s['onPond'] == 49 and s['phase'] == 'bonus', (s['pick'], s['say']))
        c = await page.evaluate("() => ({ x: __lacuna.layout.bcx, y: __lacuna.layout.bcy })")
        await page.mouse.click(c['x'], c['y']); await page.wait_for_timeout(100); a = (await page.evaluate(STATE))['pick']
        await page.mouse.click(c['x'] + spots[0]['size'] * 4.2, c['y'] + 6); await page.wait_for_timeout(100); b = (await page.evaluate(STATE))['pick']
        check('a tap that is not on a flower changes nothing', a == 5 and b == 5, (a, b))
        await page.locator('#seat1 .acts button.go').click(); await page.wait_for_timeout(60)
        s = await page.evaluate(STATE)
        check('taking it: one flower of that color goes to the starting player, forty-eight stay for the pond, and it is their turn to place',
              s['phase'] == 'place' and s['turn'] == 1 and s['held'] == [[], [5]] and s['onPond'] == 48 and s['flying'] + s['tray'] == 1, s)
        lit0 = await page.evaluate(LIT)
        rack = await page.evaluate("() => __lacuna.rackScreen(1)")
        await page.mouse.move(rack['x'], rack['y']); await page.mouse.down(); await page.mouse.move(c['x'], c['y'], steps=4); held = await page.evaluate("() => __lacuna.ui.held"); await page.mouse.up()
        check('the pour has not begun yet (%d flowers waiting), and no pawn can be picked up until it is over' % lit0['waiting'], lit0['waiting'] == 48 and held is False, (lit0, held))
        await page.wait_for_timeout(2300)
        s = await page.evaluate(STATE); lit = await page.evaluate(LIT)
        check('then the rest are poured: every flower looked at shows on the pond (%d of %d), the taken one sits in its tray, the offer is gone' % (lit['lit'], lit['looked']), lit['lit'] == lit['looked'] and lit['waiting'] == 0 and s['tray'] == 1 and not s['offer'], (lit, s['tray'], s['offer']))
        await page.mouse.move(rack['x'], rack['y']); await page.mouse.down(); await page.mouse.move(c['x'], c['y'], steps=4); held = await page.evaluate("() => __lacuna.ui.held"); await page.mouse.up()
        check('and now a pawn can be picked up', held is True, held)
        await page.screenshot(path=str(SHOTS / 'opening_after.png'))

        print('saved and resumed')
        await page.evaluate("() => __lacuna.start('2p', { start: 0 })"); await page.wait_for_timeout(900)
        await page.mouse.click(spots[1]['x'], spots[1]['y']); await page.wait_for_timeout(100)
        await page.locator('#menuBtn').click(); await page.wait_for_timeout(150)
        await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].find(x => x.textContent.includes('Leave this game')).click()"); await page.wait_for_timeout(250)
        await page.evaluate("() => [...document.querySelectorAll('#mainMenu button')].find(x => x.textContent.includes('Continue')).click()"); await page.wait_for_timeout(900)
        s = await page.evaluate(STATE); lit = await page.evaluate(LIT)
        check('a game left before the flower was taken comes back to the same choice, pond still empty', s['phase'] == 'bonus' and s['offer'] and lit['lit'] == 0 and s['pick'] == -1 and s['say'][0].startswith('Gold goes first. Take one flower'), (s['phase'], s['offer'], lit, s['say']))
        await page.keyboard.press('Enter'); await page.wait_for_timeout(80); s = await page.evaluate(STATE)
        await page.mouse.click(spots[6]['x'], spots[6]['y']); await page.wait_for_timeout(80); await page.keyboard.press('Enter'); await page.wait_for_timeout(80); s2 = await page.evaluate(STATE)
        check('Enter takes the chosen flower, and does nothing before one is chosen', s['phase'] == 'bonus' and s2['phase'] == 'place' and s2['held'] == [[6], []], (s['phase'], s2['held']))

        print('against the computer')
        await page.evaluate("() => __lacuna.start('ai', { start: 1, skill: 1 })"); await page.wait_for_timeout(250)
        s = await page.evaluate(STATE)
        check('when the computer starts it says so, and the player has nothing to press', s['phase'] == 'bonus' and s['say'][1] == 'Silver goes first and takes a flower.' and s['btn'] == [[], []], (s['say'], s['btn']))
        await page.mouse.click(spots[2]['x'], spots[2]['y']); await page.wait_for_timeout(60); s = await page.evaluate(STATE)
        check('the player cannot choose for it', s['pick'] == -1 or s['phase'] != 'bonus', s['pick'])
        took = None; first_pawn_at = None; pour_until = None
        for n in range(120):
            s = await page.evaluate("() => ({ phase: __lacuna.game.state.phase, pawns: __lacuna.game.state.pawns.length, held: __lacuna.game.state.flowers.filter(f => f.owner === 1).length, auto: !!__lacuna.ui.auto, pour: __lacuna.fx.pourUntil, now: performance.now() })")
            if took is None and s['phase'] == 'place': took = s['now']; pour_until = s['pour']
            if took is not None and first_pawn_at is None and (s['auto'] or s['pawns']): first_pawn_at = s['now']; break
            await page.wait_for_timeout(50)
        s = await page.evaluate(STATE)
        check('it takes one flower of some color by itself', took is not None and len(s['held'][1]) == 1 and s['held'][0] == [], s['held'])
        check('and does not reach for its first pawn until the pour has settled (%d ms after the pour ends)' % ((first_pawn_at or 0) - (pour_until or 0)), first_pawn_at is not None and pour_until is not None and first_pawn_at >= pour_until, (first_pawn_at, pour_until))
        colors = set()
        for n in range(24):
            c1 = await page.evaluate("() => { __lacuna.start('ai', { start: 1, skill: 1 }); const g = __lacuna.game.state, L = __lacuna.logic; return g.flowers[L.chooseBonus(g, Math.random)].c; }"); colors.add(c1)
        check('over many games it takes different colors (%d of 7 seen in 24)' % len(colors), len(colors) >= 5, colors)

        print('small screen, reduced motion')
        ctx2 = await br.new_context(viewport={'width': 320, 'height': 568}, device_scale_factor=2, has_touch=True, reduced_motion='reduce')
        pg = await ctx2.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.evaluate("() => __lacuna.start('2p', { start: 0 })"); await pg.wait_for_timeout(200)
        sp = [await pg.evaluate("(c) => __lacuna.offerScreen(c)", c) for c in range(7)]
        gaps = [((sp[a]['x'] - sp[b]['x']) ** 2 + (sp[a]['y'] - sp[b]['y']) ** 2) ** 0.5 for a in range(7) for b in range(a)]
        lo = await pg.evaluate("() => ({ cx: __lacuna.layout.bcx, cy: __lacuna.layout.bcy, k: __lacuna.layout.k })")
        reach = max(((q['x'] - lo['cx']) ** 2 + (q['y'] - lo['cy']) ** 2) ** 0.5 + q['size'] / 2 for q in sp)
        check('on a 320-point phone the seven are still a fingertip apart (%d px) and well inside the pond (%d of %d px)' % (min(gaps), reach, 232 * lo['k']), min(gaps) >= 44 and reach < 232 * lo['k'] * 0.75, (min(gaps), reach))
        await pg.touchscreen.tap(sp[4]['x'], sp[4]['y']); await pg.wait_for_timeout(80)
        await pg.locator('#seat0 .acts button.go').click(); await pg.wait_for_timeout(250)
        s = await pg.evaluate(STATE); lit = await pg.evaluate(LIT)
        check('with reduced motion the flowers are simply there once one is taken', s['phase'] == 'place' and s['held'] == [[4], []] and lit['lit'] == lit['looked'] and lit['looked'] >= 20, (s['held'], lit))
        check('no page errors', not errs, errs)
        await br.close()
    print('\n%d passed, %d failed' % (ok, bad)); sys.exit(1 if bad else 0)
asyncio.run(main())
