# Odd corners of the end-of-game count: pausing behind the menu, turning the screen mid-measurement, reduced motion,
# games that end early or one-sided, leaving and coming back.
import sys, asyncio, pathlib, json, time
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
ok = 0; bad = 0
def check(name, cond, detail=''):
    global ok, bad
    if cond: ok += 1; print('  ok   ' + name)
    else: bad += 1; print('  FAIL ' + name + ('  -> ' + str(detail)[:500] if detail != '' else ''))
PLAY = """(cfg) => { const L = __lacuna.logic;
  for (let tries = 0; tries < 400; tries++) { __lacuna.start(cfg.mode, { start: tries % 2 }); const g = __lacuna.game.state; L.takeBonus(g, L.chooseBonus(g, Math.random));
    let n = 0; while (g.phase === 'place' && n < cfg.pawns) { const m = L.chooseMove(g, 0, Math.random); L.place(g, m.i, m.j, m.t); n++; }
    if (cfg.oneSided) { g.pawns = g.pawns.filter(p => p.p === 0); }
    if (g.phase === 'place') { g.phase = 'resolve'; g.stuck = true; g.turn = -1; }
    const copy = JSON.parse(JSON.stringify(g)), res = L.resolveAll(copy), close = res.filter(r => r.rivalPawn >= 0 && r.rivalD - r.d < 6).length;
    if (cfg.wantClose && !close) continue;
    __lacuna.resetView(false); __lacuna.refresh(); return { left: res.length, close, pawns: g.pawns.length, owners: copy.flowers.map(f => f.owner), score: L.score(copy) }; }
  return null; }"""
STATE = """() => { const c = __lacuna.count; return { vt: __lacuna.clock.v0 + (performance.now() - __lacuna.clock.stamp) * __lacuna.clock.rate, rate: __lacuna.clock.rate, pawn: c && c.active ? c.active.pawn : -1, logn: c ? c.log.length : -1, done: c ? c.done : null, final: __lacuna.fx.final,
  duel: c && c.duel ? { flower: c.duel.flower, hit: !!c.duel.hit, r: c.duel.loupe ? c.duel.loupe.r : null, dx: c.duel.loupe ? c.duel.loupe.dx : null, cost: c.duel.loupe ? c.duel.loupe.cost : null } : null,
  onMat: __lacuna.view.fl.filter(x => x.loc === 'mat').length, say: document.querySelector('#seat0 .say').textContent, btn: [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent), sides: __lacuna.view.fl.map(x => x.sp), cells: c ? c.cells.length : -1 }; }"""
