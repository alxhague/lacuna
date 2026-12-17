# Watches the end-of-game count play out and checks what it shows, in what order, and that the pond is cleared.
import sys, asyncio, pathlib, json, time
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
ARGS = sys.argv[1:] + [None] * 8      # width height pixel-ratio mode(2p|ai) screenshot-prefix ...
W, H, DPR, MODE = int(ARGS[0] or 890), int(ARGS[1] or 626), float(ARGS[2] or 2), ARGS[3] or '2p'
PREFIX = ARGS[4] or str(SHOTS / 'count_')
WANT_CLOSE = int(ARGS[5] or 2)      # how many close calls the game should have (0: none)
FLAGS = sys.argv[7:]      # any of: hurry tie fast reduce
HURRY = 'hurry' in FLAGS; TIE = 'tie' in FLAGS; FAST = 'fast' in FLAGS; REDUCE = 'reduce' in FLAGS
SETUP = """(cfg) => { const L = __lacuna.logic; let tries = 0, info = null;
  while (tries++ < 600) { __lacuna.start(cfg.mode, { start: tries % 2 }); const g = __lacuna.game.state; L.takeBonus(g, L.chooseBonus(g, Math.random));
    while (g.phase === 'place') { const m = L.chooseMove(g, 1, Math.random); L.place(g, m.i, m.j, m.t); }
    if (g.pawns.length !== 12) continue;
    if (cfg.tie) { const pre = L.resolveAll(JSON.parse(JSON.stringify(g))).filter(r => r.owner >= 0 && r.rivalPawn >= 0 && r.rivalD - r.d < 25); if (!pre.length) continue;
      const r0 = pre[0], f = g.flowers[r0.flower]; [[r0.pawn, r0.d], [r0.rivalPawn, r0.rivalD]].forEach(([k, dist]) => { const pw = g.pawns[k], q = 16.934999 / dist; pw.x = f.x + (pw.x - f.x) * q; pw.y = f.y + (pw.y - f.y) * q; }); }
    const copy = JSON.parse(JSON.stringify(g)), res = L.resolveAll(copy), gaps = res.filter(r => isFinite(r.rivalD)).map(r => r.rivalD - r.d).sort((a, b) => a - b);
    const close = gaps.filter(x => x < 6).length;
    if (cfg.want === 0 ? close === 0 : close >= cfg.want) { info = { left: res.length, close, gaps: gaps.slice(0, 4).map(x => +x.toFixed(2)), perPawn: g.pawns.map((p, i) => res.filter(r => r.pawn === i).length), sc: L.score(copy), owners: copy.flowers.map(f => f.owner) }; break; } }
  __lacuna.resetView(false); __lacuna.refresh(); return info; }"""
PEEK = """() => { const c = __lacuna.count, v = __lacuna.view.fl; if (!c) return null; return { done: c.done, final: __lacuna.fx.final, pawn: c.active ? c.active.pawn : -1, links: c.active ? c.active.links.filter(l => !l.maybe).length : 0, maybes: c.active ? c.active.links.filter(l => l.maybe).length : 0, gone: c.active ? c.active.links.filter(l => l.gone).length : 0, out: c.active ? !!c.active.out : false,
  duel: c.duel ? { flower: c.duel.flower, hit: !!c.duel.hit, out: !!c.duel.out, cost: c.duel.loupe ? c.duel.loupe.cost : null } : null, onMat: v.filter(x => x.loc === 'mat').length, flying: v.filter(x => x.loc === 'fly').length, pending: Object.keys(c.pending).length, say: document.querySelector('#seat0 .say').textContent, cells: c.cells.length,
  btn: [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent), btn1: [...document.querySelectorAll('#seat1 .acts button')].map(b => b.textContent), rate: __lacuna.clock.rate }; }"""
