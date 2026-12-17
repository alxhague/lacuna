# A pawn takes up room: it can be held over either of the two flowers it will collect, but it only ever stands beside
# them, and two matching flowers too close together for it to fit between cannot be played.
import asyncio, pathlib, json, sys
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
ok = 0; bad = 0
def check(name, cond, detail=''):
    global ok, bad
    if cond: ok += 1; print('  ok   ' + name)
    else: bad += 1; print('  FAIL ' + name + ('  -> ' + str(detail)[:400] if detail != '' else ''))
SETUP = """() => { const L = __lacuna.logic, NEED = L.PAWN_R + L.FLOWER_R;
  for (let tries = 0; tries < 200; tries++) { __lacuna.start('2p', { start: 0 }); const g = __lacuna.game.state, F = g.flowers;
    // while the opening flower is still to be taken: slide one flower to 30 mm from a matching one, somewhere nothing else is near the line between them
    let made = null;
    for (let a = 0; a < F.length && !made; a++) for (let b = 0; b < F.length && !made; b++) { if (a === b || F[a].c !== F[b].c) continue;
      for (let k = 0; k < 24 && !made; k++) { const th = k / 24 * 6.2832, x = F[a].x + 30 * Math.cos(th), y = F[a].y + 30 * Math.sin(th);
        if (Math.hypot(x, y) > 215) continue;
        let clear = true; for (let m = 0; m < F.length; m++) { if (m === a || m === b) continue; if (L.distPointSeg(F[m].x, F[m].y, F[a].x, F[a].y, x, y).d < 30) { clear = false; break; } }
        if (!clear) continue;
        // and where no playable line comes within reach of the spot halfway between them, so letting go there finds nothing else
        const ox = F[b].x, oy = F[b].y; F[b].x = x; F[b].y = y;
        const mx = (F[a].x + x) / 2, my = (F[a].y + y) / 2, reach = __lacuna.snapR() * 1.4 / __lacuna.layout.k;
        // (judged as the pond will be once the opening flower has gone, and against each line's whole length: a pawn
        // already riding a line stays on it while the finger is over any part of it, even a part where it cannot stand)
        let gone = 0; while (gone === a || gone === b) gone++;
        const h = JSON.parse(JSON.stringify(g)); L.takeBonus(h, gone);
        const lonely = L.legalPairs(h).every(p => { const A = F[p.i], B = F[p.j], dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy;
          const tp = Math.max(0, Math.min(1, ((mx - A.x) * dx + (my - A.y) * dy) / l2)), t = L.snapToSpans(p.spans, tp), ends = NEED / Math.sqrt(l2);
          let d = Math.hypot(A.x + dx * t - mx, A.y + dy * t - my); if (tp < ends || tp > 1 - ends) d = Math.min(d, Math.hypot(A.x + dx * tp - mx, A.y + dy * tp - my));
          return d > reach && L.distPointSeg(mx, my, A.x, A.y, B.x, B.y).d > reach; });
        if (lonely) made = { a, b }; else { F[b].x = ox; F[b].y = oy; } } }
    if (!made) continue;
    // the opening flower: one that is neither of those two
    let bonus = 0; while (bonus === made.a || bonus === made.b) bonus++;
    L.takeBonus(g, bonus); __lacuna.resetView(false); __lacuna.refresh();
    const lines = __lacuna.lines(), roomy = lines.filter(l => l.len > 70 && l.spans.length === 1 && Math.abs(l.spans[0][0] - NEED / l.len) < 1e-5 && Math.abs(l.spans[0][1] - (1 - NEED / l.len)) < 1e-5);
    if (!roomy.length) continue;
    const ln = roomy[0];
    return { tight: made, tightCheck: L.lineCheck(g, made.a, made.b).reason, tightListed: lines.some(l => (l.i === made.a && l.j === made.b) || (l.i === made.b && l.j === made.a)),
             line: { i: ln.i, j: ln.j, len: ln.len }, need: NEED, A: __lacuna.screenOf(ln.i), B: __lacuna.screenOf(ln.j), TA: __lacuna.screenOf(made.a), TB: __lacuna.screenOf(made.b), rack: __lacuna.rackScreen(0),
             allSpansOffFlowers: lines.every(l => l.spans.every(s => s[0] * l.len >= NEED - 1e-5 && (1 - s[1]) * l.len >= NEED - 1e-5)), nLines: lines.length }; }
  return null; }"""
SEL = """() => { const s = __lacuna.ui.sel, g = __lacuna.game.state; if (!s) return null; const ln = s.line, x = ln.ax + (ln.bx - ln.ax) * s.t, y = ln.ay + (ln.by - ln.ay) * s.t;
  return { i: ln.i, j: ln.j, t: s.t, dA: Math.hypot(x - g.flowers[ln.i].x, y - g.flowers[ln.i].y), dB: Math.hypot(x - g.flowers[ln.j].x, y - g.flowers[ln.j].y), say: document.querySelector('#seat0 .say').textContent, btn: [...document.querySelectorAll('#seat0 .acts button')].map(b => b.textContent) }; }"""
