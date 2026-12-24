# Achievements in the page: the way in from the title, the page of them, pop-ups during a game, the list when a game
# ends, the three settings, two players, what is kept between visits, the ones earned in menus, the daily game, sizes.
import sys, asyncio, pathlib, json, math
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
PARTS = sys.argv[1:] or ['way', 'game', 'never', 'two', 'kept', 'menus', 'daily', 'sizes']
ok = 0; bad = 0
def check(name, cond, detail=''):
    global ok, bad
    if cond: ok += 1; print('  ok   ' + name)
    else: bad += 1; print('  FAIL ' + name + ('  -> ' + str(detail)[:700] if detail != '' else ''))

HELPERS = """() => {
  window.T = {
    fire(type, x, y, kind) { const c = document.getElementById('stage'); c.dispatchEvent(new PointerEvent(type, { pointerId: 5, pointerType: kind || 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true })); },
    tap(x, y, kind) { T.fire('pointerdown', x, y, kind); T.fire('pointerup', x, y, kind); },
    near(ln, x, y) { const L = __lacuna.logic, dx = ln.bx - ln.ax, dy = ln.by - ln.ay, l2 = dx * dx + dy * dy; const tp = Math.max(0, Math.min(1, ((x - ln.ax) * dx + (y - ln.ay) * dy) / l2)), t = L.snapToSpans(ln.spans, tp), ends = (L.PAWN_R + L.FLOWER_R) / Math.sqrt(l2);
      let d = Math.hypot(ln.ax + dx * t - x, ln.ay + dy * t - y); if (tp < ends || tp > 1 - ends) d = Math.min(d, Math.hypot(ln.ax + dx * tp - x, ln.ay + dy * tp - y));
      return { t, d: d * __lacuna.layout.k }; },
    crossing() { const lines = __lacuna.lines(), R = __lacuna.snapR(); for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) { const A = lines[a], B = lines[b];
        const rx = A.bx - A.ax, ry = A.by - A.ay, sx = B.bx - B.ax, sy = B.by - B.ay, den = rx * sy - ry * sx; if (Math.abs(den) < 1e-6) continue;
        const t = ((B.ax - A.ax) * sy - (B.ay - A.ay) * sx) / den, u = ((B.ax - A.ax) * ry - (B.ay - A.ay) * rx) / den; if (t < 0.1 || t > 0.9 || u < 0.1 || u > 0.9) continue;
        const x = A.ax + rx * t, y = A.ay + ry * t; if (T.near(A, x, y).d > 0.5 || T.near(B, x, y).d > 0.5) continue;
        return { a: [A.i, A.j], b: [B.i, B.j], x, y, s: __lacuna.matPoint(x, y) }; } return null; },
    empty(mult) { const lines = __lacuna.lines(), R = __lacuna.snapR(), g = __lacuna.game.state; for (let n = 0; n < 6000; n++) { const r = 215 * Math.sqrt(Math.random()), a = Math.random() * 6.283, x = r * Math.cos(a), y = r * Math.sin(a);
        if (lines.every(o => T.near(o, x, y).d > R * mult) && g.flowers.every(f => f.owner !== -1 || Math.hypot(f.x - x, f.y - y) > 30)) return { x, y, s: __lacuna.matPoint(x, y) }; } return null; }
  };
  window.__pops = []; window.__lists = [];
  const pop = document.getElementById('pop'), found = document.getElementById('found');
  const phase = () => !__lacuna.game ? 'none' : __lacuna.game.state.phase === 'over' ? (__lacuna.fx.final ? 'done' : 'count') : __lacuna.game.state.phase;
  new MutationObserver(() => { if (!pop.hidden && pop.className === 'pop in') __pops.push({ text: pop.textContent, phase: phase(), rot: parseFloat(pop.style.getPropertyValue('--rot')) || 0, x: parseFloat(pop.style.left), y: parseFloat(pop.style.top) }); }).observe(pop, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => { if (!found.hidden && found.className === 'in') __lists.push({ rows: [...found.querySelectorAll('.row b')].map(b => b.textContent), rest: (found.querySelector('.rest') || {}).textContent || '', phase: phase() }); }).observe(found, { attributes: true, attributeFilter: ['class'] });
}"""
# what is on screen now
POP = """() => { const p = document.getElementById('pop'); if (p.hidden || p.className !== 'pop in') return null; const r = p.firstElementChild.getBoundingClientRect(), L = __lacuna.layout, cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, under = document.elementFromPoint(cx, cy);
  return { text: p.textContent, left: r.left, top: r.top, right: r.right, bottom: r.bottom, cx, cy, rot: parseFloat(p.style.getPropertyValue('--rot')) || 0, under: under ? under.id || under.tagName : null, inPop: !!(under && under.closest('#pop')),
           W: L.W, H: L.H, bcx: L.bcx, bcy: L.bcy, B: L.B, clearR: L.clearR, reach: (__lacuna.logic.SCATTER_R + __lacuna.logic.FLOWER_R) * L.k, hh: p.firstElementChild.offsetHeight / 2,
           seats: [...document.querySelectorAll('.seat:not([hidden]) .say, .seat:not([hidden]) .acts button')].map(b => { const q = b.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; }).filter(q => q[2] > q[0] && q[3] > q[1]),
           say: document.getElementById('awSay').textContent }; }"""
LIST = """() => { const f = document.getElementById('found'); if (f.hidden) return null; const r = f.getBoundingClientRect(), L = __lacuna.layout;
  return { rows: [...f.querySelectorAll('.row b')].map(b => b.textContent), hows: [...f.querySelectorAll('.row i')].map(b => b.textContent), rest: (f.querySelector('.rest') || {}).textContent || '', left: r.left, top: r.top, right: r.right, bottom: r.bottom,
           rot: parseFloat(f.style.getPropertyValue('--rot')) || 0, W: L.W, H: L.H, bx: L.bx, by: L.by, B: L.B, bcx: L.bcx, bcy: L.bcy, op: getComputedStyle(f).opacity,
           btns: [...document.querySelectorAll('.seat .acts button')].map(b => { const q = b.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; }) }; }"""
GOT = "() => Object.keys(__lacuna.awards.store.got)"
ENTRY = """() => { const b = document.getElementById('awBtn'), r = b.getBoundingClientRect(), L = __lacuna.layout; return { hidden: b.hidden, lbl: b.querySelector('.lbl').textContent, num: b.querySelector('.num').textContent,
  last: [...b.querySelectorAll('.last span')].map(s => s.className === 'none' ? 'o' : s.textContent), left: r.left, top: r.top, right: r.right, bottom: r.bottom, W: L.W, H: L.H, bcx: L.bcx, bcy: L.bcy, B: L.B, clearR: L.clearR, portrait: !!L.portrait,
  titleBox: document.getElementById('title').getBoundingClientRect().toJSON() }; }"""
