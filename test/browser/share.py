# Sharing a daily game's result: what the text says, that it reaches the clipboard, what happens where it cannot, the
# device's own share sheet, tries, results kept from before, and the sheet on small screens.
import sys, asyncio, pathlib, json
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
ok = 0; bad = 0
def check(name, cond, detail=''):
    global ok, bad
    if cond: ok += 1; print('  ok   ' + name)
    else: bad += 1; print('  FAIL ' + name + ('  -> ' + str(detail)[:500] if detail != '' else ''))
WHITE, RULER = '\U0001F90D', '\U0001F4CF'
COLORS = ['red', 'teal', 'olive', 'orange', 'pink', 'purple', 'blue']
# a heart of its own color for each of the player's flowers: red, light blue for teal, brown for olive, orange, pink,
# purple, blue; a white heart for each of the computer's
DOTS = ['\u2764\uFE0F', '\U0001FA75', '\U0001F90E', '\U0001F9E1', '\U0001FA77', '\U0001F49C', '\U0001F499']
# A stand-in for the player: picks its spots with seeded dice, then lets the count run (fast).
PLAY = """async (cfg) => { const L = __lacuna.logic, sleep = (ms) => new Promise(r => setTimeout(r, ms)); let s = cfg.seed >>> 0; const rng = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
  for (let guard = 0; guard < 5000; guard++) { const g = __lacuna.game.state;
    if (g.phase === 'over') { if (__lacuna.fx.final) break; if (__lacuna.clock.rate && __lacuna.clock.rate < 5) __lacuna.rate(8); await sleep(60); continue; }
    if (g.phase === 'resolve') { await sleep(40); continue; }
    if (g.turn !== 0 || __lacuna.ui.lock || performance.now() < __lacuna.fx.pourUntil) { await sleep(40); continue; }
    if (g.phase === 'bonus') { await sleep(40); continue; }
    if (g.phase === 'place') { if (cfg.stopAt != null && g.pawns.length >= cfg.stopAt) return null; const m = L.chooseMove(g, 0, rng); __lacuna.commit(m.i, m.j, m.t); await sleep(30); continue; }
    await sleep(40); }
  await sleep(250);
  const G = __lacuna.game, g = G.state, F = g.flowers, log = __lacuna.count.log;
  return { flowers: F.map(f => [f.c, f.owner]), tryNo: G.try, date: G.daily, calls: log.filter(e => 'duel' in e).map(e => ({ flower: e.duel, round: e.round, tied: e.tied, gap: e.gap, owner: e.owner })),
           turnsAfterRuler: (() => { const at = log.findIndex(e => 'ruler' in e); return at < 0 ? 0 : log.slice(at).filter(e => 'took' in e).length; })(),
           btn: [0, 1].map(p => [...document.querySelectorAll('#seat' + p + ' .acts button')].map(b => b.textContent)), say: document.querySelector('#seat0 .say').textContent }; }"""
SHEET = """async () => { const sh = document.querySelector('#share'); return { open: !sh.hidden, text: document.querySelector('#shareText').textContent, say: document.querySelector('#shareSay').textContent,
  send: !document.querySelector('#shareSend').hidden, label: document.querySelector('#shareText').getAttribute('aria-label'), h1: sh.querySelector('h1').textContent,
  rows: [...document.querySelectorAll('#shareMenu button')].map(b => b.textContent.trim()), clip: await navigator.clipboard.readText().catch(e => 'ERR ' + e), picked: String(window.getSelection()) }; }"""
