# The settings sheet: the computer's six levels, who places first, how fast the count plays, sound; and that what is
# chosen there is what the game then does and what is still chosen after the page is opened again.
import asyncio, pathlib, json, sys
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
ok = 0; bad = 0
def check(name, cond, detail=''):
    global ok, bad
    if cond: ok += 1; print('  ok   ' + name)
    else: bad += 1; print('  FAIL ' + name + ('  -> ' + str(detail)[:500] if detail != '' else ''))
SHEET = """() => { const q = (s) => [...document.querySelectorAll(s)], pressed = (id) => q('#' + id + ' button').filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent);
  return { open: !document.querySelector('#settings').hidden, levels: q('#levels button').length, lit: q('#levels button.lit').length, on: q('#levels button').findIndex(b => b.classList.contains('on')) + 1,
    name: document.querySelector('#levelName').textContent, say: document.querySelector('#levelSay').textContent, first: pressed('segFirst'), pace: pressed('segPace'), sound: pressed('segSound'),
    prefs: JSON.parse(JSON.stringify(__lacuna.prefs)), kept: JSON.parse(localStorage.getItem('lacuna.prefs.v1') || 'null'), menu: q('#mainMenu button').map(b => b.textContent.trim()) }; }"""
CLICK = "(a) => [...document.querySelectorAll(a[0] + ' button')].find(b => b.textContent.trim().startsWith(a[1])).click()"
# a finished-placing game, set up directly, ready for the count
FILL = """(mode) => { const L = __lacuna.logic; __lacuna.start(mode, { start: 0 }); const g = __lacuna.game.state; L.takeBonus(g, L.chooseBonus(g, Math.random));
  while (g.phase === 'place') { const m = L.chooseMove(g, 1, Math.random); L.place(g, m.i, m.j, m.t); } __lacuna.resetView(); __lacuna.refresh(); }"""