PAGE = """() => { const sh = document.getElementById('awards'); return { open: !sh.hidden, h1: sh.querySelector('h1').textContent, count: document.getElementById('awCount').textContent,
  heads: [...sh.querySelectorAll('#awList h2')].map(h => [h.firstChild.textContent, h.querySelector('small').textContent]),
  rows: [...sh.querySelectorAll('.aw li')].map(li => ({ name: li.querySelector('b').textContent, how: li.querySelector('i').textContent, isNew: li.className === 'new' })),
  still: [...sh.querySelectorAll('p.still')].map(p => p.textContent), text: sh.textContent, wide: sh.scrollWidth, room: sh.clientWidth, tall: sh.scrollHeight, high: sh.clientHeight }; }"""
# A stand-in for the players: takes every human turn with seeded dice, then lets the count run fast.
PLAY = """async (cfg) => { const L = __lacuna.logic, sleep = (ms) => new Promise(r => setTimeout(r, ms)); let s = (cfg.seed || 1) >>> 0; const rng = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
  const human = (p) => __lacuna.game.mode === '2p' || p === 0;
  for (let guard = 0; guard < 6000; guard++) { const g = __lacuna.game.state;
    if (g.phase === 'over') { if (__lacuna.fx.final) break; if (cfg.stopAtCount) return null; if (!cfg.slow && __lacuna.clock.rate && __lacuna.clock.rate < 5) __lacuna.rate(8); await sleep(60); continue; }
    if (g.phase === 'resolve') { await sleep(40); continue; }
    if (__lacuna.ui.lock || performance.now() < __lacuna.fx.pourUntil) { await sleep(40); continue; }
    if (g.phase === 'bonus') { if (human(g.start) && !__lacuna.game.daily) { __lacuna.ui.bonus = cfg.bonus == null ? 3 : cfg.bonus; document.querySelector('#seat' + g.start + ' .acts button.go') ? document.querySelector('#seat' + g.start + ' .acts button.go').click() : __lacuna.refresh(); } await sleep(60); continue; }
    if (!human(g.turn)) { await sleep(40); continue; }
    if (g.phase === 'place') { if (cfg.stopAt != null && g.pawns.length >= cfg.stopAt) return null; const m = L.chooseMove(g, 0, rng); __lacuna.commit(m.i, m.j, m.t); await sleep(cfg.gap || 30); continue; }
    await sleep(40); }
  await sleep(200);
  const G = __lacuna.game, v = __lacuna.logic.score ? null : null;
  return { say: document.querySelector('#seat0 .say').textContent, got: Object.keys(__lacuna.awards.store.got), n: JSON.parse(JSON.stringify(__lacuna.awards.store.n)) }; }"""
CLICK = "([sel, label]) => { const b = [...document.querySelectorAll(sel + ' button')].find(b => b.textContent.trim().startsWith(label)); if (!b) throw new Error('no ' + label + ' in ' + sel); b.click(); }"
NAMES = "() => Object.fromEntries(__lacuna.awards.list.map(a => [a.id, a.name]))"

async def person(br, w=390, h=760, prefs=None, store=None, dpr=1, save=None):
    ctx = await br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dpr, has_touch=True)
    await ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    init = ''
    if prefs is not None: init += "if (!sessionStorage.getItem('seeded')) localStorage.setItem('lacuna.prefs.v1', %s);" % json.dumps(json.dumps(prefs))
    if store is not None: init += "if (!sessionStorage.getItem('seeded')) localStorage.setItem('lacuna.awards.v1', %s);" % json.dumps(store if isinstance(store, str) else json.dumps(store))
    if save is not None: init += "if (!sessionStorage.getItem('seeded')) localStorage.setItem('lacuna.save.v1', %s);" % json.dumps(save)
    init += "sessionStorage.setItem('seeded', '1');"
    await ctx.add_init_script(init)
    page = await ctx.new_page(); page.errs = []
    page.on('pageerror', lambda e: page.errs.append(str(e)))
    page.on('console', lambda m: page.errs.append(m.text) if m.type == 'error' else None)
    await page.goto(URL); await page.wait_for_timeout(350); await page.evaluate(HELPERS)
    return page
QUICK = {'sound': True, 'skill': 1, 'first': 'you', 'pace': 2, 'paceSet': True}
async def place(page, seat=0, wait=120):
    """One pawn, as a player places it: tap the two flowers, then the button."""
    mv = await page.evaluate("() => { const L = __lacuna.logic, g = __lacuna.game.state, m = L.chooseMove(g, 1, Math.random); return [__lacuna.screenOf(m.i), __lacuna.screenOf(m.j)]; }")
    await page.evaluate("(q) => T.tap(q[0].x, q[0].y)", mv); await page.wait_for_timeout(60)
    await page.evaluate("(q) => T.tap(q[1].x, q[1].y)", mv); await page.wait_for_timeout(60)
    await page.locator('#seat%d .acts button.go' % seat).click(); await page.wait_for_timeout(wait)
async def opening(page, seat=0, c=4):
    f = await page.evaluate("(c) => __lacuna.offerScreen(c)", c)
    await page.evaluate("(q) => T.tap(q.x, q.y)", f); await page.wait_for_timeout(80)
    await page.locator('#seat%d .acts button.go' % seat).click(); await page.wait_for_timeout(120)
async def my_turn(page, seat=0):
    for _ in range(400):
        st = await page.evaluate("() => ({ phase: __lacuna.game.state.phase, turn: __lacuna.game.state.turn, lock: __lacuna.ui.lock, pour: performance.now() < __lacuna.fx.pourUntil })")
        if st['phase'] != 'place' or (st['turn'] == seat and not st['lock'] and not st['pour']): return st
        await page.wait_for_timeout(50)
    return None
async def settle(page, extra=80):
    """Wait until no pop-up is showing and none is waiting."""
    for _ in range(200):
        if await page.evaluate("() => document.getElementById('pop').hidden && __lacuna.awards.queue === 0"): break
        await page.wait_for_timeout(60)
    await page.wait_for_timeout(extra)
def rim(q, rot=0):
    """Is this pop-up where it belongs: on the pond's outer ripples on the side that rot faces, clear of the flowers if the screen allows, and short of the seats?"""
    if not q: return False
    d = min(q['reach'] + 2 + q['hh'], q['clearR'] - 1 - q['hh']); m = q['hh'] + 3
    x = min(max(q['bcx'] - math.sin(rot) * d, m), q['W'] - m); y = min(max(q['bcy'] + math.cos(rot) * d, m), q['H'] - m)
    clear = all(b[1] >= q['bottom'] - 0.5 or b[3] <= q['top'] + 0.5 or b[0] >= q['right'] - 0.5 or b[2] <= q['left'] + 0.5 for b in q['seats'])
    return abs(q['cx'] - x) < 1.5 and abs(q['cy'] - y) < 1.5 and abs(q['rot'] - rot) < 1e-6 and clear
