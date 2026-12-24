# Odd corners of the end-of-game count: pausing behind the menu, hurrying it along by holding, keeping the screen
# awake, turning the screen mid-measurement, reduced motion, games that end early or one-sided, leaving and coming back.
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
# what is held, and what it does to the clock and the buttons
HOLD = """() => ({ rate: __lacuna.clock.rate, hurry: __lacuna.hurry, holds: __lacuna.holds.length, final: __lacuna.fx.final,
  btns: [...document.querySelectorAll('.seat .acts button.hold')].map(b => [b.textContent, b.classList.contains('on'), b === window.__hb]) })"""
# a finger that is not the mouse: touch pointers, as many as wanted, made by hand
FINGER = "([type, id, x, y]) => document.getElementById('stage').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }))"
# A stand-in for the browser's screen wake lock that writes down what the page asks of it. mode: grant, refuse, throw,
# or slow (the answer comes when the test says so).
WAKE_STUB = """(() => {
  const W = window.__wl = { asked: 0, live: 0, released: 0, mode: 'grant', pending: [], last: null };
  const mk = () => ({ released: false, type: 'screen', _l: [], addEventListener(t, f) { if (t === 'release') this._l.push(f); },
    release() { if (!this.released) { this.released = true; W.live--; W.released++; this._l.forEach(f => f()); } return Promise.resolve(); } });
  const grant = () => { const s = mk(); W.live++; W.last = s; return s; };
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request(type) {
    W.asked++; if (type !== 'screen') throw new TypeError('not screen');
    if (W.mode === 'throw') throw new Error('no wake lock today');
    if (W.mode === 'refuse') return Promise.reject(new DOMException('not allowed', 'NotAllowedError'));
    if (W.mode === 'slow') return new Promise(res => W.pending.push(() => res(grant())));
    return Promise.resolve(grant()); } } });
  // the page can be told it is hidden, as when the phone is locked or another app comes forward: a real browser lets go of the lock by itself then
  W.hide = (h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); if (h && W.last) W.last.release(); document.dispatchEvent(new Event('visibilitychange')); };
})()"""
WAKE = "() => Object.assign({ asked: __wl.asked, live: __wl.live, released: __wl.released, rate: __lacuna.clock.rate }, __lacuna.wake)"
async def until(page, js, timeout=90, step=60):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if await page.evaluate(js): return True
        await page.wait_for_timeout(step)
    return False
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        async def fresh(w, h, init=None, **kw):
            ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True, **kw)
            if init: await ctx.add_init_script(init)
            page = await ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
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

        print('hurrying the count along: only while something is held')
        await page.evaluate("() => { __lacuna.awards.reset(); window.__hb = document.querySelector('#seat0 .acts button.hold'); }")
        h0 = await page.evaluate(HOLD)
        check('each side of the table has a button that says to hold it; nothing is held, and the count is at its own pace', h0['rate'] == 0.7 and not h0['hurry'] and h0['btns'] == [['Hold to speed up', False, True], ['Hold to speed up', False, False]], h0)
        await page.mouse.move(445, 313); await page.mouse.down(); await page.wait_for_timeout(80); h1 = await page.evaluate(HOLD)
        await page.mouse.move(300, 150, steps=4); await page.wait_for_timeout(60); h2 = await page.evaluate(HOLD)
        check('a press on the pond, held, runs the count five times as fast as usual and lights both buttons', h1['rate'] == 5 and h1['hurry'] and [x[1] for x in h1['btns']] == [True, True], h1)
        check('for as long as it is held, wherever on the screen it wanders', h2['rate'] == 5 and h2['hurry'] and h2['holds'] == 1, h2)
        await page.mouse.up(); await page.wait_for_timeout(60); h3 = await page.evaluate(HOLD)
        check('and letting go puts the count straight back to its own pace', h3['rate'] == 0.7 and not h3['hurry'] and h3['holds'] == 0 and [x[1] for x in h3['btns']] == [False, False], h3)
        got = await page.evaluate("() => ({ got: Object.keys(__lacuna.awards.store.got), hurried: !!__lacuna.game.hurried })")
        check('the first hold of a game is what earns the achievement for hurrying', 'hurry' in got['got'] and got['hurried'], got)
        box = await page.locator('#seat0 .acts button.hold').bounding_box(); bx, by = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        await page.mouse.move(bx, by); await page.mouse.down(); await page.wait_for_timeout(80); h4 = await page.evaluate(HOLD)
        await page.mouse.move(bx + 260, by - 200, steps=4); await page.wait_for_timeout(60); h5 = await page.evaluate(HOLD)
        await page.mouse.up(); await page.wait_for_timeout(60); h6 = await page.evaluate(HOLD)
        check('the button does the same while it is pressed, and is the same button from press to release, with the same words', h4['rate'] == 5 and h4['btns'][0] == ['Hold to speed up', True, True] and h6['btns'][0] == ['Hold to speed up', False, True], (h4, h6))
        check('a finger that slides off the button is still holding until it lifts', h5['rate'] == 5 and h5['hurry'] and h6['rate'] == 0.7 and not h6['hurry'], (h5, h6))
        await page.locator('#seat1 .acts button.hold').click(); await page.wait_for_timeout(60); h7 = await page.evaluate(HOLD)
        check('a tap on it is a moment and no more: nothing stays switched on', h7['rate'] == 0.7 and not h7['hurry'] and h7['holds'] == 0, h7)
        # two people, a finger each
        await page.evaluate(FINGER, ['pointerdown', 11, 300, 300]); await page.evaluate(FINGER, ['pointerdown', 12, 600, 320]); await page.wait_for_timeout(40); t1 = await page.evaluate(HOLD)
        await page.evaluate(FINGER, ['pointerup', 11, 300, 300]); await page.wait_for_timeout(40); t2 = await page.evaluate(HOLD)
        await page.evaluate(FINGER, ['pointerup', 12, 600, 320]); await page.wait_for_timeout(40); t3 = await page.evaluate(HOLD)
        check('with two fingers down it stays fast until the last one lifts', t1['holds'] == 2 and t1['rate'] == 5 and t2['holds'] == 1 and t2['rate'] == 5 and t3['holds'] == 0 and t3['rate'] == 0.7, (t1, t2, t3))
        await page.evaluate(FINGER, ['pointerdown', 11, 300, 300]); await page.wait_for_timeout(40); c1 = await page.evaluate(HOLD)
        await page.evaluate(FINGER, ['pointercancel', 11, 300, 300]); await page.wait_for_timeout(40); c2 = await page.evaluate(HOLD)
        check('a touch the phone takes away (a call, a swipe from the edge) counts as letting go', c1['rate'] == 5 and c2['rate'] == 0.7 and c2['holds'] == 0, (c1, c2))
        await page.evaluate("() => document.getElementById('stage').focus()")
        await page.keyboard.down('Space'); await page.wait_for_timeout(60); k1 = await page.evaluate(HOLD)
        await page.keyboard.up('Space'); await page.wait_for_timeout(60); k2 = await page.evaluate(HOLD)
        check('at a keyboard the space bar, held, does what a finger does', k1['rate'] == 5 and k1['hurry'] and k2['rate'] == 0.7 and not k2['hurry'], (k1, k2))
        await page.locator('#seat0 .acts button.hold').focus()
        await page.keyboard.down('Enter'); await page.wait_for_timeout(60); k3 = await page.evaluate(HOLD)
        await page.keyboard.up('Enter'); await page.wait_for_timeout(60); k4 = await page.evaluate(HOLD)
        check('and so does Enter, held on the button itself', k3['rate'] == 5 and k4['rate'] == 0.7 and not k4['hurry'], (k3, k4))
        await page.evaluate("() => document.getElementById('stage').focus()"); await page.keyboard.down('Space'); await page.wait_for_timeout(40)
        await page.locator('#menuBtn').focus(); k5 = await page.evaluate(HOLD); await page.keyboard.up('Space'); await page.wait_for_timeout(60); k6 = await page.evaluate("() => ({ rate: __lacuna.clock.rate, hurry: __lacuna.hurry, holds: __lacuna.holds.length, pause: !document.getElementById('pause').hidden })")
        if k6['pause']: await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].find(x => x.textContent.includes('Back to the game')).click()"); await page.wait_for_timeout(80)
        check('the space bar let go after the focus has moved elsewhere still lets go', k5['rate'] == 5 and not k6['hurry'] and k6['holds'] == 0, (k5, k6))
        # whatever takes the screen away lets go of everything
        await page.evaluate(FINGER, ['pointerdown', 11, 300, 300]); await page.wait_for_timeout(40)
        await page.evaluate("() => document.getElementById('menuBtn').click()"); await page.wait_for_timeout(100); m1 = await page.evaluate(HOLD)
        await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].find(x => x.textContent.includes('Back to the game')).click()"); await page.wait_for_timeout(100); m2 = await page.evaluate(HOLD)
        check('opening the menu lets go of it: the count stops there, and comes back at its own pace, not the hurried one', m1['rate'] == 0 and not m1['hurry'] and m1['holds'] == 0 and m2['rate'] == 0.7 and not m2['hurry'], (m1, m2))
        await page.evaluate(FINGER, ['pointerup', 11, 300, 300])
        await page.locator('#menuBtn').focus(); await page.keyboard.press('Space'); await page.wait_for_timeout(120); m3 = await page.evaluate("() => ({ pause: !document.getElementById('pause').hidden, rate: __lacuna.clock.rate, hurry: __lacuna.hurry })")
        check('the space bar on another button is that button\u2019s press, not a hold', m3 == {'pause': True, 'rate': 0, 'hurry': False}, m3)
        await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].find(x => x.textContent.includes('Back to the game')).click()"); await page.wait_for_timeout(100)
        await page.evaluate(FINGER, ['pointerdown', 11, 300, 300]); await page.wait_for_timeout(40)
        await page.evaluate("() => window.dispatchEvent(new Event('blur'))"); await page.wait_for_timeout(40); b1 = await page.evaluate(HOLD)
        check('so does the window losing the screen', b1['rate'] == 0.7 and not b1['hurry'] and b1['holds'] == 0, b1)
        await page.evaluate(FINGER, ['pointerup', 11, 300, 300])
        check('no page errors so far', not errs, errs)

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
        check('Continue, even after closing and reopening the page, plays the count again from the start', z0['done'] is False and not z0['final'] and z0['logn'] <= 1 and z0['say'].startswith('Every flower left') and z0['btn'] == ['Hold to speed up'], z0)
        await page.evaluate("() => __lacuna.rate(14)")
        fin = await until(page, "() => __lacuna.fx.final"); z = await page.evaluate(STATE)
        check('and it ends the same way: every flower to the side the rules give it', fin and z['sides'] == info['owners'] and ' wins, ' in z['say'], z['say'])
        await page.locator('#seat0 .acts button.quiet').click(); await page.wait_for_timeout(300)
        t2 = await page.evaluate("() => ({ items: [...document.querySelectorAll('#mainMenu button')].map(b => b.textContent.trim()), saved: localStorage.getItem('lacuna.save.v1') })")
        check('a finished game is not kept: back at the menu there is nothing to continue', not any('Continue' in x for x in t2['items']) and t2['saved'] is None, t2)
        check('no page errors', not errs, errs); await ctx.close()

        print('held to the very end, and outside the count')
        ctx, page, errs = await fresh(393, 759)
        info = await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12})
        await page.mouse.move(196, 300); await page.mouse.down(); await page.wait_for_timeout(60); await page.mouse.up(); await page.wait_for_timeout(60)
        pre = await page.evaluate("() => ({ hurry: __lacuna.hurry, holds: __lacuna.holds.length, hold: document.querySelectorAll('.acts button.hold').length })")
        check('before the count there is nothing to hold: no button, and a press on the pond hurries nothing', pre == {'hurry': False, 'holds': 0, 'hold': 0}, pre)
        await page.evaluate("() => { __lacuna.runCount(); }"); await page.wait_for_timeout(300)
        one = await page.evaluate("() => [...document.querySelectorAll('.seat .acts button')].map(b => b.textContent)")
        check('against the computer the button is on the player\u2019s side only', one == ['Hold to speed up'], one)
        # a real finger, through the browser's own touch handling: on the button, on the pond, and on the seat's words, sliding about before it lifts
        cdp = await ctx.new_cdp_session(page)
        async def touch(kind, pts): await cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for (i, x, y) in pts]})
        await page.evaluate("() => { window.__ev = []; for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'contextmenu']) window.addEventListener(t, e => __ev.push(t + ':' + (e.pointerType || '')), true); }")
        box = await page.locator('#seat0 .acts button.hold').bounding_box(); say = await page.locator('#seat0 .say').bounding_box(); rows = []
        for (x, y) in ((box['x'] + box['width'] / 2, box['y'] + box['height'] / 2), (196, 330), (say['x'] + 40, say['y'] + 12)):
            await touch('touchStart', [(1, x, y)]); await page.wait_for_timeout(700); a = await page.evaluate(HOLD)
            for k in range(1, 9): await touch('touchMove', [(1, x + k * 6, y - k * 9)]); await page.wait_for_timeout(16)
            await page.wait_for_timeout(80); m = await page.evaluate(HOLD)
            await touch('touchEnd', []); await page.wait_for_timeout(100); z2 = await page.evaluate(HOLD)
            rows.append((a['rate'], m['rate'], z2['rate'], z2['holds']))
        ev = await page.evaluate("() => __ev")
        check('a real finger pressed long on the button, on the pond or on the seat\u2019s words hurries the count, keeps hurrying it as it slides, and stops when it lifts', rows == [(5, 5, 0.7, 0)] * 3, rows)
        check('the browser never takes such a touch away for a scroll or a menu of its own', ev == ['pointerdown:touch', 'pointerup:touch'] * 3, ev)
        t0 = time.time(); await page.mouse.move(196, 300); await page.mouse.down()
        fin = await until(page, "() => __lacuna.fx.final", timeout=80); took = time.time() - t0
        e1 = await page.evaluate(HOLD); z = await page.evaluate(STATE)
        check('held down for the rest of it, the count is over in %.0f s (a minute and more at its own pace) and still ends right' % took, fin and took < 30 and z['sides'] == info['owners'] and ' wins, ' in z['say'], (took, z['say']))
        check('the count being over lets go by itself: nothing is hurried, and the buttons are the ones for a finished game', not e1['hurry'] and e1['holds'] == 0 and e1['btns'] == [] and z['btn'] == ['Play again', 'Menu'], (e1, z['btn']))
        await page.mouse.up(); await page.wait_for_timeout(200)
        e2 = await page.evaluate("() => ({ phase: __lacuna.game.state.phase, final: __lacuna.fx.final, sel: !!__lacuna.ui.sel, title: !document.getElementById('title').hidden })")
        check('and the finger lifting afterwards does nothing at all', e2 == {'phase': 'over', 'final': True, 'sel': False, 'title': False}, e2)
        check('no page errors', not errs, errs); await ctx.close()

        print('keeping the screen awake while the count plays')
        ctx, page, errs = await fresh(393, 759, init=WAKE_STUB)
        info = await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12})
        w0 = await page.evaluate(WAKE)
        check('while pawns are being placed the page asks nothing of the screen', w0['asked'] == 0 and not w0['want'], w0)
        await page.evaluate("() => { __lacuna.wakeAfter(700); __lacuna.runCount(); }"); await page.wait_for_timeout(120); w1 = await page.evaluate(WAKE)
        check('when the count starts it asks the browser to keep the screen on, once, and holds what it is given', w1['asked'] == 1 and w1['live'] == 1 and w1['want'] and w1['held'], w1)
        await page.locator('#menuBtn').click(); await page.wait_for_timeout(120); w2 = await page.evaluate(WAKE)
        check('paused behind the menu, it gives the screen back', w2['live'] == 0 and not w2['want'] and not w2['held'] and w2['rate'] == 0, w2)
        await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].find(x => x.textContent.includes('Back to the game')).click()"); await page.wait_for_timeout(120); w3 = await page.evaluate(WAKE)
        check('and asks again when the count carries on', w3['asked'] == 2 and w3['live'] == 1 and w3['held'] and w3['rate'] == 0.7, w3)
        await page.evaluate("() => __wl.hide(true)"); await page.wait_for_timeout(120); w4 = await page.evaluate(WAKE)
        await page.evaluate("() => __wl.hide(false)"); await page.wait_for_timeout(120); w5 = await page.evaluate(WAKE)
        check('the phone locked or another app in front: the browser lets go, the count waits', w4['live'] == 0 and not w4['held'] and w4['rate'] == 0 and w4['asked'] == 2, w4)
        check('back on screen, the count goes on and the page asks once more', w5['asked'] == 3 and w5['live'] == 1 and w5['held'] and w5['rate'] == 0.7, w5)
        await page.mouse.move(196, 300); await page.mouse.down(); await page.wait_for_timeout(60); w6 = await page.evaluate(WAKE); await page.mouse.up()
        check('hurrying the count does not ask twice for what is already held', w6['asked'] == 3 and w6['live'] == 1 and w6['rate'] == 5, w6)
        await page.evaluate("() => __lacuna.rate(14)")
        fin = await until(page, "() => __lacuna.fx.final"); await page.wait_for_timeout(100); w7 = await page.evaluate(WAKE)
        check('when the count ends the screen is kept on a little longer, to read how it came out', fin and w7['live'] == 1 and w7['held'] and w7['lingering'], w7)
        await page.wait_for_timeout(900); w8 = await page.evaluate(WAKE)
        check('and then given back for good', w8['live'] == 0 and not w8['held'] and not w8['want'] and not w8['lingering'] and w8['asked'] == 3, w8)
        check('no page errors', not errs, errs); await ctx.close()

        ctx, page, errs = await fresh(393, 759, init=WAKE_STUB)
        await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12})
        await page.evaluate("() => { __lacuna.runCount(); __lacuna.rate(14); }")
        fin = await until(page, "() => __lacuna.fx.final"); await page.wait_for_timeout(100); a1 = await page.evaluate(WAKE)
        await page.locator('#seat0 .acts button.go').click(); await page.wait_for_timeout(200); a2 = await page.evaluate(WAKE)
        check('Play again during that little while gives the screen back at once', a1['live'] == 1 and a1['lingering'] and a2['live'] == 0 and not a2['lingering'] and not a2['want'], (a1, a2))
        await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12})
        await page.evaluate("() => { __lacuna.runCount(); }"); await page.wait_for_timeout(120); a3 = await page.evaluate(WAKE)
        await page.locator('#menuBtn').click(); await page.wait_for_timeout(100)
        await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].find(x => x.textContent.includes('Leave this game')).click()"); await page.wait_for_timeout(200); a4 = await page.evaluate("() => ({ asked: __wl.asked, live: __wl.live, want: __lacuna.wake.want, held: __lacuna.wake.held })")
        check('leaving in the middle of a count gives it back too', a3['live'] == 1 and a4['live'] == 0 and not a4['want'] and not a4['held'], (a3, a4))
        await page.evaluate("() => { __wl.asked = 0; }")
        await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12}); await page.wait_for_timeout(80)
        await page.evaluate("() => document.getElementById('stage').focus()"); await page.keyboard.down('Space'); await page.wait_for_timeout(60)
        a5 = await page.evaluate("() => ({ asked: __wl.asked, live: __wl.live, want: __lacuna.wake.want, hurry: __lacuna.hurry, holds: __lacuna.holds.length })"); await page.keyboard.up('Space')
        check('the next game, with that abandoned count behind it, asks nothing of the screen and has nothing to hurry until its own count', a5 == {'asked': 0, 'live': 0, 'want': False, 'hurry': False, 'holds': 0}, a5)
        # a browser that says no, one that throws, one that takes its time, and one with no such thing
        for mode, words in (('refuse', 'a browser that refuses'), ('throw', 'a browser that trips over the question')):
            await page.evaluate("(m) => { __wl.mode = m; __wl.asked = 0; }", mode)
            await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12})
            await page.evaluate("() => { __lacuna.runCount(); }"); await page.wait_for_timeout(150); r1 = await page.evaluate(WAKE)
            await page.mouse.move(196, 300); await page.mouse.down(); await page.wait_for_timeout(80); r2 = await page.evaluate(WAKE); await page.mouse.up()
            await page.evaluate("() => __lacuna.rate(14)"); fin = await until(page, "() => __lacuna.fx.final")
            check('%s: the count plays on regardless, the page asks again at the next touch, and nothing breaks' % words, fin and r1['asked'] == 1 and not r1['held'] and r1['rate'] == 0.7 and r2['asked'] == 2 and r2['rate'] == 5 and not errs, (r1, r2, errs))
        await page.evaluate("() => { __wl.mode = 'slow'; __wl.asked = 0; __wl.pending = []; }")
        await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12})
        await page.evaluate("() => { __lacuna.runCount(); }"); await page.wait_for_timeout(120); s1 = await page.evaluate(WAKE)
        await page.evaluate("() => __lacuna.toTitle()"); await page.wait_for_timeout(60)
        await page.evaluate("() => __wl.pending.forEach(f => f())"); await page.wait_for_timeout(80); s2 = await page.evaluate("() => ({ live: __wl.live, released: __wl.released > 0, want: __lacuna.wake.want, held: __lacuna.wake.held, asking: __lacuna.wake.asking })")
        check('a browser slow to answer, answering after the game was left: what it grants is handed straight back', s1['asking'] and s1['asked'] == 1 and s2 == {'live': 0, 'released': True, 'want': False, 'held': False, 'asking': False}, (s1, s2))
        check('no page errors', not errs, errs); await ctx.close()

        ctx, page, errs = await fresh(393, 759, init="Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined });")
        info = await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12})
        await page.evaluate("() => { __lacuna.runCount(); __lacuna.rate(14); }"); await page.wait_for_timeout(100); n1 = await page.evaluate("() => Object.assign({ api: typeof navigator.wakeLock }, __lacuna.wake)")
        fin = await until(page, "() => __lacuna.fx.final"); z = await page.evaluate(STATE)
        check('a browser with no such thing: the count runs just the same, to the same end', n1['api'] == 'undefined' and not n1['held'] and fin and z['sides'] == info['owners'] and not errs, (n1, errs))
        await ctx.close()

        ctx, page, errs = await fresh(393, 759)
        await page.evaluate(PLAY, {'mode': 'ai', 'pawns': 12})
        await page.evaluate("() => { __lacuna.runCount(); }"); await page.wait_for_timeout(400); real = await page.evaluate("() => Object.assign({ api: typeof navigator.wakeLock }, __lacuna.wake)")
        check('and with nothing standing in for it, this Chrome grants the real thing for the count', real['api'] == 'object' and real['held'] and real['want'] and not errs, (real, errs))
        await ctx.close()

        print('the button to hold, on every shape of screen')
        FIT = """() => [...document.querySelectorAll('.seat .acts')].map(a => { const b = a.querySelector('button.hold'); if (!b) return null; const A = a.getBoundingClientRect(), B = b.getBoundingClientRect(), fs = parseFloat(getComputedStyle(b).fontSize), turned = Math.abs(Math.sin(__lacuna.layout.seats[+a.parentNode.id.slice(-1)].rot)) > 0.5;
          const across = turned ? B.height : B.width, tall = turned ? B.width : B.height, rg = document.createRange(); rg.selectNodeContents(b);
          const rows = new Set([...rg.getClientRects()].map(q => Math.round((turned ? q.left : q.top) / 4)));      // one entry for each line its words are on
          return { inside: B.left >= A.left - 1 && B.right <= A.right + 1 && B.top >= A.top - 1 && B.bottom <= A.bottom + 1, across: Math.round(across), tall: Math.round(tall), lines: rows.size, clipped: b.scrollWidth > b.clientWidth + 1, text: b.textContent }; })"""
        for (w, h, tag) in ((320, 568, 'small phone'), (360, 520, 'small embed'), (375, 647, 'iPhone SE'), (393, 852, 'phone'), (852, 393, 'phone on its side'), (540, 720, 'one Duo screen'), (900, 860, 'near-square window'), (820, 1180, 'iPad'), (1180, 820, 'iPad on its side'), (1366, 1024, 'big iPad on its side'), (1440, 800, 'laptop window')):
            problems = []; seen = []; one_line = {'phone', 'phone on its side', 'iPad', 'laptop window'}; two_lines = {'small phone', 'near-square window'}
            for mode in ('ai', '2p'):
                ctx, page, errs = await fresh(w, h)
                await page.evaluate(PLAY, {'mode': mode, 'pawns': 12}); await page.evaluate("() => { __lacuna.runCount(); }"); await page.wait_for_timeout(250)
                fit = await page.evaluate(FIT); want = 2 if await page.evaluate("() => __lacuna.layout.seats[1].rot !== 0 || __lacuna.game.mode === '2p'") and mode == '2p' else 1
                got = [f for f in fit if f]
                if len(got) != want: problems.append((mode, 'buttons', len(got), want))
                for f in got:
                    seen.append(f['lines'])
                    if not f['inside'] or f['clipped'] or f['tall'] < 44 or f['lines'] > 2 or f['text'] != 'Hold to speed up': problems.append((mode, f))
                if errs: problems.append((mode, errs))
                await ctx.close()
            if tag in one_line and max(seen) != 1: problems.append(('expected one line', seen))
            if tag in two_lines and max(seen) != 2: problems.append(('expected two lines somewhere', seen))
            check('%s (%d\u00d7%d): it fits its row for one player and for two, on %s, at least 44 px to press' % (tag, w, h, 'one line' if max(seen) == 1 else 'two lines where the row is narrow'), not problems and seen, problems)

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