CLICK = "([sel, label]) => { const b = [...document.querySelectorAll(sel + ' button')].find(b => b.textContent.trim().startsWith(label)); if (!b) throw new Error('no ' + label + ' in ' + sel); b.click(); }"
MENU = "() => [...document.querySelectorAll('#mainMenu button')].map(b => b.textContent.trim())"
def label(date): return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][int(date[5:7]) - 1] + ' ' + str(int(date[8:]))
def expected(g):
    # Worked out here from the flowers alone, and from what the ruler was seen to do: not from the page's own verdict.
    mine = [sum(1 for c, o in g['flowers'] if c == k and o == 0) for k in range(7)]; theirs = [sum(1 for c, o in g['flowers'] if c == k and o == 1) for k in range(7)]
    won = [sum(1 for v in mine if v >= 4), sum(1 for v in theirs if v >= 4)]; w = 0 if won[0] >= 4 else 1; cnt = [mine, theirs]
    first = [e for e in g['calls'] if e['round'] == 0]; how = ''; mark = -1
    if first:
        last = first[-1]; c, owner = g['flowers'][last['flower']]
        # the very last flower of the count was a ruler's call, and it was the winner's fourth flower of its fourth color
        if owner == w and won[w] == 4 and cnt[w][c] == 4:
            how = ' on a tie-break' if last['tied'] else ' by a hair' if last['gap'] < 0.05 else ' by %.1f mm' % last['gap']; mark = c
    head = 'Lacuna daily, %s%s' % (label(g['date']), ' (try %d)' % g['tryNo'] if g['tryNo'] > 1 else '')
    lines = [head, ('Won ' if w == 0 else 'Lost ') + '%d\u2013%d' % (won[0], won[1]) + how, '']
    for k in range(7): lines.append(DOTS[k] * mine[k] + WHITE * theirs[k] + (' ' + RULER if k == mark else ''))
    return '\n'.join(lines), bool(how), won
async def person(br, date, w=890, h=626, store=None):
    ctx = await br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=True)
    await ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    page = await ctx.new_page(); page.errs = []
    page.on('pageerror', lambda e: page.errs.append(str(e)))
    await page.goto(URL); await page.wait_for_timeout(300)
    if store is not None:
        await page.evaluate("(v) => localStorage.setItem('lacuna.daily.v1', JSON.stringify(v))", store)
        await page.reload(); await page.wait_for_timeout(300)
    await page.evaluate("(d) => { __lacuna.daily.pretend(d); __lacuna.toTitle(); }", date)
    return page