async def drag(page, pts, release=True):
    await page.mouse.move(pts[0]['x'], pts[0]['y']); await page.mouse.down()
    for a, b in zip(pts, pts[1:]):
        for s in range(1, 13): await page.mouse.move(a['x'] + (b['x'] - a['x']) * s / 12, a['y'] + (b['y'] - a['y']) * s / 12); await page.wait_for_timeout(7)
    await page.wait_for_timeout(160)
    if release: await page.mouse.up(); await page.wait_for_timeout(200)
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        ctx = await b.new_context(viewport={'width': 890, 'height': 626}, device_scale_factor=2, has_touch=True)
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await page.goto(URL); await page.wait_for_timeout(500)
        info = await page.evaluate(SETUP)
        check('two matching flowers 30 mm apart: the line is clear but there is no room, and it is not offered (%d playable lines)' % info['nLines'], info['tightCheck'] == 'noroom' and not info['tightListed'], info)
        check('on every playable line the pawn stops short of both of its flowers', info['allSpansOffFlowers'])
        # let go between the two tight flowers (first thing in the game, while nothing else is within reach of that spot)
        TA, TB = info['TA'], info['TB']
        await drag(page, [info['rack'], {'x': (TA['x'] + TB['x']) / 2, 'y': (TA['y'] + TB['y']) / 2}])
        s4 = await page.evaluate("() => ({ sel: !!__lacuna.ui.sel, say: document.querySelector('#seat0 .say').textContent, pawns: __lacuna.game.state.pawns.length })")
        await page.screenshot(path=str(SHOTS / 'spacing_tight.png'))
        check('let go between the two tight flowers: nothing is placed and the game says why ("%s")' % s4['say'], not s4['sel'] and s4['pawns'] == 0 and 'won' in s4['say'] and 'fit' in s4['say'], s4)
        await page.wait_for_timeout(2100)
        # hold the pawn right over one of the two flowers of a roomy line
        A, B, need = info['A'], info['B'], info['need']
        await drag(page, [info['rack'], A], release=False)
        s1 = await page.evaluate(SEL)
        await page.screenshot(path=str(SHOTS / 'spacing_over_flower.png'))
        check('held over a flower, the pawn still catches a line from it and waits beside the flower, edge to edge (%.2f mm from its center; they touch at %.2f)' % (min(s1['dA'], s1['dB']) if s1 else -1, need),
              s1 is not None and (s1['i'] == info['line']['i'] or s1['j'] == info['line']['i']) and min(s1['dA'], s1['dB']) >= need - 1e-4, s1)
        await page.mouse.up(); await page.wait_for_timeout(200)
        # pick it up again and run it along the line, past the far flower
        mid = {'x': (A['x'] + B['x']) / 2, 'y': (A['y'] + B['y']) / 2}; past = {'x': B['x'] + (B['x'] - A['x']) * 0.02, 'y': B['y'] + (B['y'] - A['y']) * 0.02}
        await drag(page, [info['rack'], mid, past], release=False)
        s2 = await page.evaluate(SEL)
        check('slid along the line onto the far flower, it stops beside that one too (%.2f mm from it)' % (s2['dB'] if s2 else -1), s2 is not None and {s2['i'], s2['j']} == {info['line']['i'], info['line']['j']} and min(s2['dA'], s2['dB']) >= need - 1e-4 and min(s2['dA'], s2['dB']) < need + 0.5, s2)
        await page.mouse.up(); await page.wait_for_timeout(250)
        s3 = await page.evaluate(SEL)
        check('let go there: Place pawn is offered', s3 is not None and 'Place pawn' in s3['btn'], s3)
        await page.locator('#seat0 .acts button.go').click(); await page.wait_for_timeout(500)
        placed = await page.evaluate("(ln) => { const g = __lacuna.game.state, p = g.pawns[g.pawns.length - 1], a = g.flowers[ln.i], b = g.flowers[ln.j]; return { n: g.pawns.length, dA: Math.hypot(p.x - a.x, p.y - a.y), dB: Math.hypot(p.x - b.x, p.y - b.y), own: [a.owner, b.owner] }; }", info['line'])
        check('placed: the pawn stands clear of where both flowers lay (%.2f and %.2f mm from their centers), and both are taken' % (placed['dA'], placed['dB']), placed['n'] == 1 and placed['own'] == [0, 0] and min(placed['dA'], placed['dB']) >= need - 1e-4, placed)
        check('no page errors', not errs, errs)
        print('%d passed, %d failed' % (ok, bad))
        await b.close()
asyncio.run(main())