async def until(page, js, timeout=90, step=60):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if await page.evaluate(js): return True
        await page.wait_for_timeout(step)
    return False
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        async def fresh(w, h, **kw):
            ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True, **kw)
            page = await ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            await page.goto(URL); await page.wait_for_timeout(450)
            return ctx, page, errs

        print('pausing behind the menu')
        ctx, page, errs = await fresh(890, 626)
        await page.evaluate(PLAY, {'mode': '2p', 'pawns': 12, 'wantClose': True})
        await page.evaluate("() => __lacuna.runCount()")
        await until(page, "() => __lacuna.count.active && __lacuna.count.active.pawn === 1 && __lacuna.count.active.links.length >= 0")
        await page.locator('#menuBtn').click(); await page.wait_for_timeout(120)
        a = await page.evaluate(STATE); await page.wait_for_timeout(1500); c = await page.evaluate(STATE)
        check('the count stops while the menu is open (clock rate %s, %.0f ms of count time passed in 1.5 s)' % (c['rate'], c['vt'] - a['vt']), a['rate'] == 0 and abs(c['vt'] - a['vt']) < 1 and c['pawn'] == a['pawn'] and c['logn'] == a['logn'], (a, c))
        await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].find(x => x.textContent.includes('How to play')).click()"); await page.wait_for_timeout(300)
        d = await page.evaluate(STATE)
        check('still stopped on the how-to-play sheet', d['rate'] == 0 and d['logn'] == a['logn'], d)
        await page.locator('#how [data-close]').click(); await page.wait_for_timeout(900)
        e = await page.evaluate(STATE)
        check('and picks up where it left off when the sheet closes', e['rate'] == 0.7 and e['vt'] > c['vt'] + 500 and e['logn'] >= a['logn'], e)
        # speed up, then pause and resume: it should come back at the faster pace
        await page.locator('#seat0 .acts button.quiet').click(); await page.wait_for_timeout(60)
        await page.locator('#menuBtn').click(); await page.wait_for_timeout(100); r0 = (await page.evaluate(STATE))['rate']
        await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].find(x => x.textContent.includes('Back to the game')).click()"); await page.wait_for_timeout(100); r1 = (await page.evaluate(STATE))
        check('a sped-up count resumes sped up, and the button offers to slow down', r0 == 0 and r1['rate'] == 5 and r1['btn'] == ['Slow down'], (r0, r1['rate'], r1['btn']))
        await page.locator('#seat0 .acts button.quiet').click(); await page.wait_for_timeout(60); r2 = await page.evaluate(STATE)
        check('Slow down returns it to the usual pace', r2['rate'] == 0.7 and r2['btn'] == ['Speed up'], (r2['rate'], r2['btn']))

        print('turning the screen while the ruler is out')
        await page.evaluate("() => __lacuna.rate(10)")
        got = await until(page, "() => !!(__lacuna.count.duel && __lacuna.count.duel.loupe)")
        await page.evaluate("() => __lacuna.rate(0.4)")
        d0 = await page.evaluate(STATE)
        await page.set_viewport_size({'width': 626, 'height': 890}); await page.wait_for_timeout(400)
        d1 = await page.evaluate(STATE)
        await page.screenshot(path=str(SHOTS / 'extra_turned.png'))
        check('the glass is placed again for the new shape (was %.0f pt off the flower in x, now %.0f; clear spot cost %.0f)' % (d0['duel']['dx'], d1['duel']['dx'], d1['duel']['cost']), got and d1['duel'] and d1['duel']['flower'] == d0['duel']['flower'] and d1['duel']['cost'] < 300, (d0, d1))
        await page.evaluate("() => __lacuna.rate(12)")
        fin = await until(page, "() => __lacuna.fx.final")
        z = await page.evaluate(STATE)
        check('and the count still finishes with every flower home', fin and z['onMat'] == 0 and ' wins, ' in z['say'], z)
        check('no page errors', not errs, errs); await ctx.close()

        print('leaving in the middle and coming back')
        ctx, page, errs = await fresh(890, 626)
        info = await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12})
        await page.evaluate("() => { __lacuna.runCount(); __lacuna.rate(4); }")
        await until(page, "() => __lacuna.count.log.length >= 4")
        await page.locator('#menuBtn').click(); await page.wait_for_timeout(100)
        await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].find(x => x.textContent.includes('Leave this game')).click()"); await page.wait_for_timeout(300)
        t = await page.evaluate("() => ({ title: !document.querySelector('#title').hidden, items: [...document.querySelectorAll('#mainMenu button')].map(b => b.textContent.trim()), saved: JSON.parse(localStorage.getItem('lacuna.save.v1') || 'null') })")
        check('leaving mid-count keeps the game as it stood before the count, and the title offers Continue', t['title'] and any('Continue' in x for x in t['items']) and t['saved'] and t['saved']['state']['phase'] == 'resolve' and len(t['saved']['state']['pawns']) == 12, (t['items'], t['saved'] and t['saved']['state']['phase']))
        await page.reload(); await page.wait_for_timeout(600)
        await page.evaluate("() => [...document.querySelectorAll('#mainMenu button')].find(x => x.textContent.includes('Continue')).click()"); await page.wait_for_timeout(400)
        z0 = await page.evaluate(STATE)
        check('Continue, even after closing and reopening the page, plays the count again from the start', z0['done'] is False and not z0['final'] and z0['logn'] <= 1 and z0['say'].startswith('Every flower left') and z0['btn'] == ['Speed up'], z0)
        await page.evaluate("() => __lacuna.rate(14)")
        fin = await until(page, "() => __lacuna.fx.final"); z = await page.evaluate(STATE)
        check('and it ends the same way: every flower to the side the rules give it', fin and z['sides'] == info['owners'] and ' wins, ' in z['say'], z['say'])
        await page.locator('#seat0 .acts button.quiet').click(); await page.wait_for_timeout(300)
        t2 = await page.evaluate("() => ({ items: [...document.querySelectorAll('#mainMenu button')].map(b => b.textContent.trim()), saved: localStorage.getItem('lacuna.save.v1') })")
        check('a finished game is not kept: back at the menu there is nothing to continue', not any('Continue' in x for x in t2['items']) and t2['saved'] is None, t2)
        check('no page errors', not errs, errs); await ctx.close()

        print('reduced motion')
        ctx, page, errs = await fresh(393, 759, reduced_motion='reduce')
        info = await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12, 'wantClose': True})
        await page.evaluate("() => { __lacuna.runCount(); __lacuna.rate(3); }")
        await until(page, "() => !!(__lacuna.count.duel && __lacuna.count.duel.hit)"); await page.wait_for_timeout(120)
        await page.screenshot(path=str(SHOTS / 'extra_reduced.png'))
        await page.evaluate("() => __lacuna.rate(12)")
        fin = await until(page, "() => __lacuna.fx.final"); z = await page.evaluate(STATE)
        check('the count runs to the end with motion reduced', fin and z['onMat'] == 0 and z['sides'] == info['owners'], z)
        check('no page errors', not errs, errs); await ctx.close()

        print('games that end early')
        for label, cfg, pawns in [('eight pawns down, no clear lines left', {'mode': '2p', 'pawns': 8}, 8), ('a single pawn', {'mode': '2p', 'pawns': 1}, 1), ('pawns of one color only', {'mode': '2p', 'pawns': 6, 'oneSided': True}, None), ('no pawns at all', {'mode': '2p', 'pawns': 0}, 0)]:
            ctx, page, errs = await fresh(890, 626)
            info = await page.evaluate(PLAY, cfg)
            await page.evaluate("() => { __lacuna.runCount(); __lacuna.rate(14); }")
            first = await page.evaluate("() => document.querySelector('#seat0 .say').textContent")
            fin = await until(page, "() => __lacuna.fx.final", timeout=60); z = await page.evaluate(STATE)
            unowned = sum(1 for o in info['owners'] if o < 0)
            check('%s: %d pawns counted, %d flowers still unclaimed (rules give %d), "%s"' % (label, z['cells'], z['onMat'], unowned, z['say']), fin and z['cells'] == info['pawns'] and z['onMat'] == unowned and [s if s >= 0 else -1 for s in z['sides']] == info['owners'] and first.startswith('No clear lines are left.') and not errs, (fin, z, errs))
            await ctx.close()
        await b.close()
    print('%d passed, %d failed' % (ok, bad))
asyncio.run(main())