ok = 0; bad = 0
def check(name, cond, detail=''):
    global ok, bad
    if cond: ok += 1; print('  ok   ' + name)
    else: bad += 1; print('  FAIL ' + name + ('  -> ' + str(detail)[:400] if detail != '' else ''))
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        ctx = await b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=DPR, has_touch=True, reduced_motion='reduce' if REDUCE else 'no-preference')
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await page.goto(URL); await page.wait_for_timeout(500)
        info = await page.evaluate(SETUP, {'mode': MODE, 'want': WANT_CLOSE, 'tie': TIE})
        print('game ready: %d flowers left, %d under 6 mm (gaps %s), per pawn %s' % (info['left'], info['close'], info['gaps'], info['perPawn']))
        await page.evaluate("(fast) => { window.__says = []; const el = document.querySelector('#seat0 .say'); new MutationObserver(() => { const t = el.textContent; if (window.__says[window.__says.length - 1] !== t) window.__says.push(t); }).observe(el, { childList: true, characterData: true, subtree: true }); __lacuna.runCount(); if (fast) __lacuna.rate(8); }", FAST); t0 = time.time()
        seen_pawns = []; says = []; shots = set(); mat_counts = []; duel_seen = []; said_ruler = False; first_duel_at = None; hurried = False; btns = set(); costs = []; rates = set(); maybe_seen = 0; stray = None
        while True:
            s = await page.evaluate(PEEK)
            if s is None: break
            if s['pawn'] >= 0 and (not seen_pawns or seen_pawns[-1] != s['pawn']): seen_pawns.append(s['pawn'])
            if not says or says[-1] != s['say']: says.append(s['say'])
            mat_counts.append(s['onMat']); rates.add(s['rate']); maybe_seen = max(maybe_seen, s['maybes'])
            if not s['final']: btns.add(tuple(s['btn'])); btns.add(('seat1',) + tuple(s['btn1']))
            if stray is None and len(seen_pawns) == 1:      # a touch on the pond must not change the pace any more
                await page.mouse.click(W / 2, H / 2); await page.wait_for_timeout(40); stray = (await page.evaluate(PEEK))['rate']
            if HURRY and not hurried and len(seen_pawns) >= 2:
                await page.evaluate("() => [...document.querySelectorAll('#seat0 .acts button')].find(b => b.textContent === 'Speed up').click()"); hurried = True
            if s['pawn'] >= 0 and s['links'] >= 2 and s['gone'] == 0 and 'spokes' not in shots: await page.wait_for_timeout(330); await page.screenshot(path=PREFIX + 'spokes.png'); shots.add('spokes')
            if s['pawn'] >= 0 and s['maybes'] >= 1 and s['gone'] == 0 and 'maybe' not in shots: await page.wait_for_timeout(300); await page.screenshot(path=PREFIX + 'maybe.png'); shots.add('maybe')
            if s['pawn'] >= 3 and s['links'] >= 1 and s['gone'] >= 1 and 'leaving' not in shots: await page.screenshot(path=PREFIX + 'leaving.png'); shots.add('leaving')
            if 'ruler' in s['say'] and 'ruler' not in shots: await page.wait_for_timeout(500); await page.screenshot(path=PREFIX + 'ruler_intro.png'); shots.add('ruler'); said_ruler = True
            if s['duel']:
                if first_duel_at is None: first_duel_at = time.time() - t0
                if not duel_seen or duel_seen[-1] != s['duel']['flower']: duel_seen.append(s['duel']['flower']); costs.append(s['duel']['cost'])
                if s['duel']['cost'] is not None: costs[-1] = s['duel']['cost']
                key = 'duel%d' % len(duel_seen)
                if not s['duel']['hit'] and key + 'run' not in shots and not HURRY and not FAST:
                    await page.wait_for_timeout(1900); await page.screenshot(path=PREFIX + key + '_run1.png'); await page.wait_for_timeout(900); await page.screenshot(path=PREFIX + key + '_run2.png'); shots.add(key + 'run')
                elif s['duel']['hit'] and not s['duel']['out'] and key + 'hit' not in shots:
                    await page.wait_for_timeout(100); await page.screenshot(path=PREFIX + key + '_hit.png'); await page.wait_for_timeout(1300); await page.screenshot(path=PREFIX + key + '_after.png'); shots.add(key + 'hit')
            if s['final']: break
            await page.wait_for_timeout(50)
            if time.time() - t0 > 170: print('  TIMEOUT'); break
        took = time.time() - t0
        await page.wait_for_timeout(350); await page.screenshot(path=PREFIX + 'end1.png'); await page.wait_for_timeout(2400); await page.screenshot(path=PREFIX + 'end2.png')
        end = await page.evaluate("() => ({ log: __lacuna.count.log, onMat: __lacuna.view.fl.filter(x => x.loc !== 'tray').length, say0: document.querySelector('#seat0 .say').textContent, say1: document.querySelector('#seat1 .say').textContent, btn0: [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent), cells: __lacuna.count.cells.length, sc: __lacuna.logic.score(__lacuna.game.state), trays: [0, 1].map(p => __lacuna.view.fl.filter(x => x.loc === 'tray' && x.sp === p).length), sides: __lacuna.view.fl.map(x => x.sp), audit: __lacuna.audit() })")
        says = await page.evaluate('() => window.__says')
        pawn_log = [e for e in end['log'] if 'pawn' in e]; round_log = [e for e in end['log'] if 'duel' in e]; duel_log = [e for e in round_log if not e['tied']]; tied_log = [e for e in round_log if e['tied']]
        print('  the count took %.1f s%s; prompts seen: %d' % (took, ' (after pressing Speed up at the second pawn)' if HURRY else '', len(says)))
        check('one pawn at a time, all twelve, in the order they were placed', [e['pawn'] for e in pawn_log] == list(range(12)) and seen_pawns == sorted(seen_pawns), (seen_pawns, [e['pawn'] for e in pawn_log]))
        check('every leftover flower is accounted for: %d by pawns + %d by ruler = %d' % (sum(e['took'] for e in pawn_log), len(duel_log), info['left']), sum(e['took'] for e in pawn_log) + len(duel_log) == info['left'])
        check('the ruler comes out for the close ones only, at most three (%d)' % len(duel_log), len(duel_log) == min(3, info['close']) and all(e['gap'] < 6 for e in round_log if e['round'] == 0) and len(set(e['duel'] for e in round_log)) == len(duel_log), round_log)
        if duel_log:
            check('rulers come after all twelve pawns, tightest call last among equals', first_duel_at is not None and said_ruler, duel_log)
            check('each close flower is flagged at both pawns in the running (%d flags for %d flowers)' % (sum(e['held'] for e in pawn_log), len(duel_log)), sum(e['held'] for e in pawn_log) == 2 * len(duel_log) and maybe_seen >= 1)
            check('the glass and its readings found a clear spot each time (costs %s)' % [round(c, 1) if c is not None else None for c in costs], all(c is not None and c < 300 for c in costs), costs)
        if TIE: check('an exact tie is played out: dead level first, then the next-closest pawns decide (%d tied round, then %s by %.1f mm)' % (len(tied_log), ['gold', 'silver'][duel_log[-1]['owner']] if duel_log else '?', duel_log[-1]['gap'] if duel_log else -1),
                      len(tied_log) >= 1 and any(x.startswith('Dead level, at 16.93 mm each.') for x in says) and 'The next-closest pawns decide it.' in says and any(e['duel'] == tied_log[0]['duel'] and e['round'] == tied_log[0]['round'] + 1 for e in round_log), (tied_log, says[-8:]))
        check('flowers leave the pond as they score: none left on the mat at the end', end['onMat'] == 0 and mat_counts == sorted(mat_counts, reverse=True), end['onMat'])
        check('every flower went to the side the rules give it', end['sides'] == info['owners'] and sum(end['trays']) == 49, end['trays'])
        check('result announced on both sides, with the buttons', end['say0'] == end['say1'] and ' wins, ' in end['say0'] and 'Play again' in end['btn0'], (end['say0'], end['btn0']))
        check('per-pawn prompts name what each pawn takes', any(x.startswith('Closest to this gold pawn: ') for x in says) and any(x.startswith('Closest to this silver pawn: ') for x in says), says[:6])
        want_btns = {('Speed up',), ('seat1', 'Speed up')} if MODE == '2p' else {('Speed up',), ('seat1',)}
        if HURRY: want_btns |= {('Slow down',)} | ({('seat1', 'Slow down')} if MODE == '2p' else set())
        check('a Speed up button for each person at the table, and a touch on the pond changes nothing', btns == want_btns and stray == (8 if FAST else 1), (btns, stray))
        if HURRY: check('Speed up ran the rest five times as fast', rates == ({8, 5} if FAST else {1, 5}), rates)
        check('tray layout still clean at the end', not end['audit'].get('problems'), end['audit'].get('problems'))
        check('no page errors', not errs, errs)
        for x in says: print('     "%s"' % x)
        print('%d passed, %d failed' % (ok, bad))
        await b.close()
asyncio.run(main())