async def main():
    async with async_playwright() as p:
        br = await launch(p)
        DAY = '2026-12-17'; pages = []

        print('at the end of a daily game')
        games = {}                                                     # one that came down to a measurement, one that did not
        for seed in (7, 1, 2, 3, 4, 5, 6, 8):
            pg = await person(br, DAY); pages.append(pg)
            await pg.evaluate(CLICK, ['#mainMenu', 'Daily game'])
            g = await pg.evaluate(PLAY, {'seed': seed}); text, measured, won = expected(g)
            if measured not in games: games[measured] = (pg, g, text, seed)
            if len(games) == 2: break
        check('the stand-in player found a game that came down to a measurement and one that did not', len(games) == 2, list(games))
        pg, g, text, seed = games[True]
        check('a daily game ends with Share and Menu on the player\u2019s side, nothing on the computer\u2019s ("%s")' % g['say'], g['btn'] == [['Share', 'Menu'], []] and ' wins, ' in g['say'], g['btn'])
        check('and once the ruler was out, no pawn took another turn', all(x[1]['turnsAfterRuler'] == 0 for x in games.values()), [x[1]['turnsAfterRuler'] for x in games.values()])
        await pg.evaluate("() => navigator.clipboard.writeText('something else')")
        await pg.locator('#seat0 .acts button', has_text='Share').click(); await pg.wait_for_timeout(250)
        s = await pg.evaluate(SHEET)
        print('\n'.join('         ' + ln for ln in s['text'].split('\n')))
        check('Share opens the result, written out as it will paste', s['open'] and s['h1'] == 'Share your result' and s['text'] == text, (s['text'], text))
        check('    it names the measurement the game came down to, as the count showed it, and marks that color with a ruler', (' by ' in text.split('\n')[1] or ' on a tie-break' in text.split('\n')[1]) and text.count(RULER) == 1, text.split('\n')[1])
        rows = [r.split(' ')[0] for r in s['text'].split('\n')[3:10]]; mine = [sum(1 for col, o in g['flowers'] if col == k and o == 0) for k in range(7)]
        check('    seven rows of seven, in the order of the trays: each of the player\u2019s flowers in its own color, then the computer\u2019s in white, and no color names',
              rows == [DOTS[k] * mine[k] + WHITE * (7 - mine[k]) for k in range(7)] and len(set(DOTS + [WHITE, RULER])) == 9 and not any(w in s['text'] for w in COLORS), rows)
        check('    and it is already on the clipboard, and says so ("%s")' % s['say'], s['clip'] == text and s['say'] == 'Copied. Paste it wherever you like.', (s['clip'][:60], s['say']))
        check('    a screen reader is given it in words, colors named, not circle by circle', (s['label'].startswith('Lacuna daily, Dec 17. Lost, ') or s['label'].startswith('Lacuna daily, Dec 17. Won, ')) and all((' %s, %d to %d' % (COLORS[k], mine[k], 7 - mine[k])) in s['label'] for k in range(7)), s['label'])
        print('         "%s"' % s['label'])
        check('    no link under it here: this is a copy of the file, not the hosted page', 'http' not in s['text'])
        await pg.evaluate("() => navigator.clipboard.writeText('wiped')")
        await pg.locator('#shareCopy').click(); await pg.wait_for_timeout(150); s2 = await pg.evaluate(SHEET)
        check('Copy puts it there again', s2['clip'] == text and s2['say'].startswith('Copied.'), s2['clip'][:40])
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(80)
        back = await pg.evaluate("() => ({ open: !document.querySelector('#share').hidden, btn: [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent), final: __lacuna.fx.final })")
        check('Escape closes it, back to the finished pond', not back['open'] and back['btn'] == ['Share', 'Menu'] and back['final'], back)

        pg2, g2, text2, seed2 = games[False]
        await pg2.locator('#seat0 .acts button', has_text='Share').click(); await pg2.wait_for_timeout(250); t = await pg2.evaluate(SHEET)
        print('\n'.join('         ' + ln for ln in t['text'].split('\n')))
        check('a game that did not come down to a measurement says only the score, and marks no color', t['text'] == text2 and RULER not in t['text'] and t['text'].split('\n')[1] in ('Won %d\u2013%d' % tuple(expected(g2)[2]), 'Lost %d\u2013%d' % tuple(expected(g2)[2])) and t['clip'] == text2, t['text'])

        print('where the page may not copy, or the device can share')
        await pg.evaluate("async () => { await navigator.clipboard.writeText('what was there before'); document.execCommand = () => false; navigator.clipboard.writeText = () => Promise.reject(new Error('not here')); }")
        await pg.locator('#seat0 .acts button', has_text='Share').click(); await pg.wait_for_timeout(250); s3 = await pg.evaluate(SHEET)
        check('with the clipboard closed to it the page says so and selects the text, ready to copy by hand ("%s")' % s3['say'], s3['open'] and s3['say'] == 'This page can\u2019t copy here. Select the text above and copy it.' and s3['picked'] == text and s3['clip'] == 'what was there before', (s3['say'], s3['picked'] == text, s3['clip'][:30]))
        sel = await pg.evaluate("() => { const cs = getComputedStyle(document.querySelector('#shareText')); return [cs.userSelect || cs.webkitUserSelect, getComputedStyle(document.body).userSelect || getComputedStyle(document.body).webkitUserSelect]; }")
        check('    the text can be selected, unlike the rest of the page', sel == ['text', 'none'], sel)
        check('    no Send button on a device with no share sheet of its own', not s3['send'])
        await pg.keyboard.press('Escape')
        await pg.evaluate("() => { window.__shared = []; window.__mode = 'ok'; navigator.share = (d) => { window.__shared.push(d); return window.__mode === 'ok' ? Promise.resolve() : Promise.reject(Object.assign(new Error(window.__mode), { name: window.__mode })); }; }")
        await pg.locator('#seat0 .acts button', has_text='Share').click(); await pg.wait_for_timeout(200); s4 = await pg.evaluate(SHEET)
        await pg.locator('#shareSend').click(); await pg.wait_for_timeout(150); sent = await pg.evaluate("() => window.__shared")
        check('where the device has one, Send to\u2026 hands it the same text', s4['send'] and sent == [{'text': text}], sent)
        await pg.evaluate("() => { window.__mode = 'AbortError'; document.querySelector('#shareSay').textContent = 'as it was'; }")
        await pg.locator('#shareSend').click(); await pg.wait_for_timeout(150); s5 = await pg.evaluate(SHEET)
        check('    put away without sending: nothing changes', s5['send'] and s5['say'] == 'as it was', (s5['send'], s5['say']))
        await pg.evaluate("() => { window.__mode = 'NotAllowedError'; delete document.execCommand; }")
        await pg.locator('#shareSend').click(); await pg.wait_for_timeout(200); s6 = await pg.evaluate(SHEET)
        check('    refused by the device: the button goes and the text is copied instead ("%s")' % s6['say'], not s6['send'] and s6['say'] == 'Sending isn\u2019t available here. Copied. Paste it wherever you like.', (s6['send'], s6['say']))
        await pg.keyboard.press('Escape')
        await pg.evaluate("() => { navigator.canShare = () => false; }")
        await pg.locator('#seat0 .acts button', has_text='Share').click(); await pg.wait_for_timeout(200); s7 = await pg.evaluate(SHEET)
        check('    and a device that says it cannot share text is not offered it', not s7['send'] and s7['open'])
        await pg.locator('#share .close').click(); await pg.wait_for_timeout(80)

        print('from the title, and trying again')
        await pg2.keyboard.press('Escape'); await pg2.locator('#seat0 .acts button', has_text='Menu').click(); await pg2.wait_for_timeout(150)
        menu = await pg2.evaluate(MENU); won2 = expected(g2)[2]; hint = ('won ' if won2[0] >= 4 else 'lost ') + '%d\u2013%d' % tuple(won2)
        check('the title shows the day\u2019s result on the Daily game row (%s)' % hint, 'Daily game' + hint in menu, menu)
        await pg2.evaluate("() => navigator.clipboard.writeText('untouched')")
        await pg2.evaluate(CLICK, ['#mainMenu', 'Daily game']); await pg2.wait_for_timeout(200); u = await pg2.evaluate(SHEET)
        check('that row now opens the result rather than starting the pond over, and copies nothing until asked', u['open'] and u['text'] == text2 and u['clip'] == 'untouched' and u['say'] == '' and await pg2.evaluate("() => __lacuna.fx.final === true && !document.querySelector('#title').hidden"), (u['clip'], u['say']))
        check('    with a way to play the same pond again', u['rows'] == ['Play againsame pond'], u['rows'])
        await pg2.locator('#shareCopy').click(); await pg2.wait_for_timeout(150); u2 = await pg2.evaluate(SHEET)
        check('    Copy there works the same', u2['clip'] == text2 and u2['say'].startswith('Copied.'))
        await pg2.evaluate(CLICK, ['#shareMenu', 'Play again']); await pg2.wait_for_timeout(300)
        again = await pg2.evaluate("() => ({ daily: __lacuna.game.daily, tryNo: __lacuna.game.try, phase: __lacuna.game.state.phase, pawns: __lacuna.game.state.pawns.length, sheet: !document.querySelector('#share').hidden, title: !document.querySelector('#title').hidden })")
        check('Play again starts that day\u2019s pond afresh, as a second try', again == {'daily': DAY, 'tryNo': 2, 'phase': 'bonus', 'pawns': 0, 'sheet': False, 'title': False}, again)
        await pg2.evaluate(PLAY, {'seed': 99, 'stopAt': 4})
        await pg2.locator('#menuBtn').click(); await pg2.wait_for_timeout(80); await pg2.evaluate(CLICK, ['#pauseMenu', 'Leave this game']); await pg2.wait_for_timeout(150)
        await pg2.evaluate(CLICK, ['#mainMenu', 'Daily game']); await pg2.wait_for_timeout(250)
        cont = await pg2.evaluate("() => ({ tryNo: __lacuna.game.try, pawns: __lacuna.game.state.pawns.length, sheet: !document.querySelector('#share').hidden })")
        check('    left unfinished and carried on, it is still the second try', cont['tryNo'] == 2 and cont['pawns'] >= 4 and not cont['sheet'], cont)
        await pg2.locator('#menuBtn').click(); await pg2.wait_for_timeout(80); await pg2.evaluate(CLICK, ['#pauseMenu', 'Start over']); await pg2.wait_for_timeout(250)
        check('    Start over makes it the third', await pg2.evaluate("() => __lacuna.game.try") == 3)
        g3 = await pg2.evaluate(PLAY, {'seed': 31}); text3 = expected(g3)[0]
        await pg2.locator('#seat0 .acts button', has_text='Share').click(); await pg2.wait_for_timeout(250); v = await pg2.evaluate(SHEET)
        check('a later try says which it is on its first line ("%s")' % v['text'].split('\n')[0], g3['tryNo'] == 3 and v['text'] == text3 and v['text'].split('\n')[0] == 'Lacuna daily, Dec 17 (try 3)' and v['clip'] == text3, v['text'].split('\n')[:2])
        rec = await pg2.evaluate("(d) => __lacuna.daily.record(d)", DAY)
        check('    while the result on record stays the first one, with its flowers by color', rec['try'] == 1 and rec['plays'] == 2 and rec['starts'] == 3 and [rec['counts'][0], rec['counts'][1]] == [[sum(1 for c, o in g2['flowers'] if c == k and o == side) for k in range(7)] for side in (0, 1)] and rec['colors'] == won2, rec)
        await pg2.keyboard.press('Escape'); await pg2.locator('#seat0 .acts button', has_text='Menu').click(); await pg2.wait_for_timeout(150)
        await pg2.evaluate(CLICK, ['#mainMenu', 'Daily game']); await pg2.wait_for_timeout(200); w = await pg2.evaluate(SHEET)
        check('    and that first result is what the title shows and shares', w['text'] == text2, w['text'].split('\n')[:2])
        await pg2.keyboard.press('Escape')

        print('results of other kinds')
        TXT = "([d, r, t, link]) => __lacuna.daily.text(d, r, t, link)"
        base = {'won': True, 'colors': [4, 3], 'flowers': [25, 24], 'counts': [[4, 4, 4, 4, 3, 3, 3], [3, 3, 3, 3, 4, 4, 4]]}
        a = await pg2.evaluate(TXT, ['2027-01-02', dict(base, ruler={'c': 3, 'mm': 0.049, 'tie': False}), 1, ''])
        b = await pg2.evaluate(TXT, ['2027-01-02', dict(base, ruler={'c': 0, 'mm': 0, 'tie': True}), 1, ''])
        c = await pg2.evaluate(TXT, ['2027-01-02', dict(base, ruler={'c': 3, 'mm': 5.96, 'tie': False}), 12, 'https://example.org/lacuna/'])
        check('a win by under a twentieth of a millimetre is "by a hair", as in the count', a.split('\n')[:2] == ['Lacuna daily, Jan 2', 'Won 4\u20133 by a hair'] and a.split('\n')[6] == DOTS[3] * 4 + WHITE * 3 + ' ' + RULER and a.split('\n')[3:10] == [DOTS[k] * n + WHITE * (7 - n) + (' ' + RULER if k == 3 else '') for k, n in enumerate([4, 4, 4, 4, 3, 3, 3])], a)
        check('a dead heat settled by the next-closest pawns is "on a tie-break"', b.split('\n')[1] == 'Won 4\u20133 on a tie-break' and b.split('\n')[3] == DOTS[0] * 4 + WHITE * 3 + ' ' + RULER, b)
        check('the hosted page puts its address under the result, after a blank line', c.split('\n')[0] == 'Lacuna daily, Jan 2 (try 12)' and c.split('\n')[1] == 'Won 4\u20133 by 6.0 mm' and c.split('\n')[-2:] == ['', 'https://example.org/lacuna/'], c)
        links = await pg2.evaluate("() => [__lacuna.daily.linkFor({ protocol: 'https:', origin: 'https://alxhague.github.io', pathname: '/lacuna/' }, true), __lacuna.daily.linkFor({ protocol: 'https:', origin: 'https://alxhague.github.io', pathname: '/lacuna/index.html' }, true), __lacuna.daily.linkFor({ protocol: 'https:', origin: 'https://example.org', pathname: '/x/' }, false), __lacuna.daily.linkFor({ protocol: 'http:', origin: 'http://localhost:8000', pathname: '/' }, true), __lacuna.daily.linkFor({ protocol: 'file:', origin: 'null', pathname: '/home/index.html' }, true)]")
        check('    which is its own address, and only where it is the hosted page over https', links == ['https://alxhague.github.io/lacuna/', 'https://alxhague.github.io/lacuna/', '', '', ''], links)

        print('a result kept before flowers by color were')
        old = await person(br, '2026-12-18', store={'2026-12-18': {'won': False, 'colors': [3, 4], 'flowers': [23, 26], 'plays': 1}}); pages.append(old)
        m = await old.evaluate(MENU)
        await old.evaluate(CLICK, ['#mainMenu', 'Daily game']); await old.wait_for_timeout(200); o = await old.evaluate(SHEET)
        check('it still shows on the title (%s) and shares what it has: the day and the score' % [x for x in m if x.startswith('Daily')], 'Daily gamelost 3\u20134' in m and o['open'] and o['text'] == 'Lacuna daily, Dec 18\nLost 3\u20134', (m, o['text']))
        await old.evaluate(CLICK, ['#shareMenu', 'Play again']); await old.wait_for_timeout(300)
        check('    playing that pond again counts as the second try', await old.evaluate("() => __lacuna.game.try") == 2)

        print('other games, and small screens')
        plain = await person(br, DAY); pages.append(plain)
        ends = await plain.evaluate("""async () => { const L = __lacuna.logic, sleep = (ms) => new Promise(r => setTimeout(r, ms)); __lacuna.start('ai', { start: 0 }); const g = __lacuna.game.state; L.takeBonus(g, L.chooseBonus(g, Math.random));
          while (g.phase === 'place') { const m = L.chooseMove(g, 1, Math.random); L.place(g, m.i, m.j, m.t); }
          __lacuna.resetView(false); __lacuna.runCount(); __lacuna.rate(8); for (let k = 0; k < 600 && !__lacuna.fx.final; k++) await sleep(50); await sleep(200);
          return { btn: [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent), result: __lacuna.game.result || null, daily: __lacuna.game.daily }; }""")
        check('an ordinary game against the computer still ends with Play again and Menu', ends['btn'] == ['Play again', 'Menu'] and ends['result'] is None and ends['daily'] is None, ends)
        wide = dict(base, won=False, colors=[3, 4], counts=[[3, 3, 3, 4, 4, 4, 3], [4, 4, 4, 3, 3, 3, 4]], ruler={'c': 5, 'mm': 0.31, 'tie': False})
        for name, w, h in (('small phone', 320, 568), ('phone', 393, 759), ('phone on its side', 667, 375), ('tablet', 1024, 768)):
            q = await person(br, DAY, w, h); pages.append(q)
            await q.evaluate("() => { navigator.share = () => Promise.resolve(); }")
            await q.evaluate("([d, r]) => __lacuna.daily.open(d, r, 12, false)", [DAY, wide]); await q.wait_for_timeout(150)
            lay = await q.evaluate("""() => { const sh = document.querySelector('#share'), box = document.querySelector('#shareText').getBoundingClientRect(), out = [];
              if (sh.scrollWidth > sh.clientWidth + 1) out.push('the sheet scrolls sideways');
              if (box.left < 0 || box.right > innerWidth + 0.5) out.push('the text box runs off the side');
              if (document.querySelector('#shareText').scrollWidth > document.querySelector('#shareText').clientWidth + 1) out.push('the text is wider than its box');
              const lineH = parseFloat(getComputedStyle(document.querySelector('#shareText')).lineHeight), lines = Math.round((box.height - 31) / lineH);
              if (lines !== 10) out.push('a row wraps: ' + lines + ' lines for 10');
              for (const b of sh.querySelectorAll('#shareCopy, #shareSend, #shareMenu button, .close')) { const r = b.getBoundingClientRect(); if (r.width < 44 || r.height < 44) out.push((b.textContent || 'close') + ' is ' + Math.round(r.width) + 'x' + Math.round(r.height)); if (r.left < 0 || r.right > innerWidth + 0.5) out.push((b.textContent || 'close') + ' runs off the side'); }
              const c = document.querySelector('#shareCopy').getBoundingClientRect(), x = sh.querySelector('.close').getBoundingClientRect(); if (c.bottom > innerHeight && sh.scrollHeight <= sh.clientHeight) out.push('Copy is below the fold and the sheet cannot scroll');
              return { out, copyVisible: c.bottom <= innerHeight, closeVisible: x.top >= 0 && x.bottom <= innerHeight }; }""")
            await q.screenshot(path=str(SHOTS / ('share_%dx%d.png' % (w, h))))
            check('%s (%d\u00d7%d): the sheet fits, every button a fingertip across%s' % (name, w, h, '' if lay['copyVisible'] else '; Copy is reached by scrolling'), not lay['out'] and lay['closeVisible'], lay)
        errs = [e for pg_ in pages for e in pg_.errs]
        check('no page errors', not errs, errs)
        print('%d passed, %d failed' % (ok, bad))
        await br.close()
asyncio.run(main())
