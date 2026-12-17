# Checks of the drag-to-place interaction, driven with real pointer events (mouse) and synthetic touch pointers.
import asyncio, pathlib, json, sys
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
HELPERS = """
window.T = {
  fire(type, x, y, kind) { const c = document.getElementById('stage'); c.dispatchEvent(new PointerEvent(type, { pointerId: 5, pointerType: kind || 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true })); },
  wait(ms) { return new Promise(r => setTimeout(r, ms)); },
  async drag(pts, kind) { T.fire('pointerdown', pts[0].x, pts[0].y, kind); for (let i = 1; i < pts.length; i++) { await T.wait(6); T.fire('pointermove', pts[i].x, pts[i].y, kind); } await T.wait(6); const e = pts[pts.length - 1]; T.fire('pointerup', e.x, e.y, kind); },
  tap(x, y, kind) { T.fire('pointerdown', x, y, kind); T.fire('pointerup', x, y, kind); },
  path(a, b, n) { const out = []; for (let i = 0; i <= n; i++) out.push({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }); return out; },
  near(ln, x, y) { const L = __lacuna.logic, dx = ln.bx - ln.ax, dy = ln.by - ln.ay, l2 = dx * dx + dy * dy; const tp = Math.max(0, Math.min(1, ((x - ln.ax) * dx + (y - ln.ay) * dy) / l2)), t = L.snapToSpans(ln.spans, tp), ends = (L.PAWN_R + L.FLOWER_R) / Math.sqrt(l2);
    let d = Math.hypot(ln.ax + dx * t - x, ln.ay + dy * t - y); if (tp < ends || tp > 1 - ends) d = Math.min(d, Math.hypot(ln.ax + dx * tp - x, ln.ay + dy * tp - y));      // over one of the line's own flowers still reaches the line
    return { t, d: d * __lacuna.layout.k }; },
  sel() { const s = __lacuna.ui.sel; return s ? { i: s.line.i, j: s.line.j, t: s.t } : null; },
  // a line and a spot on it where no other clear line comes within `clear` snap radii
  lonely(clear) { const lines = __lacuna.lines(), R = __lacuna.snapR(); for (const ln of lines) for (const sp of ln.spans) for (const f of [0.5, 0.3, 0.7]) { const t = sp[0] + (sp[1] - sp[0]) * f, x = ln.ax + (ln.bx - ln.ax) * t, y = ln.ay + (ln.by - ln.ay) * t;
      if (lines.every(o => o === ln || T.near(o, x, y).d > R * clear)) return { i: ln.i, j: ln.j, t, x, y, s: __lacuna.matPoint(x, y), dir: { x: (ln.bx - ln.ax) / ln.len, y: (ln.by - ln.ay) / ln.len } }; } return null; },
  crossing() { const lines = __lacuna.lines(), R = __lacuna.snapR(); for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) { const A = lines[a], B = lines[b];
      const rx = A.bx - A.ax, ry = A.by - A.ay, sx = B.bx - B.ax, sy = B.by - B.ay, den = rx * sy - ry * sx; if (Math.abs(den) < 1e-6) continue;
      const t = ((B.ax - A.ax) * sy - (B.ay - A.ay) * sx) / den, u = ((B.ax - A.ax) * ry - (B.ay - A.ay) * rx) / den; if (t < 0.1 || t > 0.9 || u < 0.1 || u > 0.9) continue;
      const x = A.ax + rx * t, y = A.ay + ry * t; if (T.near(A, x, y).d > 0.5 || T.near(B, x, y).d > 0.5) continue;
      const others = lines.filter(o => o !== A && o !== B && T.near(o, x, y).d <= R).length; if (others) continue;
      return { a: [A.i, A.j], b: [B.i, B.j], x, y, s: __lacuna.matPoint(x, y) }; } return null; },
  empty(mult) { const lines = __lacuna.lines(), R = __lacuna.snapR(); for (let n = 0; n < 4000; n++) { const r = 215 * Math.sqrt(Math.random()), a = Math.random() * 6.283, x = r * Math.cos(a), y = r * Math.sin(a); if (lines.every(o => T.near(o, x, y).d > R * mult)) return { x, y, s: __lacuna.matPoint(x, y) }; } return null; },
  blockedSpot() { const L = __lacuna.logic, g = __lacuna.game.state, F = g.flowers, lines = __lacuna.lines(), R = __lacuna.snapR();
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) { if (F[i].owner !== -1 || F[j].owner !== -1 || F[i].c !== F[j].c) continue; const r = L.lineCheck(g, i, j); if (r.ok || r.reason !== 'blocked') continue;
      for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) { const x = F[i].x + (F[j].x - F[i].x) * f, y = F[i].y + (F[j].y - F[i].y) * f; if (lines.every(o => T.near(o, x, y).d > R * 1.3)) return { i, j, kind: r.blockers[0].kind, x, y, s: __lacuna.matPoint(x, y) }; } } return null; }
};"""
ok = 0; bad = 0
def check(name, cond, detail=''):
    global ok, bad
    if cond: ok += 1; print('  ok   ' + name)
    else: bad += 1; print('  FAIL ' + name + ('  -> ' + str(detail) if detail else ''))
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        ctx = await b.new_context(viewport={'width': 626, 'height': 890}, device_scale_factor=2, has_touch=True)
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await page.goto(URL); await page.wait_for_timeout(500); await page.evaluate(HELPERS)
        menu = await page.evaluate("() => [...document.querySelectorAll('#mainMenu button')].map(b => b.textContent.trim())")
        check('title offers two players, one player and the daily game, then the rules and the settings', menu[:2] == ['Two players', 'One playermedium'] and menu[2].startswith('Daily game') and menu[3:] == ['How to play', 'Settings'], menu)
        await page.locator('#mainMenu button').nth(0).click(); await page.wait_for_timeout(2300)
        g = await page.evaluate("() => ({ mode: __lacuna.game.mode, rot1: __lacuna.layout.seats[1].rot })")
        check('two players starts straight away, far side turned to face its player', g['mode'] == '2p' and abs(g['rot1'] - 3.14159) < 0.01, g)
        # opening flower: one of the seven held out before the pour; tap it, confirm, and the rest are poured
        st = await page.evaluate("() => { __lacuna.game.state.start = 0; __lacuna.game.state.turn = 0; __lacuna.refresh(); return __lacuna.offerScreen(2); }")
        await page.evaluate("(q) => T.tap(q.x, q.y)", st); await page.wait_for_timeout(80)
        say = await page.evaluate("() => document.querySelector('#seat0 .say').textContent")
        check('opening flower: tapping one names its color and offers to take it', say.startswith('Take this ') and say.endswith(' flower?'), say)
        await page.locator('#seat0 .acts button.go').click(); await page.wait_for_timeout(2400)
        say = await page.evaluate("() => document.querySelector('#seat0 .say').textContent")
        check('prompt asks for a drag', say == 'Gold, drag a pawn onto the pond.', say)

        # --- mouse: drag from the rack to a spot on a line nothing else comes near
        tg = await page.evaluate("() => T.lonely(2.2)")
        rack = await page.evaluate("() => __lacuna.rackScreen(0)")
        await page.mouse.move(rack['x'], rack['y']); await page.mouse.down()
        mid = await page.evaluate("() => __lacuna.layout.bcy")
        for s in range(1, 13):
            await page.mouse.move(rack['x'] + (tg['s']['x'] - rack['x']) * s / 12, rack['y'] + (tg['s']['y'] - rack['y']) * s / 12); await page.wait_for_timeout(12)
            if s == 6:
                held = await page.evaluate("() => ({ held: __lacuna.ui.held, btn: document.querySelectorAll('#seat0 .acts button').length })")
        sel_mid = await page.evaluate("() => T.sel()")
        await page.mouse.up(); await page.wait_for_timeout(120)
        sel = await page.evaluate("() => T.sel()")
        check('mouse drag from the rack: lands on the intended line', sel and sel['i'] == tg['i'] and sel['j'] == tg['j'] and abs(sel['t'] - tg['t']) < 0.02, (sel, tg['i'], tg['j'], tg['t']))
        check('no confirm button while the finger is still down', held['held'] and held['btn'] == 0, held)
        info = await page.evaluate("() => ({ say: document.querySelector('#seat0 .say').textContent, btn: [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent), pawns: __lacuna.game.state.pawns.length })")
        check('after letting go: names the pair, shows one Place pawn button, nothing taken yet', info['say'].startswith('Takes these two ') and info['btn'] == ['Place pawn'] and info['pawns'] == 0, info)
        await page.screenshot(path=str(SHOTS / 'drag_pending.png'))

        # --- arriving on a line after sweeping across others still picks the line under the pawn
        hits = await page.evaluate("""async () => { const lines = __lacuna.lines(), L = __lacuna.layout; let n = 0, good = 0;
            for (let k = 0; k < lines.length && n < 40; k += 2) { const ln = lines[k], sp = ln.spans[0], t = sp[0] + (sp[1] - sp[0]) * 0.5; if (t < 0.12 || t > 0.88) continue;
              const x = ln.ax + (ln.bx - ln.ax) * t, y = ln.ay + (ln.by - ln.ay) * t; if (lines.some(o => o !== ln && T.near(o, x, y).d < __lacuna.snapR() * 0.35 + 1.5)) continue;   // skip spots where two lines are closer together than a fingertip can tell apart
              const s = __lacuna.matPoint(x, y), start = { x: L.bcx + (n % 2 ? 180 : -170), y: L.bcy + (n % 3 ? 190 : -160) };
              await T.drag(T.path(start, s, 16), 'mouse'); const got = T.sel(); n++; if (got && got.i === ln.i && got.j === ln.j) good++; }
            return { n, good }; }""")
        check('sweeping across the pond and stopping on a line picks that line (%d of %d)' % (hits['good'], hits['n']), hits['n'] >= 8 and hits['good'] == hits['n'], hits)
        await page.keyboard.press('Escape'); await page.wait_for_timeout(350)
        rack = await page.evaluate("() => __lacuna.rackScreen(0)")
        await page.mouse.move(rack['x'], rack['y']); await page.mouse.down()
        for s in range(1, 13): await page.mouse.move(rack['x'] + (tg['s']['x'] - rack['x']) * s / 12, rack['y'] + (tg['s']['y'] - rack['y']) * s / 12); await page.wait_for_timeout(12)
        await page.mouse.up(); await page.wait_for_timeout(120)

        # --- Escape puts it back
        await page.keyboard.press('Escape'); await page.wait_for_timeout(350)
        check('Escape puts the pawn back in the rack', (await page.evaluate("() => T.sel()")) is None)

        # --- touch: the pawn rides ahead of the fingertip
        lift = await page.evaluate("() => __lacuna.liftVec(0)")
        check('lift for the near player points up the screen', abs(lift['x']) < 0.01 and lift['y'] < -39, lift)
        end = {'x': tg['s']['x'] - lift['x'], 'y': tg['s']['y'] - lift['y']}
        res = await page.evaluate("""async (a) => { const pts = T.path(a.rack, a.end, 24); T.fire('pointerdown', pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) { await T.wait(6); T.fire('pointermove', pts[i].x, pts[i].y); }
            await T.wait(200); const mid = __lacuna.pawnAt(); T.fire('pointerup', a.end.x, a.end.y); return { mid, sel: T.sel() }; }""", {'rack': rack, 'end': end})
        check('touch drag: pawn sits a lift above the finger, on the line', res['mid'] and abs(res['mid']['x'] - tg['s']['x']) < 1.5 and abs(res['mid']['y'] - tg['s']['y']) < 1.5, (res['mid'], tg['s']))
        check('touch drag: the same pair is chosen', res['sel'] and res['sel']['i'] == tg['i'] and res['sel']['j'] == tg['j'], res['sel'])

        # --- stickiness: stays on its line until dragged clear of it
        R = await page.evaluate("() => ({ snap: __lacuna.snapR(), hold: __lacuna.holdR() })")
        perp = {'x': -tg['dir']['y'], 'y': tg['dir']['x']}
        r2 = await page.evaluate("""async (a) => { const out = {}; T.fire('pointerdown', a.grip.x, a.grip.y); await T.wait(10);
            for (let d = 1; d <= a.hold - 1.5; d += 1) { T.fire('pointermove', a.grip.x + a.perp.x * d, a.grip.y + a.perp.y * d); await T.wait(4); }
            out.inside = T.sel(); out.pawnInside = __lacuna.pawnAt();
            for (let d = a.hold - 1.5; d <= a.hold + 5; d += 1) { T.fire('pointermove', a.grip.x + a.perp.x * d, a.grip.y + a.perp.y * d); await T.wait(4); }
            out.outside = T.sel(); T.fire('pointermove', a.grip.x, a.grip.y); await T.wait(10); out.back = T.sel(); T.fire('pointerup', a.grip.x, a.grip.y); return out; }""", {'grip': end, 'perp': perp, 'hold': R['hold']})
        check('picking it up from the resting spot does not move it; it keeps its line while within reach (%.0fpt)' % R['hold'], r2['inside'] and r2['inside']['i'] == tg['i'] and r2['inside']['j'] == tg['j'] and abs(r2['pawnInside']['x'] - tg['s']['x']) < 2.5 and abs(r2['pawnInside']['y'] - tg['s']['y']) < 2.5, r2['inside'])
        check('dragged clear of the line it lets go', r2['outside'] is None or (r2['outside']['i'], r2['outside']['j']) != (tg['i'], tg['j']), r2['outside'])
        check('brought back, it catches the line again', r2['back'] and r2['back']['i'] == tg['i'] and r2['back']['j'] == tg['j'], r2['back'])

        # --- touching the pawn itself and pulling the finger off it leaves it where it was
        q = await page.evaluate("() => { const h = __lacuna.pawnAt(); return { x: h.x, y: h.y, t: __lacuna.ui.sel.t }; }")
        r3 = await page.evaluate("""async (a) => { let worst = 0; T.fire('pointerdown', a.q.x, a.q.y); const n = 20; for (let i = 1; i <= n; i++) { T.fire('pointermove', a.q.x - a.lift.x * i / n, a.q.y - a.lift.y * i / n); await T.wait(5); const h = __lacuna.pawnAt(); worst = Math.max(worst, Math.hypot(h.x - a.q.x, h.y - a.q.y)); }
            T.fire('pointerup', a.q.x - a.lift.x, a.q.y - a.lift.y); return { worst, sel: T.sel() }; }""", {'q': q, 'lift': lift})
        check('finger on the pawn, pulled back off it: pawn stays put (moved at most %.1fpt)' % r3['worst'], r3['worst'] < 1.5 and r3['sel'] and abs(r3['sel']['t'] - q['t']) < 0.01, r3)

        # --- a tap puts the pawn exactly there
        await page.keyboard.press('Escape'); await page.wait_for_timeout(300)
        await page.evaluate("(s) => T.tap(s.x, s.y)", tg['s']); await page.wait_for_timeout(200)
        h = await page.evaluate("() => ({ h: __lacuna.pawnAt(), sel: T.sel() })")
        check('tap: pawn goes to the tapped spot, no offset', h['sel'] and h['sel']['i'] == tg['i'] and abs(h['h']['x'] - tg['s']['x']) < 1.5 and abs(h['h']['y'] - tg['s']['y']) < 1.5, h)

        # --- where two lines cross, a tap on the pawn switches pair
        cr = await page.evaluate("() => T.crossing()")
        if cr:
            await page.evaluate("(s) => T.tap(s.x, s.y)", cr['s']); await page.wait_for_timeout(200)
            s1 = await page.evaluate("() => ({ sel: T.sel(), alts: __lacuna.ui.alts.map(a => [a.line.i, a.line.j]), say: document.querySelector('#seat0 .say').textContent })")
            await page.evaluate("(s) => T.tap(s.x, s.y)", cr['s']); await page.wait_for_timeout(120)
            s2 = await page.evaluate("() => T.sel()")
            await page.evaluate("(s) => T.tap(s.x, s.y)", cr['s']); await page.wait_for_timeout(120)
            s3 = await page.evaluate("() => T.sel()")
            pair = lambda s: [s['i'], s['j']]
            check('crossing: one pair is chosen and the other is offered', pair(s1['sel']) in (cr['a'], cr['b']) and len(s1['alts']) == 1 and 'Tap the pawn for another pair here.' in s1['say'], s1)
            check('crossing: tapping the pawn switches to the other pair, and back again', pair(s2) in (cr['a'], cr['b']) and pair(s2) != pair(s1['sel']) and pair(s3) == pair(s1['sel']), (s1['sel'], s2, s3))
            await page.screenshot(path=str(SHOTS / 'drag_crossing.png'))
        else: print('  (no clean two-line crossing on this pond; skipped)')

        # --- sliding along a line straight through a crossing keeps the line
        if cr:
            await page.keyboard.press('Escape'); await page.wait_for_timeout(350)      # pawn back on the rack, so the first touch is not a touch on the waiting pawn
            sl = await page.evaluate("""async (cr) => { const lines = __lacuna.lines(), R = __lacuna.snapR(), A = lines.find(l => l.i === cr.a[0] && l.j === cr.a[1]);
                const at = (t) => ({ x: A.ax + (A.bx - A.ax) * t, y: A.ay + (A.by - A.ay) * t });
                const alone = (t) => A.spans.some(sp => t >= sp[0] && t <= sp[1]) && lines.every(o => o === A || T.near(o, at(t).x, at(t).y).d > R);
                let t0 = null, t1 = null; for (let t = 0.08; t < 0.45; t += 0.01) if (alone(t)) { t0 = t; break; } for (let t = 0.92; t > 0.55; t -= 0.01) if (alone(t)) { t1 = t; break; }
                if (t0 === null || t1 === null) return { skip: true };
                const from = __lacuna.matPoint(at(t0).x, at(t0).y), to = __lacuna.matPoint(at(t1).x, at(t1).y);
                T.tap(from.x, from.y, 'mouse'); const start = T.sel(); const pts = T.path(from, to, 60); let flips = 0; T.fire('pointerdown', pts[0].x, pts[0].y, 'mouse');
                for (let i = 1; i < pts.length; i++) { await T.wait(5); T.fire('pointermove', pts[i].x + (i % 2 ? 2 : -2), pts[i].y + (i % 2 ? -2 : 2), 'mouse'); const s = T.sel(); if (!s || s.i !== A.i || s.j !== A.j) flips++; }
                T.fire('pointerup', to.x, to.y, 'mouse'); return { start, flips, end: T.sel(), a: [A.i, A.j] }; }""", cr)
            if sl.get('skip'): print('  (no clean run along that line; skipped)')
            else: check('sliding along a line through a crossing, with a wobbly hand, never jumps to the crossing line', [sl['start']['i'], sl['start']['j']] == sl['a'] and sl['flips'] == 0 and sl['end'] and [sl['end']['i'], sl['end']['j']] == sl['a'], sl)

        # --- tap one flower, then its match
        pr = await page.evaluate("() => { const ln = __lacuna.lines()[Math.floor(__lacuna.lines().length / 2)]; return { i: ln.i, j: ln.j, a: __lacuna.screenOf(ln.i), b: __lacuna.screenOf(ln.j) }; }")
        await page.evaluate("(q) => T.tap(q.a.x, q.a.y)", pr); await page.wait_for_timeout(120); await page.evaluate("(q) => T.tap(q.b.x, q.b.y)", pr); await page.wait_for_timeout(150)
        s4 = await page.evaluate("() => T.sel()")
        check('tapping a flower and then its match picks that pair', s4 and s4['i'] == pr['i'] and s4['j'] == pr['j'], (s4, pr['i'], pr['j']))

        # --- letting go on a blocked line explains it; letting go on nothing sends the pawn home
        bl = await page.evaluate("() => T.blockedSpot()")
        if bl:
            await page.evaluate("(s) => T.tap(s.x, s.y)", bl['s']); await page.wait_for_timeout(150)
            s5 = await page.evaluate("() => ({ sel: T.sel(), flash: __lacuna.ui.flash && [__lacuna.ui.flash.i, __lacuna.ui.flash.j], back: !!__lacuna.ui.back, say: document.querySelector('#seat0 .say').textContent, pawns: __lacuna.game.state.pawns.length })")
            check('let go on a blocked line: pawn goes home and the blocker is named', s5['sel'] is None and s5['flash'] is not None and s5['say'].startswith('Blocked.') and s5['pawns'] == 0, s5)
            await page.wait_for_timeout(250); await page.screenshot(path=str(SHOTS / 'drag_blocked.png')); await page.wait_for_timeout(1700)
        em = await page.evaluate("() => T.empty(2.0)")
        if em:
            bl2 = await page.evaluate("(e) => { T.tap(e.s.x, e.s.y); return { sel: T.sel(), back: !!__lacuna.ui.back, btn: document.querySelectorAll('#seat0 .acts button').length }; }", em)
            check('let go on open water: no pair, no button', bl2['sel'] is None and bl2['back'] and bl2['btn'] == 0, bl2)
            await page.wait_for_timeout(2000)
        r6 = await page.evaluate("""async (a) => { await T.drag(T.path(a.s, { x: a.s.x, y: 860 }, 14)); await T.wait(60); return { sel: T.sel(), note: __lacuna.ui.note }; }""", tg)
        check('dragged off the pond and released: back to the rack, no scolding', r6['sel'] is None and r6['note'] is None, r6)

        # --- confirm
        await page.wait_for_timeout(400)
        await page.evaluate("(s) => T.tap(s.x, s.y)", tg['s']); await page.wait_for_timeout(150)
        await page.locator('#seat0 .acts button.go').click(); await page.wait_for_timeout(900)
        s7 = await page.evaluate("(tg) => { const g = __lacuna.game.state, p = g.pawns[0]; return { n: g.pawns.length, dx: Math.hypot(p.x - tg.x, p.y - tg.y), owners: [g.flowers[tg.i].owner, g.flowers[tg.j].owner], turn: g.turn }; }", tg)
        check('Place pawn: pawn set at that spot, both flowers taken, turn passes', s7['n'] == 1 and s7['dx'] < 0.6 and s7['owners'] == [0, 0] and s7['turn'] == 1, s7)

        # --- the far player's pawn rides the other way
        lift1 = await page.evaluate("() => __lacuna.liftVec(1)")
        check('for the far player the pawn rides down the screen, away from them', abs(lift1['x']) < 0.01 and lift1['y'] > 39, lift1)
        tg2 = await page.evaluate("() => T.lonely(2.0)")
        rack1 = await page.evaluate("() => __lacuna.rackScreen(1)")
        end2 = {'x': tg2['s']['x'] - lift1['x'], 'y': tg2['s']['y'] - lift1['y']}
        r8 = await page.evaluate("async (a) => { await T.drag(T.path(a.rack, a.end, 24)); await T.wait(80); return { sel: T.sel(), btn1: [...document.querySelectorAll('#seat1 .acts button')].map(b => b.textContent), btn0: document.querySelectorAll('#seat0 .acts button').length }; }", {'rack': rack1, 'end': end2})
        check('far player drags from their own rack; the confirm button appears on their side only', r8['sel'] and r8['sel']['i'] == tg2['i'] and r8['btn1'] == ['Place pawn'] and r8['btn0'] == 0, r8)
        await page.screenshot(path=str(SHOTS / 'drag_far.png'))
        print('PAGE ERRORS:', errs if errs else 'none'); print('%d passed, %d failed' % (ok, bad))
        await b.close()
asyncio.run(main())
