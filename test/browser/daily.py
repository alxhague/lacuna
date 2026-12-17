# The daily game: one pond a day, the same for everyone, against the computer on Medium; and what the page remembers
# of it.
import asyncio, pathlib, json, sys
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
ok = 0; bad = 0
def check(name, cond, detail=''):
    global ok, bad
    if cond: ok += 1; print('  ok   ' + name)
    else: bad += 1; print('  FAIL ' + name + ('  -> ' + str(detail)[:500] if detail != '' else ''))
MENU = "() => [...document.querySelectorAll('#mainMenu button')].map(b => b.textContent.trim())"
CLICK = "(a) => [...document.querySelectorAll(a[0] + ' button')].find(b => b.textContent.trim().startsWith(a[1])).click()"
GAME = "() => { const G = __lacuna.game, g = G.state; return { mode: G.mode, skill: G.skill, daily: G.daily, seed: g.seed, start: g.start, phase: g.phase, turn: g.turn, pawns: g.pawns.map(p => [p.x, p.y, p.p]), flowers: g.flowers.map(f => [f.x, f.y, f.c]), held: g.flowers.filter(f => f.how === 'bonus').map(f => f.c) }; }"
# Plays today's daily game through to the result. The player's choices come from `seed`, so two people given the same
# seed make exactly the same moves; everything the computer does is the page's own doing.
PLAY = """async (cfg) => { const L = __lacuna.logic, rng = L.mulberry32(cfg.seed), sleep = ms => new Promise(r => setTimeout(r, ms)), t0 = performance.now();
  if (cfg.fresh) __lacuna.daily.start();
  for (;;) { const G = __lacuna.game, g = G.state;
    if (performance.now() - t0 > 90000) return { stuck: g.phase };
    if (g.phase === 'over') { if (__lacuna.fx.final) break; if (__lacuna.clock.rate && __lacuna.clock.rate < 5) __lacuna.rate(8); await sleep(60); continue; }
    if (g.turn !== 0 || __lacuna.ui.lock || performance.now() < __lacuna.fx.pourUntil) { await sleep(40); continue; }
    if (g.phase === 'bonus') { const q = __lacuna.offerScreen(cfg.color); const cv = document.querySelector('#stage');
      for (const type of ['pointerdown', 'pointerup']) cv.dispatchEvent(new PointerEvent(type, { clientX: q.x, clientY: q.y, pointerId: 1, isPrimary: true, bubbles: true, pointerType: 'touch' }));
      await sleep(60); document.querySelector('#seat0 .acts button.go').click(); await sleep(60); continue; }
    if (g.phase === 'place') { if (cfg.stopAt != null && g.pawns.length >= cfg.stopAt) break; const m = L.chooseMove(g, 0, rng); __lacuna.commit(m.i, m.j, m.t); await sleep(30); continue; }
    await sleep(40); }
  const G = __lacuna.game, g = G.state, sc = g.phase === 'over' ? L.score(g) : null;
  return { pawns: g.pawns.map(p => [p.x, p.y, p.p]), bonus: g.flowers.filter(f => f.how === 'bonus').map(f => f.c), score: sc && { winner: sc.winner, colors: sc.colorsWon }, say: document.querySelector('#seat0 .say').textContent, record: __lacuna.daily.record(__lacuna.daily.today()) }; }"""
async def person(br, date, w=890, h=626):
    ctx = await br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=True)
    page = await ctx.new_page(); page.errs = []
    page.on('pageerror', lambda e: page.errs.append(str(e)))
    await page.goto(URL); await page.wait_for_timeout(350)
    await page.evaluate("(d) => { __lacuna.daily.pretend(d); __lacuna.toTitle(); }", date)
    return page