async def listed(page, limit=4500):
    """The list on the pond once it has faded in (None if it never shows)."""
    for _ in range(limit // 100):
        if await page.evaluate("() => { const f = document.getElementById('found'); return !f.hidden && f.className === 'in' && +getComputedStyle(f).opacity > 0.98; }"): return await page.evaluate(LIST)
        await page.wait_for_timeout(100)
    return None
def inside(r, W, H, m=0): return r['left'] >= m - 0.5 and r['top'] >= m - 0.5 and r['right'] <= W - m + 0.5 and r['bottom'] <= H - m + 0.5

async def main():
    async with async_playwright() as p:
        br = await launch(p)
        pages = []

        if 'way' in PARTS:
            print('the way in from the title, and the page')
            pg = await person(br); pages.append(pg)
            total = await pg.evaluate("() => __lacuna.awards.list.length"); names = await pg.evaluate(NAMES)
            secret = await pg.evaluate("() => __lacuna.awards.list.filter(a => a.secret).map(a => a.name)")
            e = await pg.evaluate(ENTRY)
            check('there are lots of them (%d), a few of them secret (%d)' % (total, len(secret)), total >= 150 and 5 <= len(secret) <= 15, (total, len(secret)))
            check('the title has a way in: "Achievements", "0 of %d", three empty rings' % total, not e['hidden'] and e['lbl'] == 'Achievements' and e['num'] == '0 of %d' % total and e['last'] == ['o', 'o', 'o'], e)
            check('it sits on the cloth under the pool, on screen and clear of the water', inside(e, e['W'], e['H'], 4) and e['top'] >= e['bcy'] + e['clearR'] and abs((e['left'] + e['right']) / 2 - e['bcx']) < 1, e)
            check('and it is a proper target (at least 44 px each way)', e['right'] - e['left'] >= 44 and e['bottom'] - e['top'] >= 44, e)
            await pg.locator('#awBtn').click(); await pg.wait_for_timeout(200)
            pop = await pg.evaluate(POP); pgs = await pg.evaluate(PAGE)
            check('tapping it opens the page: "Achievements", "1 of %d found."' % total, pgs['open'] and pgs['h1'] == 'Achievements' and pgs['count'] == '1 of %d found.' % total, pgs['count'])
            check('opening the page is itself one: it pops up at the foot of the screen ("%s"), and is read out' % (pop or {}).get('text'), pop and names['album'] in pop['text'] and inside(pop, pop['W'], pop['H'], 4) and pop['cy'] > pop['H'] - 90 and pop['say'] == 'Achievement: ' + names['album'] + ' Open this page.', pop)
            check('the pop-up never takes a tap: what is under it gets it', pop and not pop['inPop'], pop)
            sec = await pg.evaluate("() => __lacuna.awards.sections")
            check('the page is in sections, each with how many of how many (%s)' % ', '.join(h[0] for h in pgs['heads']), [h[0] for h in pgs['heads']] == sec and pgs['heads'][0][1].startswith('1 of ') and all(' of ' in h[1] for h in pgs['heads']), pgs['heads'])
            check('what has been found is listed with how it was found', pgs['rows'] == [{'name': names['album'], 'how': 'Open this page.', 'isNew': False}], pgs['rows'])
            check('what has not is named, as a clue, with nothing about how', any(s.startswith('Still to find: ') and names['pour'] in s for s in pgs['still']) and 'Start a game.' not in pgs['text'], pgs['still'][:1])
            check('the secret ones are counted and not named ("%s")' % pgs['still'][-1], pgs['still'][-1] == 'Ten are kept out of sight until you find them.' and not any(s in pgs['text'] for s in secret), pgs['still'][-1])
            check('the page fits its screen across and scrolls down', pgs['wide'] <= pgs['room'] and pgs['tall'] > pgs['high'], (pgs['wide'], pgs['room'], pgs['tall'], pgs['high']))
            await pg.screenshot(path=str(SHOTS / 'aw_page_first.png'))
            await pg.locator('#awards .close').click(); await pg.wait_for_timeout(150)
            e = await pg.evaluate(ENTRY); kept = await pg.evaluate("() => JSON.parse(localStorage.getItem('lacuna.awards.v1'))")
            check('closing it goes back to the title, whose way in now shows the one found and "1 of %d"' % total, not (await pg.evaluate(PAGE))['open'] and e['num'] == '1 of %d' % total and len(e['last']) == 3 and e['last'][1:] == ['o', 'o'] and e['last'][0] != 'o', e)
            check('and it is kept on the device', kept and kept.get('v') == 1 and 'album' in kept['got'] and kept.get('seen'), kept and list(kept['got']))
            check('no errors on the page', not pg.errs, pg.errs)

        if 'game' in PARTS:
            print('during a game against the computer')
            pg = await person(br, prefs=QUICK); pages.append(pg); names = await pg.evaluate(NAMES)
            await pg.evaluate(CLICK, ['#mainMenu', 'One player']); await pg.wait_for_timeout(250)
            pop = await pg.evaluate(POP)
            await pg.wait_for_timeout(250); pop = await pg.evaluate(POP)
            check('starting a game is the first ("%s"): it pops up on the pond\u2019s rim on the player\u2019s side, the right way up, clear of the words below' % (pop or {}).get('text'),
                  pop and names['pour'] in pop['text'] and rim(pop, 0) and inside(pop, pop['W'], pop['H'], 2), pop)
            check('where no flower can be under it (it starts %.0f px from the middle; flowers reach %.0f)' % (pop['cy'] - pop['hh'] - pop['bcy'], pop['reach']), pop['cy'] - pop['hh'] - pop['bcy'] >= pop['reach'] - 3, pop)
            check('taps go through it to the pond', pop and pop['under'] == 'stage', pop)
            check('the title\u2019s way in is put away during a game', (await pg.evaluate(ENTRY))['hidden'])
            await pg.wait_for_timeout(300); await pg.screenshot(path=str(SHOTS / 'aw_pop_pour.png'))
            await pg.wait_for_timeout(2500)
            check('and it goes away by itself', await pg.evaluate(POP) is None)
            await opening(pg); pop = await pg.evaluate(POP)
            check('taking the opening flower is one ("%s")' % (pop or {}).get('text'), pop and names['opening'] in pop['text'], pop)
            await my_turn(pg); await place(pg, wait=60)
            await pg.wait_for_timeout(1700); pop = await pg.evaluate(POP); log = await pg.evaluate("() => __pops.map(q => q.text)")
            check('so is the first pawn; where two turn up together they take turns', any(names['pawn'] in t for t in log) and len(log) >= 3 and len(set(log)) == len(log), log)
            got1 = await pg.evaluate(GOT); n1 = await pg.evaluate("() => __lacuna.awards.store.n.pawns")
            await my_turn(pg)                                              # the computer has placed by now
            got2 = await pg.evaluate(GOT); st = await pg.evaluate("() => ({ pawns: __lacuna.game.state.pawns.length, n: __lacuna.awards.store.n.pawns, log: __lacuna.game.moves.map(m => [m.p, m.c, m.ms == null ? null : Math.round(m.ms)]) })")
            check('the computer\u2019s pawns earn nothing and are not counted as the player\u2019s', st['pawns'] == 2 and st['n'] == 1 and n1 == 1 and got2 == got1, (st, got1, got2))
            check('each pawn is logged with its side, its color and how long it took (the computer\u2019s untimed)', len(st['log']) == 2 and st['log'][0][0] == 0 and st['log'][0][2] is not None and st['log'][1][0] == 1 and st['log'][1][2] is None and all(0 <= m[1] < 7 for m in st['log']), st['log'])
            # the pause menu has a row for them
            await settle(pg)
            await pg.locator('#menuBtn').click(); await pg.wait_for_timeout(150)
            rows = await pg.evaluate("() => [...document.querySelectorAll('#pauseMenu button')].map(b => b.textContent.trim())")
            want = 'Achievements%d of %d' % (len(got2), len(names))
            check('the pause menu has a row for them, with the count (%s)' % want, want in rows, rows)
            await pg.evaluate(CLICK, ['#pauseMenu', 'Achievements']); await pg.wait_for_timeout(200)
            pgs = await pg.evaluate(PAGE); vis = await pg.evaluate("() => ({ pause: document.getElementById('pause').hidden })")
            check('which opens the page over the game', pgs['open'] and vis['pause'] and pgs['count'].startswith('%d of ' % (len(got2) + 1)), (pgs['count'], vis))
            check('nothing is marked new on a first visit, when everything would be', not any(r['isNew'] for r in pgs['rows']), [r['name'] for r in pgs['rows'] if r['isNew']])
            await pg.locator('#awards .close').click(); await settle(pg)
            # wait for the end
            await pg.locator('#menuBtn').click(); await pg.wait_for_timeout(120); await pg.evaluate(CLICK, ['#pauseMenu', 'Settings']); await pg.wait_for_timeout(150)
            seg = await pg.evaluate("() => [...document.querySelectorAll('#segAwards button')].map(b => [b.textContent, b.getAttribute('aria-pressed')])")
            check('Settings says when to be told: right away (as it comes), at the end, or never', seg == [['Right away', 'true'], ['At the end', 'false'], ['Never', 'false']], seg)
            await pg.evaluate(CLICK, ['#segAwards', 'At the end']); await pg.wait_for_timeout(150)
            pop = await pg.evaluate(POP); seg = await pg.evaluate("() => [...document.querySelectorAll('#segAwards button')].map(b => b.getAttribute('aria-pressed'))")
            check('changing a setting is one, and with the sheet open it shows at the foot of the screen', pop and names['settings'] in pop['text'] and pop['cy'] > pop['H'] - 90 and seg == ['false', 'true', 'false'], (pop, seg))
            await pg.evaluate(CLICK, ['#segAwards', 'At the end']); await pg.wait_for_timeout(100)
            await pg.locator('#settings .close').click(); await settle(pg)
            await pg.evaluate("() => { __lacuna.awards.reset(); __lacuna.awards.store.seen = Date.now() - 1; __pops.length = 0; }")
            await my_turn(pg); await place(pg, wait=400)
            held = await pg.evaluate("() => __lacuna.awards.held"); pop = await pg.evaluate(POP); got = await pg.evaluate(GOT)
            check('set to the end, a pawn that finds one (%s) shows nothing yet' % ', '.join(held), 'pawn' in held and 'pawn' in got and pop is None and not await pg.evaluate("() => __pops.length"), (held, pop))
            res = await pg.evaluate(PLAY, {'seed': 5}); early = await pg.evaluate(LIST)
            lst = await listed(pg); log = await pg.evaluate("() => ({ pops: __pops, lists: __lists })")
            check('the result has the pond to itself for a moment before the list comes', early is None and lst is not None, early)
            check('nothing popped up while the game was played or counted', log['pops'] == [], log['pops'])
            n_found = len(res['got'])
            check('when the count is done, what the game turned up is listed on the pond (%d found; %s; "%s")' % (n_found, ', '.join(lst['rows']) if lst else None, lst and lst['rest']),
                  lst and len(log['lists']) == 1 and log['lists'][0]['phase'] == 'done' and 1 <= len(lst['rows']) <= 5 and lst['rows'][0] == names['count'], lst)
            shown = len(lst['rows']) if lst else 0
            cap = 5 if not lst or lst['B'] >= 420 else 4 if lst['B'] >= 300 else 3      # a phone's pond has room for four lines, a small window's for three
            check('at most %d lines on this screen, the last a count of the rest' % cap, lst and ((n_found <= cap and shown == n_found and lst['rest'] == '') or (n_found > cap and shown == cap - 1 and lst['rest'].startswith('and ') and lst['rest'].endswith(' more'))), (n_found, shown, lst and lst['rest']))
            check('the list sits in the middle of the pond, inside it, and clear of the buttons', lst and abs((lst['left'] + lst['right']) / 2 - lst['bcx']) < 1 and abs((lst['top'] + lst['bottom']) / 2 - lst['bcy']) < 1 and lst['left'] >= lst['bx'] and lst['top'] >= lst['by'] and lst['right'] <= lst['bx'] + lst['B'] and lst['bottom'] <= lst['by'] + lst['B']
                  and all(b[1] >= lst['bottom'] or b[3] <= lst['top'] or b[0] >= lst['right'] or b[2] <= lst['left'] for b in lst['btns']) and len(lst['btns']) == 2, lst)
            await pg.screenshot(path=str(SHOTS / 'aw_list_end.png'))
            # a tap on the pond beside it puts it away; shown again, a tap on it opens the page
            await pg.evaluate("(q) => T.tap(q.x, q.y)", {'x': lst['bcx'], 'y': lst['bottom'] + 14}); await pg.wait_for_timeout(120)
            check('a tap on the pond beside the list puts it away', (await pg.evaluate(LIST)) is None)
            await pg.evaluate("(ids) => __lacuna.awards.show(ids, 0, true)", res['got'][:3]); await listed(pg)
            await pg.locator('#found').click(); await pg.wait_for_timeout(200)
            pgs = await pg.evaluate(PAGE); news = [r['name'] for r in pgs['rows'] if r['isNew']]; got_now = await pg.evaluate(GOT)
            check('tapping the list opens the page, with everything found since the last visit marked new (%d)' % len(news), pgs['open'] and len(news) == len(got_now) == n_found + 1 and (await pg.evaluate(LIST)) is None, (news, got_now))
            await pg.locator('#awards .close').click(); await pg.wait_for_timeout(150)
            await pg.locator('#menuBtn').click(); await pg.wait_for_timeout(120); await pg.evaluate(CLICK, ['#pauseMenu', 'Achievements']); await pg.wait_for_timeout(200)
            pgs = await pg.evaluate(PAGE)
            check('and on the next visit they are not new any more', pgs['open'] and not any(r['isNew'] for r in pgs['rows']) and len(pgs['rows']) == len(got_now), [r['name'] for r in pgs['rows'] if r['isNew']])
            check('no errors on the page', not pg.errs, pg.errs)

            print('told right away, a game still keeps the count clear')
            pg = await person(br, prefs=QUICK); pages.append(pg)
            await pg.evaluate("() => __lacuna.start('ai', { start: 1 })"); await pg.wait_for_timeout(200)
            res = await pg.evaluate(PLAY, {'seed': 11, 'stopAtCount': True})
            await pg.wait_for_timeout(700)
            for _ in range(60):                                           # the count is playing: hold the button down for a moment, as a player would
                b = pg.locator('#seat0 .acts button.hold')
                if await b.count():
                    hb = await b.bounding_box(); await pg.mouse.move(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2); await pg.mouse.down(); await pg.wait_for_timeout(150); await pg.mouse.up(); break
                await pg.wait_for_timeout(100)
            held = await pg.evaluate("() => __lacuna.awards.held")
            res = await pg.evaluate(PLAY, {'seed': 11}); lst = await listed(pg)
            log = await pg.evaluate("() => ({ pops: __pops, lists: __lists })")
            during = [q for q in log['pops'] if q['phase'] in ('count', 'done')]
            check('pop-ups came during the placing (%d) and none during the count' % len(log['pops']), len(log['pops']) >= 3 and during == [], during)
            check('speeding the count up is one, and it waits for the list like anything else found then', 'hurry' in held and 'hurry' in res['got'] and 'lastin' in res['got'] and 'lastin' in held, (held, res['got']))
            check('the list at the end leads with what the count turned up', lst and lst['rows'][0] == (await pg.evaluate(NAMES))['count'], lst and lst['rows'])
            check('no errors on the page', not pg.errs, pg.errs)

        if 'never' in PARTS:
            print('set to never')
            pg = await person(br, prefs=dict(QUICK, awards='off')); pages.append(pg)
            await pg.evaluate(CLICK, ['#mainMenu', 'One player']); await pg.wait_for_timeout(200)
            res = await pg.evaluate(PLAY, {'seed': 3}); await pg.wait_for_timeout(2800)
            log = await pg.evaluate("() => ({ pops: __pops, lists: __lists })"); lst = await pg.evaluate(LIST)
            check('a whole game shows no pop-up and no list', log['pops'] == [] and log['lists'] == [] and lst is None, log)
            check('and they are collected all the same (%d)' % len(res['got']), len(res['got']) >= 5 and 'count' in res['got'], res['got'])
            await pg.evaluate("() => __lacuna.toTitle()"); await pg.wait_for_timeout(150)
            e = await pg.evaluate(ENTRY)
            check('the title shows the count and the last three found', e['num'].startswith('%d of ' % len(res['got'])) and 'o' not in e['last'], e)
            check('no errors on the page', not pg.errs, pg.errs)

        if 'two' in PARTS:
            print('two players, across the screen')
            for (w, h, rots, tag) in ((390, 760, (0, math.pi), 'upright'), (760, 390, (-math.pi / 2, math.pi / 2), 'sideways')):
                pg = await person(br, w, h, prefs=QUICK); pages.append(pg); names = await pg.evaluate(NAMES)
                await pg.evaluate("() => __lacuna.start('2p', { start: 0 })"); await settle(pg)
                await opening(pg, 0); await settle(pg)
                await my_turn(pg, 0); await pg.evaluate("() => { __pops.length = 0; }"); await place(pg, 0, wait=450)
                a = await pg.evaluate(POP)
                await my_turn(pg, 1); await settle(pg); await pg.evaluate("() => { __lacuna.awards.reset(); __pops.length = 0; }"); await place(pg, 1, wait=450)
                b = await pg.evaluate(POP)
                check('%s: gold\u2019s pop-up is on gold\u2019s side of the pond, facing gold' % tag, rim(a, rots[0]) and inside(a, a['W'], a['H']), a)
                check('%s: silver\u2019s ("%s") is on silver\u2019s side, facing silver' % (tag, (b or {}).get('text')), b and names['pawn'] in b['text'] and rim(b, rots[1]) and inside(b, b['W'], b['H']), b)
                await pg.screenshot(path=str(SHOTS / ('aw_two_%s_pop.png' % tag)))
                res = await pg.evaluate(PLAY, {'seed': 8}); lst = await listed(pg)
                check('%s: the list at the end faces gold, whose side the menu is on, and stays on screen' % tag, lst and abs(lst['rot'] - rots[0]) < 1e-6 and inside(lst, lst['W'], lst['H']) and names['two'] in lst['rows'], lst)
                check('%s: a two-player game earns for both sides, and wins and losses against the computer are left alone' % tag, 'two' in res['got'] and res['n']['wins'] == 0 and res['n']['losses'] == 0 and res['n']['games'] == 1 and 'win' not in res['got'] and 'loss' not in res['got'], (res['got'], res['n']))
                await pg.screenshot(path=str(SHOTS / ('aw_two_%s_list.png' % tag)))
                check('%s: no errors on the page' % tag, not pg.errs, pg.errs)

        if 'kept' in PARTS:
            print('kept between visits')
            pg = await person(br, prefs=QUICK); pages.append(pg); names = await pg.evaluate(NAMES)
            await pg.evaluate(CLICK, ['#mainMenu', 'One player']); await pg.wait_for_timeout(200)
            await pg.evaluate(PLAY, {'seed': 2, 'stopAt': 4}); await pg.wait_for_timeout(200)
            before = await pg.evaluate("() => ({ got: __lacuna.awards.store.got, n: __lacuna.awards.store.n, save: JSON.parse(localStorage.getItem('lacuna.save.v1')) })")
            check('a game in hand is saved with its log: every pawn, the opening flower, when', before['save'] and len(before['save']['moves']) == 4 and before['save']['bonus'] == {'p': 0, 'c': 3} and before['save']['at'] > 0 and 'mid' not in before['save'], before['save'] and {k: v for k, v in before['save'].items() if k != 'state'})
            await pg.reload(); await pg.wait_for_timeout(350); await pg.evaluate(HELPERS)
            after = await pg.evaluate("() => ({ got: __lacuna.awards.store.got, n: __lacuna.awards.store.n })"); e = await pg.evaluate(ENTRY)
            order = sorted(before['got'], key=lambda k: -before['got'][k])
            emoji = await pg.evaluate("() => Object.fromEntries(__lacuna.awards.list.map(a => [a.id, a.e]))")
            check('after a reload everything found is still there (%d), and the title shows the last three' % len(after['got']), after == {'got': before['got'], 'n': before['n']} and e['num'].startswith('%d of ' % len(after['got'])) and set(e['last']) <= set(emoji[k] for k in before['got']) and e['last'][0] in [emoji[k] for k in order if before['got'][k] == before['got'][order[0]]], (e, order[:3]))
            await pg.evaluate("() => __lacuna.awards.pretend(Date.now() + 13 * 3600e3)")
            await pg.evaluate(CLICK, ['#mainMenu', 'Continue']); await pg.wait_for_timeout(300)
            st = await pg.evaluate("() => ({ got: Object.keys(__lacuna.awards.store.got), moves: __lacuna.game.moves.length, turn: __lacuna.awards.turn && __lacuna.awards.turn.t0, pawns: __lacuna.game.state.pawns.length })")
            check('carrying the game on half a day later is one ("%s"), and the log comes back with it' % names['wherewerewe'], 'wherewerewe' in st['got'] and st['moves'] == 4 and st['pawns'] == 4, st)
            check('a turn picked up from a saved game is not timed', st['turn'] is None, st)
            await pg.evaluate("() => __lacuna.awards.pretend(null)")
            await my_turn(pg); await place(pg, wait=200)
            mv = await pg.evaluate("() => __lacuna.game.moves[4]")
            check('so the pawn placed then has no time against it', mv and mv['p'] == 0 and mv['ms'] is None, mv)
            # leave in the middle of the count
            await pg.evaluate(PLAY, {'seed': 2, 'stopAtCount': True}); await pg.wait_for_timeout(900)
            save = await pg.evaluate("() => JSON.parse(localStorage.getItem('lacuna.save.v1'))")
            check('a game left during the count is saved as it stood before it, marked as left mid-count', save and save.get('mid') is True and save['state']['phase'] == 'resolve' and len(save['moves']) == 12, save and {k: v for k, v in save.items() if k not in ('state', 'moves')})
            await pg.reload(); await pg.wait_for_timeout(350); await pg.evaluate(HELPERS)
            await pg.evaluate(CLICK, ['#mainMenu', 'Continue']); await pg.wait_for_timeout(300)
            res = await pg.evaluate(PLAY, {'seed': 2}); lst = await listed(pg)
            check('coming back to it is one ("%s"), listed when the count ends' % names['asyouwere'], 'asyouwere' in res['got'] and res['n']['games'] == 1 and lst and len(lst['rows']) >= 1, (res['got'], lst and lst['rows']))
            check('no errors on the page', not pg.errs, pg.errs)

            # a game saved before there was a log
            pg = await person(br, prefs=QUICK); pages.append(pg)
            await pg.evaluate(CLICK, ['#mainMenu', 'One player']); await pg.wait_for_timeout(200)
            await pg.evaluate(PLAY, {'seed': 4, 'stopAt': 6}); await pg.wait_for_timeout(200)
            old = await pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('lacuna.save.v1')); delete s.moves; delete s.bonus; delete s.at; delete s.spent; return JSON.stringify(s); }")
            pg = await person(br, prefs=QUICK, save=old); pages.append(pg)
            await pg.evaluate(CLICK, ['#mainMenu', 'Continue']); await pg.wait_for_timeout(300)
            st = await pg.evaluate("() => ({ moves: __lacuna.game.moves, partial: !!__lacuna.game.partial, spent: __lacuna.game.spent })")
            check('a game saved before any of this is picked up with its pawns counted and their colors unknown', st['partial'] and len(st['moves']) == 6 and all(m['c'] == -1 and m['ms'] is None for m in st['moves']) and st['spent'] is None, st)
            res = await pg.evaluate(PLAY, {'seed': 4}); await pg.wait_for_timeout(600)
            check('it carries on and finishes without trouble (%d found)' % len(res['got']), 'count' in res['got'] and res['n']['games'] == 1 and not pg.errs, (res['got'], pg.errs))
            check('and nothing is made of the pawns whose colors nobody wrote down, or of a time nobody kept', not ({'sampler', 'two-tone', 'sampler-win', 'fast', 'slow', 'echo'} & set(res['got'])), res['got'])

            # a store that is not what it should be
            for label, junk in (('rubbish', 'not json at all'), ('the wrong shape', {'v': 1, 'got': 5, 'n': 'lots'}), ('half of one', {'got': {'pour': 1, 'no-such-thing': 2}, 'n': {'games': 3}})):
                pg = await person(br, store=junk); pages.append(pg)
                e = await pg.evaluate(ENTRY); n = await pg.evaluate("() => __lacuna.awards.store.n")
                await pg.locator('#awBtn').click(); await pg.wait_for_timeout(150); pgs = await pg.evaluate(PAGE)
                check('a kept store that is %s is mended, not tripped over ("%s")' % (label, e['num']), not pg.errs and pgs['open'] and isinstance(n.get('games'), int) and len(n['lv']) == 7 and (label != 'half of one' or (n['games'] == 3 and e['num'].startswith('1 of '))), (e, n, pg.errs))

        if 'menus' in PARTS:
            print('the ones earned in menus and with the hands')
            pg = await person(br, prefs=QUICK); pages.append(pg); names = await pg.evaluate(NAMES)
            await pg.evaluate(CLICK, ['#mainMenu', 'How to play']); await pg.wait_for_timeout(150)
            check('opening How to play ("%s")' % names['rules'], 'rules' in await pg.evaluate(GOT))
            how = await pg.evaluate("() => document.getElementById('how').textContent")
            check('How to play mentions them', 'chievements' in how, how[-400:])
            await pg.locator('#how .close').click(); await settle(pg)
            for k in range(6): await pg.locator('#title .word').click()
            six = 'knock' in await pg.evaluate(GOT)
            await pg.locator('#title .word').click(); await pg.wait_for_timeout(450); pop = await pg.evaluate(POP)
            e = await pg.evaluate(ENTRY)
            check('the name on the title, tapped seven times and not six ("%s"); on the title it pops up on the pool\u2019s rim, above the way in' % names['knock'], not six and 'knock' in await pg.evaluate(GOT) and pop and names['knock'] in pop['text'] and rim(pop, 0) and pop['bottom'] <= e['top'] + 0.5, (pop, e))
            await pg.evaluate(CLICK, ['#mainMenu', 'Settings']); await pg.wait_for_timeout(150)
            await pg.evaluate(CLICK, ['#segSound', 'On']); got = await pg.evaluate(GOT)
            check('pressing the setting already chosen changes nothing and earns nothing', 'settings' not in got, got)
            await pg.evaluate(CLICK, ['#segSound', 'Off']); await pg.evaluate(CLICK, ['#segSound', 'On']); await pg.wait_for_timeout(100)
            got = await pg.evaluate(GOT)
            check('sound off and straight back on ("%s")' % names['mic'], 'mic' in got and 'settings' in got, got)
            lv = pg.locator('#levels button')
            for k in (2, 2, 4, 0, 5): await lv.nth(k).click()
            four = 'thermo' in await pg.evaluate(GOT)
            await lv.nth(1).click(); await pg.wait_for_timeout(100)
            check('the computer\u2019s level changed five times without a game, the same one twice counting once ("%s")' % names['thermo'], not four and 'thermo' in await pg.evaluate(GOT), await pg.evaluate("() => __lacuna.awards.store.n.flips"))
            await pg.locator('#settings .close').click(); await pg.wait_for_timeout(100)
            await pg.evaluate("() => __lacuna.start('ai', { start: 0 })"); await pg.wait_for_timeout(200)
            await opening(pg); await my_turn(pg); await pg.wait_for_timeout(300)
            for k in range(3):
                await pg.locator('#menuBtn').click(); await pg.wait_for_timeout(80); await pg.evaluate(CLICK, ['#pauseMenu', 'Start over']); await pg.wait_for_timeout(150)
                if k == 1: two = 'again' in await pg.evaluate(GOT)
            check('starting over three times running ("%s")' % names['again'], not two and 'again' in await pg.evaluate(GOT), await pg.evaluate("() => __lacuna.awards.store.n.restarts"))
            await opening(pg); await my_turn(pg); await pg.wait_for_timeout(200)
            # a pawn let go where no line runs, three times in one turn
            for k in range(3):
                em = await pg.evaluate("() => T.empty(2.0)")
                if em: await pg.evaluate("(e) => T.tap(e.s.x, e.s.y)", em); await pg.wait_for_timeout(450)
                if k == 1: two = 'butter' in await pg.evaluate(GOT)
            tr = await pg.evaluate("() => __lacuna.awards.turn")
            check('a pawn dropped where it cannot go, three times in one turn ("%s")' % names['butter'], em and not two and 'butter' in await pg.evaluate(GOT) and tr['misses'] == 3, tr)
            # two pairs through one spot: tap the pawn for the other
            cr = await pg.evaluate("() => T.crossing()")
            if cr:
                await pg.wait_for_timeout(1700)
                await pg.evaluate("(c) => T.tap(c.s.x, c.s.y)", cr); await pg.wait_for_timeout(120); s1 = await pg.evaluate("() => __lacuna.ui.sel && [__lacuna.ui.sel.line.i, __lacuna.ui.sel.line.j]")
                await pg.evaluate("(c) => T.tap(c.s.x, c.s.y)", cr); await pg.wait_for_timeout(120); s2 = await pg.evaluate("() => __lacuna.ui.sel && [__lacuna.ui.sel.line.i, __lacuna.ui.sel.line.j]")
                tr = await pg.evaluate("() => __lacuna.awards.turn")
                check('tapping the pawn for the other pair in the same spot ("%s"), and both pairs count as tried' % names['planb'], s1 and s2 and s1 != s2 and 'planb' in await pg.evaluate(GOT) and tr['tried'] == 2, (s1, s2, tr))
            else: check('a crossing to try Plan B on', False, 'none on this pond')
            # turning the screen round in the middle of a game
            await pg.set_viewport_size({'width': 760, 'height': 390}); await pg.wait_for_timeout(300)
            check('turning the screen round in the middle of a game ("%s")' % names['turn'], 'turn' in await pg.evaluate(GOT))
            await pg.set_viewport_size({'width': 390, 'height': 760}); await pg.wait_for_timeout(300)
            # the small hours
            night = await pg.evaluate("() => { const d = new Date(2027, 0, 1, 2, 30, 0); __lacuna.awards.pretend(d.getTime()); return d.getTime(); }")
            await pg.evaluate("() => { __lacuna.prefs.sound = false; }")
            res = await pg.evaluate(PLAY, {'seed': 6}); await pg.wait_for_timeout(300)
            check('a game finished at half past two on New Year\u2019s morning, with the sound off ("%s", "%s", "%s")' % (names['night'], names['newyear'], names['quiet']), {'night', 'newyear', 'quiet'} <= set(res['got']) and 'dawn' not in res['got'] and 'wish' not in res['got'], res['got'])
            check('the times kept are the pretend clock\u2019s', res['n']['lastPlay'] == night and res['n']['todayKey'] == '2027-1-1', (res['n']['lastPlay'], res['n']['todayKey']))
            check('no errors on the page', not pg.errs, pg.errs)

        if 'daily' in PARTS:
            print('the daily game')
            DAY = '2026-12-18'
            pg = await person(br, prefs=QUICK); pages.append(pg); names = await pg.evaluate(NAMES)
            await pg.evaluate("(d) => { __lacuna.daily.pretend(d); __lacuna.toTitle(); }", DAY)
            await pg.evaluate(CLICK, ['#mainMenu', 'Daily game']); await pg.wait_for_timeout(300)
            res = await pg.evaluate(PLAY, {'seed': 9}); lst = await listed(pg)
            rec = await pg.evaluate("(d) => __lacuna.daily.record(d)", DAY)
            won = rec['won']; lost = not rec['won'] and not rec.get('drawn')
            check('finishing it is one ("%s"); winning it first go is another, and only then (%s)' % (names['daily'], 'won' if won else 'lost'), 'daily' in res['got'] and ('d-first' in res['got']) == bool(won) and res['n']['dailyDays'] == 1 and res['n']['dailyRun'] == 1, (res['got'], rec))
            check('the list on the pond leaves Share and Menu free', lst and all(b[1] >= lst['bottom'] or b[3] <= lst['top'] or b[0] >= lst['right'] or b[2] <= lst['left'] for b in lst['btns']) and len(lst['btns']) == 2, lst)
            await pg.locator('#seat0 .acts button', has_text='Share').click(); await pg.wait_for_timeout(300)
            got = await pg.evaluate(GOT); pop = await pg.evaluate(POP)
            check('Share copies the result, which is one ("%s"); sharing a loss is another, and only then' % names['share'], 'share' in got and ('sport' in got) == bool(lost) and (await pg.evaluate(LIST)) is None and pop is not None, (got, pop))
            clip = await pg.evaluate("() => navigator.clipboard.readText()")
            check('and the result that was copied has nothing about achievements in it', clip.startswith('Lacuna daily, Dec 18') and 'chievement' not in clip, clip)
            await pg.evaluate(CLICK, ['#shareMenu', 'Play again']); await pg.wait_for_timeout(300)
            res2 = await pg.evaluate(PLAY, {'seed': 10}); await pg.wait_for_timeout(400)
            check('a second go at the same pond is not a second day', res2['n']['dailyDays'] == 1 and res2['n']['dailyRun'] == 1 and res2['n']['games'] == 2, res2['n'])
            for k in range(3):
                await pg.locator('#menuBtn').click(); await pg.wait_for_timeout(80); await pg.evaluate(CLICK, ['#pauseMenu', 'Start over']); await pg.wait_for_timeout(200)
                if k == 1: four = 'd-try5' in await pg.evaluate(GOT)
            tries = await pg.evaluate("() => __lacuna.game.try")
            check('the fifth start on one day\u2019s pond ("%s")' % names['d-try5'], tries == 5 and not four and 'd-try5' in await pg.evaluate(GOT), tries)
            # the next two days: a run of three
            for d in ('2026-12-19', '2026-12-20'):
                await pg.evaluate("(d) => { __lacuna.daily.pretend(d); __lacuna.toTitle(); }", d)
                await pg.evaluate(CLICK, ['#mainMenu', 'Daily game']); await pg.wait_for_timeout(300)
                res3 = await pg.evaluate(PLAY, {'seed': 12})
            check('three days running ("%s")' % names['d-3'], 'd-3' in res3['got'] and res3['n']['dailyRun'] == 3 and res3['n']['dailyDays'] == 3, res3['n'])
            check('no errors on the page', not pg.errs, pg.errs)

        if 'sizes' in PARTS:
            print('sizes')
            longest = await pages[0].evaluate("() => { const L = __lacuna.awards.list; return { pop: L.filter(a => a.when !== 'end').sort((a, b) => b.name.length - a.name.length)[0].id, name: L.slice().sort((a, b) => b.name.length - a.name.length)[0].id, hows: L.slice().sort((a, b) => b.how.length - a.how.length).slice(0, 7).map(a => a.id) }; }") if pages else None
            for (w, h, tag) in ((320, 568, 'small phone'), (568, 320, 'small phone on its side'), (393, 852, 'phone'), (852, 393, 'phone on its side'), (540, 720, 'one Duo screen'), (720, 540, 'one Duo screen on its side'), (1114, 720, 'both Duo screens'), (820, 1180, 'iPad'), (1180, 820, 'iPad on its side'), (1366, 1024, 'big iPad on its side'),
                              (360, 520, 'small embed'), (300, 420, 'tiny window'), (520, 760, 'chat side panel'), (900, 860, 'near-square window'), (1440, 800, 'laptop window')):
                pg = await person(br, w, h, prefs=QUICK); pages.append(pg)
                if longest is None: longest = await pg.evaluate("() => { const L = __lacuna.awards.list; return { pop: L.filter(a => a.when !== 'end').sort((a, b) => b.name.length - a.name.length)[0].id, name: L.slice().sort((a, b) => b.name.length - a.name.length)[0].id, hows: L.slice().sort((a, b) => b.how.length - a.how.length).slice(0, 7).map(a => a.id) }; }")
                e = await pg.evaluate(ENTRY); problems = []
                cx, cy = (e['left'] + e['right']) / 2, (e['top'] + e['bottom']) / 2
                # the way in: on screen, beside the pool and clear of the water
                near = math.hypot(max(abs(cx - e['bcx']) - (e['right'] - e['left']) / 2, 0), max(abs(cy - e['bcy']) - (e['bottom'] - e['top']) / 2, 0))
                if not inside(e, e['W'], e['H'], 2): problems.append(('entry off screen', e))
                if near < e['clearR']: problems.append(('entry over the pool', near, e['clearR']))
                if e['right'] - e['left'] < 44 or e['bottom'] - e['top'] < 44: problems.append(('entry too small to tap', e))
                # every pop-up there could be, on each side, and the longest name of all
                await pg.evaluate("() => __lacuna.start('2p', { start: 0 })"); await settle(pg)
                for who in (0, 1):
                    await pg.evaluate("([id, who]) => __lacuna.awards.show([id], who)", [longest['pop'], who]); await pg.wait_for_timeout(450)
                    q = await pg.evaluate(POP); rot = await pg.evaluate("(w) => __lacuna.layout.seats[w].rot", who)
                    if not q or not inside(q, q['W'], q['H'], 2): problems.append(('pop-up off screen', who, q))
                    elif not rim(q, rot): problems.append(('pop-up out of place', who, q))
                    if who == 0 and tag in ('small phone', 'iPad on its side'): await pg.screenshot(path=str(SHOTS / ('aw_size_pop_%dx%d.png' % (w, h))))
                    await settle(pg, 0)
                # the fullest list there could be
                await pg.evaluate("(ids) => { __lacuna.fx.final = true; __lacuna.awards.show(ids, 0, true); }", longest['hows']); lst = await listed(pg)
                if not lst or not inside(lst, lst['W'], lst['H'], 2): problems.append(('list off screen', lst))
                elif not (lst['left'] >= lst['bx'] - 1 and lst['top'] >= lst['by'] - 1 and lst['right'] <= lst['bx'] + lst['B'] + 1 and lst['bottom'] <= lst['by'] + lst['B'] + 1): problems.append(('list wider than the pond', lst))
                if tag in ('small phone', 'iPad on its side', 'both Duo screens'): await pg.screenshot(path=str(SHOTS / ('aw_size_list_%dx%d.png' % (w, h))))
                # one player: the same list, upright
                await pg.evaluate("() => __lacuna.start('ai', { start: 0 })"); await pg.wait_for_timeout(150)
                await pg.evaluate("(ids) => { __lacuna.fx.final = true; __lacuna.awards.show(ids, 0, true); }", longest['hows']); lst1 = await listed(pg)
                if not lst1 or not inside(lst1, lst1['W'], lst1['H'], 2) or lst1['rot'] != 0: problems.append(('one-player list off screen', lst1))
                elif not (lst1['left'] >= lst1['bx'] - 1 and lst1['top'] >= lst1['by'] - 1 and lst1['right'] <= lst1['bx'] + lst1['B'] + 1 and lst1['bottom'] <= lst1['by'] + lst1['B'] + 1): problems.append(('one-player list wider than the pond', lst1))
                # the page and the setting
                await pg.locator('#found').click(); await pg.wait_for_timeout(200); pgs = await pg.evaluate(PAGE)
                if not pgs['open'] or pgs['wide'] > pgs['room']: problems.append(('page too wide', pgs['wide'], pgs['room']))
                await pg.locator('#awards .close').click(); await pg.wait_for_timeout(100)
                await pg.locator('#menuBtn').click(); await pg.wait_for_timeout(100); await pg.evaluate(CLICK, ['#pauseMenu', 'Settings']); await pg.wait_for_timeout(150)
                seg = await pg.evaluate("() => { const sh = document.getElementById('settings'), s = document.getElementById('segAwards'), r = s.getBoundingClientRect(), c = sh.querySelector('.col').getBoundingClientRect(); s.scrollIntoView(); return { left: r.left, right: r.right, cl: c.left, cr: c.right, wide: sh.scrollWidth, room: sh.clientWidth, hs: [...s.children].map(b => b.getBoundingClientRect().height), tops: [...s.children].map(b => Math.round(b.getBoundingClientRect().top)) }; }")
                if seg['right'] > seg['cr'] + 0.5 or seg['wide'] > seg['room'] or min(seg['hs']) < 44 or len(set(seg['tops'])) != 1: problems.append(('setting does not fit', seg))
                if tag == 'small phone': await pg.screenshot(path=str(SHOTS / 'aw_size_setting_320.png'))
                if pg.errs: problems.append(('page errors', pg.errs))
                check('%s (%d\u00d7%d): the way in, the pop-ups either side, the fullest list, the page and the setting all fit' % (tag, w, h), not problems, problems)

        await br.close()
    print('\n%d passed, %d failed' % (ok, bad))
    sys.exit(1 if bad else 0)
asyncio.run(main())