async def main():
    async with async_playwright() as p:
        br = await launch(p)
        ctx = await br.new_context(viewport={'width': 393, 'height': 759}, device_scale_factor=2, has_touch=True)
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await page.goto(URL); await page.wait_for_timeout(400)

        print('from the title')
        s = await page.evaluate(SHEET)
        check('the title lists the games, then How to play and Settings; One player names the level it will play at', s['menu'][:2] == ['Two players', 'One playermedium'] and s['menu'][2].startswith('Daily game') and s['menu'][3:] == ['How to play', 'Settings'], s['menu'])
        await page.evaluate(CLICK, ['#mainMenu', 'Settings']); await page.wait_for_timeout(150)
        s = await page.evaluate(SHEET)
        check('Settings opens with six levels, the third chosen and lit up to there', s['open'] and s['levels'] == 6 and s['on'] == 3 and s['lit'] == 3 and s['name'] == 'Medium.', s)
        check('and with the other three as they start out: take turns, a slow count, sound on', s['first'] == ['Take turns'] and s['pace'] == ['Slow'] and s['sound'] == ['On'], s)
        says = []
        for k in range(6):
            await page.locator('#levels button').nth(k).click(); await page.wait_for_timeout(40)
            t = await page.evaluate(SHEET); says.append((t['name'], t['say'], t['on'], t['lit'], t['prefs']['skill']))
        check('each level has its own name and says how it plays', len(set(x[0] for x in says)) == 6 and len(set(x[1] for x in says)) == 6 and all(len(x[1]) > 20 for x in says) and [x[2] for x in says] == [1, 2, 3, 4, 5, 6] and [x[3] for x in says] == [1, 2, 3, 4, 5, 6] and [x[4] for x in says] == [1, 2, 3, 4, 5, 6], says)
        box = await page.evaluate("() => { const r = [...document.querySelectorAll('#levels button, .seg button')].map(b => b.getBoundingClientRect()); return { small: r.filter(x => x.width < 40 || x.height < 40).length, out: r.filter(x => x.left < 12 || x.right > innerWidth - 12).length, n: r.length }; }")
        check('every control is at least 40 points across and clear of the screen edges (%d controls)' % box['n'], box['small'] == 0 and box['out'] == 0 and box['n'] == 17, box)
        await page.screenshot(path=str(SHOTS / 'settings_master.png'))
        await page.keyboard.press('Escape'); await page.wait_for_timeout(120)
        s = await page.evaluate(SHEET)
        check('Escape closes it; the title now says One player is against the top level, and the choice is kept', not s['open'] and s['menu'][1] == 'One playermaster' and s['kept']['skill'] == 6, (s['open'], s['menu'], s['kept']))

        print('who places first')
        async def starts(mode, n):
            out = []
            for k in range(n): out.append(await page.evaluate("(m) => { __lacuna.start(m, {}); const s = __lacuna.game.state.start; __lacuna.toTitle(); return s; }", mode))
            return out
        await page.evaluate(CLICK, ['#mainMenu', 'Settings']); await page.evaluate(CLICK, ['#segFirst', 'You']); await page.evaluate("() => document.querySelector('#settings .close').click()")
        a = await starts('ai', 6)
        await page.evaluate(CLICK, ['#mainMenu', 'Settings']); await page.evaluate(CLICK, ['#segFirst', 'The computer']); await page.evaluate("() => document.querySelector('#settings .close').click()")
        b = await starts('ai', 6); two = await starts('2p', 24)
        await page.evaluate(CLICK, ['#mainMenu', 'Settings']); await page.evaluate(CLICK, ['#segFirst', 'Take turns']); await page.evaluate("() => document.querySelector('#settings .close').click()")
        c = await starts('ai', 6)
        check('You: the player starts every game against the computer. The computer: it does', a == [0] * 6 and b == [1] * 6, (a, b))
        check('Take turns: they swap every game', all(c[k] != c[k + 1] for k in range(5)), c)
        check('two-player games are not affected: either side may start (%d gold, %d silver of 24)' % (two.count(0), two.count(1)), 4 <= two.count(0) <= 20, two)
        again = await page.evaluate("""async () => { const L = __lacuna.logic, out = []; __lacuna.start('2p', { start: 0 });
          for (let n = 0; n < 4; n++) { const g = __lacuna.game.state; out.push(g.start); L.takeBonus(g, L.chooseBonus(g, Math.random)); while (g.phase === 'place') { const m = L.chooseMove(g, 0, Math.random); L.place(g, m.i, m.j, m.t); }
            L.resolveAll(g); __lacuna.resetView(); __lacuna.fx.final = true; __lacuna.refresh(); await new Promise(r => setTimeout(r, 60)); [...document.querySelectorAll('#seat0 .acts button')].find(b => b.textContent === 'Play again').click(); await new Promise(r => setTimeout(r, 60)); }
          return out; }""")
        check('Play again across the table swaps who starts', again == [0, 1, 0, 1], again)

        print('in a game')
        await page.evaluate("() => __lacuna.toTitle()"); await page.evaluate(FILL, 'ai'); await page.evaluate("() => __lacuna.runCount()"); await page.wait_for_timeout(700)
        r1 = await page.evaluate("() => __lacuna.clock.rate")
        await page.locator('#menuBtn').click(); await page.wait_for_timeout(120)
        rows = await page.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].map(b => b.textContent.trim())")
        check('the menu in a game has a Settings row, in place of the old Sound and Computer rows, and one for the achievements', [r for r in rows if not r.startswith('Achievements')] == ['Back to the game', 'How to play', 'Settings', 'Start overnew scatter', 'Leave this game'] and [r.split(' of ')[1] for r in rows if r.startswith('Achievements')] == [str(await page.evaluate('() => __lacuna.awards.list.length'))], rows)
        await page.evaluate(CLICK, ['#pauseMenu', 'Settings']); await page.wait_for_timeout(120)
        s = await page.evaluate(SHEET); r0 = await page.evaluate("() => __lacuna.clock.rate")
        check('opened from there it shows the level this game is being played at, and the count waits behind it (it was running slow, at %.1f)' % r1, s['open'] and s['on'] == 6 and r0 == 0 and r1 == 0.7, (s['on'], r0, r1))
        await page.locator('#levels button').nth(1).click(); await page.evaluate(CLICK, ['#segPace', 'Quick']); await page.wait_for_timeout(60)
        g = await page.evaluate("() => ({ skill: __lacuna.game.skill, saved: JSON.parse(localStorage.getItem('lacuna.save.v1')).skill, pref: __lacuna.prefs.skill, rate: __lacuna.clock.rate })")
        check('changing the level there changes it for the game in hand, and in the saved copy of it', g == {'skill': 2, 'saved': 2, 'pref': 2, 'rate': 0}, g)
        await page.evaluate("() => document.querySelector('#settings .close').click()"); await page.wait_for_timeout(80)
        rq = await page.evaluate("() => __lacuna.clock.rate")
        hb = await page.locator('#seat0 .acts button.hold').bounding_box()
        await page.mouse.move(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2); await page.mouse.down(); await page.wait_for_timeout(60); rh = await page.evaluate("() => __lacuna.clock.rate")
        await page.mouse.up(); await page.wait_for_timeout(60); rq2 = await page.evaluate("() => __lacuna.clock.rate")
        await page.locator('#menuBtn').click(); await page.evaluate(CLICK, ['#pauseMenu', 'Settings']); await page.evaluate(CLICK, ['#segPace', 'Steady']); await page.evaluate("() => document.querySelector('#settings .close').click()"); await page.wait_for_timeout(80)
        rs = await page.evaluate("() => __lacuna.clock.rate")
        check('the count picks up again at the pace chosen: quick %.1f, steady %.1f; holding the button still overrides it (%.0f), and letting go gives the chosen pace back (%.1f)' % (rq, rs, rh, rq2), rq == 1.8 and rs == 1 and rh == 5 and rq2 == 1.8, (rq, rs, rh, rq2))

        print('the level chosen is the level played')
        seen = await page.evaluate("""async () => { const AI = __lacuna.ai, real = AI.thinkAbout, got = []; AI.thinkAbout = function (st, level, rng, opts) { got.push([level, opts && opts.ms]); return real.call(AI, st, level, rng, opts); };
          for (const lv of [1, 4, 6]) { __lacuna.prefs.skill = lv; __lacuna.start('ai', { start: 1 }); const t0 = performance.now(); while (__lacuna.game.state.pawns.length < 1 && performance.now() - t0 < 9000) await new Promise(r => setTimeout(r, 50)); }
          AI.thinkAbout = real; return got; }""")
        check('the computer thinks at the level set, with a time limit on the top one', [x[0] for x in seen] == [1, 4, 6] and all(x[1] and x[1] <= 2000 for x in seen), seen)

        print('kept between visits')
        await page.evaluate("() => __lacuna.toTitle()"); await page.evaluate(CLICK, ['#mainMenu', 'Settings']); await page.locator('#levels button').nth(4).click(); await page.evaluate(CLICK, ['#segSound', 'Off']); await page.evaluate(CLICK, ['#segFirst', 'You']); await page.wait_for_timeout(60)
        await page.reload(); await page.wait_for_timeout(400)
        await page.evaluate(CLICK, ['#mainMenu', 'Settings']); await page.wait_for_timeout(100)
        s = await page.evaluate(SHEET)
        check('after opening the page again: level five, the player first, the steady count chosen, sound off', s['on'] == 5 and s['name'] == 'Expert.' and s['first'] == ['You'] and s['pace'] == ['Steady'] and s['sound'] == ['Off'], s)
        # a visitor from before there were six levels: "hard" was level 2 of 0..2, and they have a game saved on "easy"
        old_state = await page.evaluate("() => { __lacuna.start('ai', { start: 0 }); return JSON.stringify(__lacuna.game.state); }")
        ctx2 = await br.new_context(viewport={'width': 393, 'height': 759}, device_scale_factor=2, has_touch=True)
        await ctx2.add_init_script("if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lacuna.prefs.v1', JSON.stringify({ sound: true, level: 2, lastStart: 0 })); localStorage.setItem('lacuna.save.v1', JSON.stringify({ state: %s, mode: 'ai', level: 0 })); }" % old_state)
        pg = await ctx2.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(400)
        s = await pg.evaluate(SHEET)
        await pg.evaluate(CLICK, ['#mainMenu', 'Continue']); await pg.wait_for_timeout(200)
        g = await pg.evaluate("() => ({ skill: __lacuna.game.skill, phase: __lacuna.game.state.phase, saved: JSON.parse(localStorage.getItem('lacuna.save.v1')) })")
        check('settings and a saved game from before the six levels carry over: hard is now Expert, and the game saved on easy plays on at level two',
              s['prefs']['skill'] == 5 and s['menu'][2] == 'One playerexpert' and 'level' not in s['prefs'] and g['skill'] == 2 and g['phase'] == 'bonus' and g['saved'].get('skill') == 2 and 'level' not in g['saved'], (s['prefs'], s['menu'], g['skill'], g['phase'], {k: v for k, v in g['saved'].items() if k != 'state'}))
        # a visitor from before slow became the usual pace: "steady" sits in their settings, but they never chose it
        ctx4 = await br.new_context(viewport={'width': 393, 'height': 759}, device_scale_factor=2, has_touch=True)
        await ctx4.add_init_script("if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lacuna.prefs.v1', JSON.stringify({ sound: true, skill: 4, first: 'you', pace: 1, lastStart: 0, aiStart: 1 })); }")
        pg4 = await ctx4.new_page(); pg4.on('pageerror', lambda e: errs.append(str(e)))
        await pg4.goto(URL); await pg4.wait_for_timeout(400)
        await pg4.evaluate(CLICK, ['#mainMenu', 'Settings']); await pg4.wait_for_timeout(100)
        s = await pg4.evaluate(SHEET)
        await pg4.evaluate(CLICK, ['#segPace', 'Steady']); await pg4.wait_for_timeout(60)
        s2 = await pg4.evaluate(SHEET)
        check('a pace nobody picked becomes slow, with the rest of the settings kept; picked afterwards, it is kept as picked', s['pace'] == ['Slow'] and s['on'] == 4 and s['first'] == ['You'] and s2['pace'] == ['Steady'] and s2['kept']['pace'] == 1 and s2['kept']['paceSet'] is True, (s['pace'], s['on'], s['first'], s2['pace'], s2['kept']))
        print('narrow screens')
        for (w, h) in [(320, 568), (360, 640), (375, 667)]:
            c3 = await br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True)
            p3 = await c3.new_page(); p3.on('pageerror', lambda e: errs.append(str(e)))
            await p3.goto(URL); await p3.wait_for_timeout(300)
            await p3.evaluate(CLICK, ['#mainMenu', 'Settings']); await p3.wait_for_timeout(120)
            r = await p3.evaluate("""() => { const out = []; for (const g of document.querySelectorAll('#settings .seg, #settings .levels')) { const a = g.getBoundingClientRect();
              if (a.left < 8 || a.right > innerWidth - 8) out.push(g.id + ' runs to ' + Math.round(a.right) + ' of ' + innerWidth);
              for (const b of g.children) { const r = b.getBoundingClientRect(); if (r.right > a.right + 0.5 || r.left < a.left - 0.5) out.push(g.id + ': "' + (b.textContent || b.getAttribute('aria-label')) + '" spills out of its row'); if (b.scrollWidth > b.clientWidth + 1) out.push(g.id + ': "' + b.textContent + '" is cut off'); if (r.height < 40 || r.width < 40) out.push(g.id + ': a control of ' + Math.round(r.width) + 'x' + Math.round(r.height)); } }
              const sh = document.querySelector('#settings'); if (sh.scrollWidth > sh.clientWidth + 1) out.push('the sheet scrolls sideways'); return out; }""")
            check('at %d points wide every row of choices fits' % w, r == [], r)
            await c3.close()
        check('no page errors', not errs, errs)
        await br.close()
    print('\n%d passed, %d failed' % (ok, bad)); sys.exit(1 if bad else 0)
asyncio.run(main())