async def main():
    async with async_playwright() as p:
        br = await launch(p)
        A_DAY, B_DAY = '2026-12-18', '2026-12-19'
        ann = await person(br, A_DAY); ben = await person(br, A_DAY, 393, 759)

        print('on the title')
        real = await (await person(br, None)).evaluate("() => ({ menu: [...document.querySelectorAll('#mainMenu button')].map(b => b.textContent.trim()), today: __lacuna.daily.today(), label: __lacuna.daily.label(__lacuna.daily.today()), now: new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0') })")
        check('a Daily game row shows the date where the player is (%s)' % real['label'], real['today'] == real['now'] and real['menu'] == ['Two players', 'One playermedium', 'Daily game' + real['label'], 'How to play', 'Settings'], real)
        menu = await ann.evaluate(MENU)
        check('with the date set to 18 December for this test it reads Dec 18', menu[2] == 'Daily gameDec 18', menu)

        print('the same pond for everyone')
        await ann.evaluate("() => { __lacuna.prefs.skill = 6; __lacuna.prefs.first = 'you'; }")          # their own settings must not matter
        before = await ann.evaluate("() => [__lacuna.prefs.lastStart, __lacuna.prefs.aiStart]")
        await ann.evaluate(CLICK, ['#mainMenu', 'Daily game']); await ben.evaluate(CLICK, ['#mainMenu', 'Daily game']); await ann.wait_for_timeout(200)
        a = await ann.evaluate(GAME); b = await ben.evaluate(GAME)
        check('it is a one-player game on Medium whatever level Settings holds', a['mode'] == 'ai' and a['skill'] == 3 and a['daily'] == A_DAY and b['skill'] == 3, (a['mode'], a['skill'], a['daily']))
        check('two people on the same day get the same scatter, flower for flower, and the same side placing first', a['flowers'] == b['flowers'] and a['seed'] == b['seed'] and a['start'] == b['start'] and len(a['flowers']) == 49, (a['seed'], b['seed'], a['start'], b['start']))
        after = await ann.evaluate("() => [__lacuna.prefs.lastStart, __lacuna.prefs.aiStart]")
        check('and it leaves alone whose turn it is to start their other games', before == after, (before, after))
        other = await person(br, B_DAY); await other.evaluate(CLICK, ['#mainMenu', 'Daily game']); await other.wait_for_timeout(150); c = await other.evaluate(GAME)
        check('the next day it is a different pond, and the other side places first', c['flowers'] != a['flowers'] and c['start'] == 1 - a['start'] and c['daily'] == B_DAY, (a['start'], c['start']))
        starts = await ann.evaluate("() => ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'].map(d => __lacuna.daily.starts(d))")
        seeds = await ann.evaluate("() => { const s = new Set(); for (let d = 1; d <= 28; d++) for (let m = 1; m <= 12; m++) s.add(__lacuna.daily.seed('2027-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'))); return s.size; }")
        check('who starts alternates day by day across a month end and a year end, and every day has its own seed (%d of 336)' % seeds, starts in ([0, 1, 0, 1, 0, 1], [1, 0, 1, 0, 1, 0]) and seeds == 336, (starts, seeds))

        print('the same computer for everyone')
        you_first = A_DAY if a['start'] == 0 else B_DAY; it_first = B_DAY if a['start'] == 0 else A_DAY
        runs = {}
        for day in (you_first, it_first):
            p1 = await person(br, day); p2 = await person(br, day, 1024, 768); p3 = await person(br, day)
            r1, r2, r3 = await asyncio.gather(p1.evaluate(PLAY, {'seed': 7, 'color': 2, 'fresh': True}), p2.evaluate(PLAY, {'seed': 7, 'color': 2, 'fresh': True}), p3.evaluate(PLAY, {'seed': 8, 'color': 2, 'fresh': True}))
            runs[day] = (r1, r2, r3, p1)
            who = 'the player' if day == you_first else 'the computer'
            check('%s places first: two people who make the same moves get the same game, pawn for pawn, and the same result (%s)' % (who, r1.get('say')), 'pawns' in r1 and r1['pawns'] == r2['pawns'] and len(r1['pawns']) == 12 and r1['score'] == r2['score'] and r1['bonus'] == r2['bonus'], (r1.get('stuck'), r2.get('stuck'), r1.get('say'), r2.get('say')))
            check('    a third who plays differently gets a different game on the same pond', 'pawns' in r3 and r3['pawns'] != r1['pawns'], r3.get('stuck'))
            for pg in (p2, p3): await pg.context.close()
        r_it = runs[it_first][0]; r_it3 = runs[it_first][2]
        check('when the computer places first, the flower it takes is the same for everyone (color %s)' % r_it['bonus'], r_it['bonus'] == r_it3['bonus'] and len(r_it['bonus']) == 1, (r_it['bonus'], r_it3['bonus']))

        print('what the page keeps')
        r1, _, _, p1 = runs[you_first]
        rec = r1['record']; won = r1['score']['winner'] == 0; mine, theirs = r1['score']['colors']
        check('the result of the day is kept once the count has finished', rec and rec['won'] == won and rec['colors'] == [mine, theirs] and rec['plays'] == 1, rec)
        await p1.evaluate("() => __lacuna.toTitle()"); menu = await p1.evaluate(MENU)
        check('and the title shows it on the Daily game row (%s)' % menu[2], menu[2] == 'Daily game' + ('won ' if won else 'lost ') + '%d\u2013%d' % (mine, theirs) and len(menu) == 5, menu)
        again = await p1.evaluate(PLAY, {'seed': 99, 'color': 5, 'fresh': True})
        rec2 = again['record']
        check('played again it is the same pond, and the first result stays the one on record (played %d times)' % rec2['plays'], rec2['plays'] == 2 and rec2['won'] == rec['won'] and rec2['colors'] == rec['colors'] and again['pawns'] != r1['pawns'], rec2)
        btns = await p1.evaluate("() => [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent)")
        await p1.evaluate(CLICK, ['#seat0 .acts', 'Play again']); await p1.wait_for_timeout(200); g2 = await p1.evaluate(GAME)
        check('Play again after a daily game starts that day\u2019s pond over', btns == ['Play again', 'Menu'] and g2['daily'] == you_first and g2['flowers'] == (a['flowers'] if you_first == A_DAY else c['flowers']) and g2['phase'] == 'bonus', (btns, g2['daily'], g2['phase']))

        print('left unfinished')
        half = await p1.evaluate(PLAY, {'seed': 5, 'color': 1, 'stopAt': 6})
        await p1.locator('#menuBtn').click(); await p1.wait_for_timeout(100)
        rows = await p1.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].map(b => b.textContent.trim())")
        await p1.evaluate(CLICK, ['#pauseMenu', 'Settings']); await p1.wait_for_timeout(100)
        note = await p1.evaluate("() => ({ note: !document.querySelector('#dailyNote').hidden, text: document.querySelector('#dailyNote').textContent, on: [...document.querySelectorAll('#levels button')].findIndex(b => b.classList.contains('on')) + 1 })")
        await p1.locator('#levels button').nth(0).click(); await p1.wait_for_timeout(60)
        lv = await p1.evaluate("() => ({ game: __lacuna.game.skill, pref: __lacuna.prefs.skill, on: [...document.querySelectorAll('#levels button')].findIndex(b => b.classList.contains('on')) + 1 })")
        check('in a daily game the menu offers the same pond again, and Settings says the level is fixed', 'Start oversame pond' in rows and note['note'] and 'always played on Medium' in note['text'], (rows, note))
        check('changing the level there changes it for other games, not for this one', lv == {'game': 3, 'pref': 1, 'on': 1}, lv)
        await p1.evaluate("() => document.querySelector('#settings .close').click()")
        await p1.locator('#menuBtn').click(); await p1.evaluate(CLICK, ['#pauseMenu', 'Leave this game']); await p1.wait_for_timeout(150)
        menu = await p1.evaluate(MENU)
        check('today\u2019s game left unfinished is carried on from its own row: no separate Continue', menu[2] == 'Daily gamecontinue' and len(menu) == 5 and not any(x.startswith('Continue') for x in menu), menu)
        await p1.evaluate(CLICK, ['#mainMenu', 'Daily game']); await p1.wait_for_timeout(200); g3 = await p1.evaluate(GAME)
        check('and it comes back as it was left, six pawns down', g3['pawns'] == half['pawns'] and len(g3['pawns']) >= 6 and g3['daily'] == you_first, len(g3['pawns']))
        await p1.evaluate("() => { __lacuna.toTitle(); __lacuna.daily.pretend('2027-03-01'); __lacuna.toTitle(); }"); menu = await p1.evaluate(MENU)
        check('the day after, that old game is under Continue and the Daily game row is the new day\u2019s', menu[0] == 'Continuedaily game' and menu[3] == 'Daily gameMar 1' and len(menu) == 6, menu)
        await p1.evaluate(CLICK, ['#mainMenu', 'Daily game']); await p1.wait_for_timeout(200); g4 = await p1.evaluate(GAME)
        check('which starts fresh', g4['daily'] == '2027-03-01' and g4['phase'] == 'bonus' and g4['pawns'] == [] and g4['flowers'] != g3['flowers'], (g4['daily'], g4['phase']))
        errs = ann.errs + ben.errs + other.errs + p1.errs + runs[it_first][3].errs
        check('no page errors', not errs, errs)
        await br.close()
    print('\n%d passed, %d failed' % (ok, bad)); sys.exit(1 if bad else 0)
asyncio.run(main())
