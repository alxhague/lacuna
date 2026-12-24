# Watches the end-of-game count play out and checks what it shows, in what order, and that the pond is cleared.
import sys, asyncio, pathlib, json, time
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
ARGS = sys.argv[1:] + [None] * 8      # width height pixel-ratio mode(2p|ai) screenshot-prefix ...
W, H, DPR, MODE = int(ARGS[0] or 890), int(ARGS[1] or 626), float(ARGS[2] or 2), ARGS[3] or '2p'
PREFIX = ARGS[4] or str(SHOTS / 'count_')
WANT_CLOSE = int(ARGS[5] or 2)      # how many close calls the game should have (0: none)
FLAGS = sys.argv[7:]      # any of: hurry tie fast reduce rulerwin plainwin afterwin
HURRY = 'hurry' in FLAGS; TIE = 'tie' in FLAGS; FAST = 'fast' in FLAGS; REDUCE = 'reduce' in FLAGS
FINISH = 'ruler' if 'rulerwin' in FLAGS else 'plain' if 'plainwin' in FLAGS else 'after' if 'afterwin' in FLAGS else ''      # the kind of ending to look for
SETUP = """(cfg) => { const L = __lacuna.logic; let tries = 0, info = null;
  while (tries++ < 600) { __lacuna.start(cfg.mode, { start: tries % 2 }); const g = __lacuna.game.state; L.takeBonus(g, L.chooseBonus(g, Math.random));
    while (g.phase === 'place') { const m = L.chooseMove(g, 1, Math.random); L.place(g, m.i, m.j, m.t); }
    if (g.pawns.length !== 12) continue;
    if (cfg.tie) { const pre = L.resolveAll(JSON.parse(JSON.stringify(g))).filter(r => r.owner >= 0 && r.rivalPawn >= 0 && r.rivalD - r.d < 25); if (!pre.length) continue;
      const r0 = pre[0], f = g.flowers[r0.flower]; [[r0.pawn, r0.d], [r0.rivalPawn, r0.rivalD]].forEach(([k, dist]) => { const pw = g.pawns[k], q = 16.934999 / dist; pw.x = f.x + (pw.x - f.x) * q; pw.y = f.y + (pw.y - f.y) * q; }); }
    const copy = JSON.parse(JSON.stringify(g)), res = L.resolveAll(copy), gaps = res.filter(r => isFinite(r.rivalD)).map(r => r.rivalD - r.d).sort((a, b) => a - b);
    const close = gaps.filter(x => x < 6).length, plan = L.countPlan(copy, res, { closeMm: 6, closeMax: 3 }), endsOnRuler = !!plan.acts[plan.acts.length - 1].ruler;
    // the ending asked for: won by the ruler's very last call; won by a pawn's last flower with the ruler still to come; or won by a ruler's call with more calls after it
    if (cfg.finish === 'ruler' && !(plan.rulerFinish && !plan.after)) continue;
    if (cfg.finish === 'plain' && !(!plan.rulerFinish && plan.ruler.length >= 2 && plan.after === plan.ruler.length && endsOnRuler)) continue;
    if (cfg.finish === 'after' && !(plan.rulerFinish && plan.after >= 1)) continue;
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
        info = await page.evaluate(SETUP, {'mode': MODE, 'want': WANT_CLOSE, 'tie': TIE, 'finish': FINISH})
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
            if stray is None and len(seen_pawns) == 1:      # a finger held on the pond hurries the count along, and only for as long as it is held
                await page.mouse.move(W / 2, H / 2); await page.mouse.down(); await page.wait_for_timeout(60); held = (await page.evaluate(PEEK))['rate']
                await page.mouse.up(); await page.wait_for_timeout(40); stray = (held, (await page.evaluate(PEEK))['rate'])
                if FAST: await page.evaluate("() => __lacuna.rate(8)")
            if HURRY and not hurried and len(seen_pawns) >= 2:      # and from here a player keeps a finger down to the end
                await page.mouse.move(W / 2, H / 2); await page.mouse.down(); hurried = True
            if s['pawn'] >= 0 and s['links'] >= 2 and s['gone'] == 0 and 'spokes' not in shots: await page.wait_for_timeout(330); await page.screenshot(path=PREFIX + 'spokes.png'); shots.add('spokes')
            if s['pawn'] >= 0 and s['maybes'] >= 1 and s['gone'] == 0 and 'maybe' not in shots: await page.wait_for_timeout(300); await page.screenshot(path=PREFIX + 'maybe.png'); shots.add('maybe')
            if s['pawn'] >= 3 and s['links'] >= 1 and s['gone'] >= 1 and 'leaving' not in shots: await page.screenshot(path=PREFIX + 'leaving.png'); shots.add('leaving')
            if 'wins the game for' in s['say'] and 'beat' not in shots: await page.wait_for_timeout(250); await page.screenshot(path=PREFIX + 'wins_beat.png'); shots.add('beat')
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
            if time.time() - t0 > 260: print('  TIMEOUT'); break
        took = time.time() - t0
        still = await page.evaluate("() => ({ hurry: __lacuna.hurry, holds: __lacuna.holds })")      # the finger is still down, if one was: the count being over has let go of it
        if HURRY: await page.mouse.up()
        await page.wait_for_timeout(350); await page.screenshot(path=PREFIX + 'end1.png'); await page.wait_for_timeout(2400); await page.screenshot(path=PREFIX + 'end2.png')
        end = await page.evaluate("() => ({ log: __lacuna.count.log, onMat: __lacuna.view.fl.filter(x => x.loc !== 'tray').length, say0: document.querySelector('#seat0 .say').textContent, say1: document.querySelector('#seat1 .say').textContent, btn0: [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent), cells: __lacuna.count.cells.length, sc: __lacuna.logic.score(__lacuna.game.state), trays: [0, 1].map(p => __lacuna.view.fl.filter(x => x.loc === 'tray' && x.sp === p).length), sides: __lacuna.view.fl.map(x => x.sp), audit: __lacuna.audit(), plan: __lacuna.count.plan, landed: __lacuna.view.fl.map((v, i) => ({ i: i, t: v.land || 0 })).filter(x => x.t > 0).sort((a, b) => a.t - b.t).map(x => x.i), pairs: __lacuna.count.plan.ruler.map(i => { const r = __lacuna.logic.nearest(__lacuna.game.state, __lacuna.game.state.flowers[i]); return [r.mine.pawn, r.rival.pawn]; }), names: window.LACUNA_ASSETS.flowers.map(f => f.name) })")
        says = await page.evaluate('() => window.__says')
        pawn_log = [e for e in end['log'] if 'pawn' in e]; round_log = [e for e in end['log'] if 'duel' in e]; duel_log = [e for e in round_log if not e['tied']]; tied_log = [e for e in round_log if e['tied']]
        print('  the count took %.1f s%s; prompts seen: %d' % (took, ' (with a finger held down from the second pawn on)' if HURRY else '', len(says)))
        plan = end['plan']; order = [a['pawn'] for a in plan['acts'] if 'pawn' in a]; turn_log = [e for e in end['log'] if 'took' in e]
        it = iter(order); in_order = all(any(k == o for o in it) for k in seen_pawns)
        check('one pawn at a time, all twelve, each once, in the order chosen for the count', [e['pawn'] for e in turn_log] == order and sorted(order) == list(range(12)) and in_order, (seen_pawns, order))
        pawn_log = turn_log
        check('every leftover flower is accounted for: %d by pawns + %d by ruler = %d' % (sum(e['took'] for e in pawn_log), len(duel_log), info['left']), sum(e['took'] for e in pawn_log) + len(duel_log) == info['left'])
        check('the ruler comes out for the close ones only: the three tightest, and a fourth only if that one wins the game (%d)' % len(duel_log),
              len(duel_log) == len(plan['ruler']) and min(3, info['close']) <= len(duel_log) <= min(3, info['close']) + (1 if plan['rulerFinish'] else 0) and all(e['gap'] < 6 for e in round_log if e['round'] == 0) and [e['duel'] for e in round_log if e['round'] == 0] == plan['ruler'], round_log)
        if duel_log:
            acts_log = [('ruler' if 'ruler' in e else e['pawn']) for e in end['log'] if 'ruler' in e or 'took' in e]; acts_plan = [('ruler' if 'ruler' in a else a['pawn']) for a in plan['acts']]
            check('the ruler comes out once, last of all: after it no pawn takes another turn', acts_log == acts_plan and acts_plan.index('ruler') == len(acts_plan) - 1 == 12 and first_duel_at is not None and sum(1 for x in says if 'Out comes the ruler.' in x) == 1, (acts_log, acts_plan, first_duel_at, [x for x in says if 'ruler' in x]))
            before = set(acts_plan[:acts_plan.index('ruler')]); flags = sum(1 for pr in end['pairs'] for k in pr if k in before)
            check('each close flower is flagged at both pawns in the running for it, on their turns (%d flags for %d flowers)' % (sum(e['held'] for e in pawn_log), len(duel_log)), sum(e['held'] for e in pawn_log) == flags == 2 * len(duel_log) and maybe_seen >= 1, (flags, [e['held'] for e in pawn_log]))
            check('the glass and its readings found a clear spot each time (costs %s)' % [round(c, 1) if c is not None else None for c in costs], all(c is not None and c < 300 for c in costs), costs)
        if TIE: check('an exact tie is played out: dead level first, then the next-closest pawns decide (%d tied round, then %s by %.1f mm)' % (len(tied_log), ['gold', 'silver'][duel_log[-1]['owner']] if duel_log else '?', duel_log[-1]['gap'] if duel_log else -1),
                      len(tied_log) >= 1 and any(x.startswith('Dead level, at 16.93 mm each.') for x in says) and 'The next-closest pawns decide it.' in says and any(e['duel'] == tied_log[0]['duel'] and e['round'] == tied_log[0]['round'] + 1 for e in round_log), (tied_log, says[-8:]))
        check('flowers leave the pond as they score: none left on the mat at the end', end['onMat'] == 0 and mat_counts == sorted(mat_counts, reverse=True), end['onMat'])
        # the order: what the plan says, flower by flower, is what reached the trays; and the winning flower comes when it should
        want_order = [i for a in plan['acts'] for i in (a.get('ruler') or a.get('flowers'))]
        check('flowers reach the trays in exactly the order chosen (%d flowers)' % len(want_order), end['landed'] == want_order, (end['landed'], want_order))
        if plan['decider'] >= 0:
            pos = end['landed'].index(plan['decider']) if plan['decider'] in end['landed'] else -1; left = len(end['landed']) - 1 - pos; winner = ['Gold', 'Silver'][plan['winner']]
            check('the flower that wins the game is scored with %d to come after it, as few as the tally allows' % plan['after'], pos >= 0 and left == plan['after'], (pos, left, plan['after']))
            wins_log = [e for e in end['log'] if 'wins' in e]
            if plan['rulerFinish']:
                last = [e for e in round_log if e['duel'] == plan['decider']][0]
                check('it is settled by the ruler, and the prompt says what rides on it ("%s")' % [x for x in says if 'game' in x and 'Too close' in x][-1:],
                      not wins_log and (last['forGame'] or last['oneGame'] == plan['winner']) and any(x in says for x in ['Too close to call. This one decides the game.', 'Too close to call. If %s is closer, %s wins the game.' % (winner, winner)]), (last, says[-6:]))
            else:
                check('a plain flower wins it, announced a breath before it leaves the pond', len(wins_log) == 1 and wins_log[0]['wins'] == plan['decider'] and says.count('This one wins the game for %s.' % winner) == 1, (wins_log, says[-6:]))
                if plan['ruler']:
                    tail = says[says.index('This one wins the game for %s.' % winner) + 1:]; calls = [e for e in round_log if e['round'] == 0]
                    check('the ruler still comes out afterwards, and none of its prompts puts the game on a call (%d calls, the last for %s)' % (len(calls), 'a color' if calls[-1]['forColor'] or calls[-1]['oneColor'] >= 0 else 'nothing'),
                          any('Out comes the ruler.' in x for x in tail) and not any('the game' in x for x in tail if x.startswith('Too close')) and all(not e['forGame'] and e['oneGame'] < 0 for e in calls), tail)
            if not plan['after']:
                check('nothing follows it but the result', says[-1].startswith(winner + ' wins, ') and (says[-2] == 'This one wins the game for %s.' % winner or ' is closer, by ' in says[-2] or 'to spare' in says[-2] or says[-2].startswith('Dead level') or 'next-closest' in says[-2]), says[-3:])
        check('every flower went to the side the rules give it', end['sides'] == info['owners'] and sum(end['trays']) == 49, end['trays'])
        check('result announced on both sides, with the buttons', end['say0'] == end['say1'] and ' wins, ' in end['say0'] and 'Play again' in end['btn0'], (end['say0'], end['btn0']))
        check('per-pawn prompts name what each pawn takes', any(x.startswith('Closest to this gold pawn: ') for x in says) and any(x.startswith('Closest to this silver pawn: ') for x in says), says[:6])
        want_btns = {('Hold to speed up',), ('seat1', 'Hold to speed up')} if MODE == '2p' else {('Hold to speed up',), ('seat1',)}
        check('a button to hold for each person at the table, the same one throughout; a finger held on the pond runs the count at 5, and lifting it puts the pace back', btns == want_btns and stray == (5, 0.7), (btns, stray))
        if HURRY: check('held down from the second pawn on, the rest ran five times as fast as usual', rates == ({8, 5} if FAST else {0.7, 5}), rates)
        check('the count ending lets go of whatever was held', still == {'hurry': False, 'holds': []}, still)
        check('tray layout still clean at the end', not end['audit'].get('problems'), end['audit'].get('problems'))
        check('no page errors', not errs, errs)
        for x in says: print('     "%s"' % x)
        print('%d passed, %d failed' % (ok, bad))
        await b.close()
asyncio.run(main())
