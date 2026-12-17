# How long the computer takes to choose a spot, in the page itself: every level through whole games, and the top level
# at the two moments it works the end of the game out exactly (four pawns to go when it started, three when it did not).
# Run again with the processor slowed down, to stand in for an older phone.
import asyncio, pathlib, json, sys
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
SLOW = float(sys.argv[1]) if len(sys.argv) > 1 else 1
GAMES = int(sys.argv[2]) if len(sys.argv) > 2 else 12
JS = """async (cfg) => { const L = __lacuna.logic, AI = __lacuna.ai, out = { levels: {}, end: [] };
  const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))]) : 0; };
  // every level, every pawn of a game: the time one decision takes, taken in the bursts the page uses
  async function decide(g, level) { const th = AI.thinkAbout(g, level, Math.random, { ms: cfg.ms }), t0 = performance.now(); let worst = 0, steps = 0;
    for (;;) { const a = performance.now(), done = th.step(14); worst = Math.max(worst, performance.now() - a); steps++; if (done) break; await new Promise(r => setTimeout(r, 0)); }
    return { ms: performance.now() - t0, worst: worst, steps: steps, move: th.move, forced: th.thought.forced, gaveUp: th.thought.gaveUp, left: 12 - g.pawns.length }; }
  for (let level = 1; level <= 6; level++) { const ms = [], burst = [];
    for (let n = 0; n < cfg.games; n++) { const g = L.newGame(500 + n, n % 2); L.takeBonus(g, L.chooseBonus(g, Math.random));
      while (g.phase === 'place') { const d = await decide(g, level); ms.push(d.ms); burst.push(d.worst); if (level === 6 && d.left <= 4 && d.left >= 3) out.end.push({ left: d.left, ms: Math.round(d.ms), worst: Math.round(d.worst), steps: d.steps, forced: d.forced, gaveUp: d.gaveUp }); L.place(g, d.move.i, d.move.j, d.move.t); } }
    out.levels[level] = { n: ms.length, median: pct(ms, 0.5), p95: pct(ms, 0.95), max: pct(ms, 1), longestBurst: pct(burst, 1) }; }
  return out; }"""
async def main():
    async with async_playwright() as p:
        br = await launch(p)
        ctx = await br.new_context(viewport={'width': 393, 'height': 759}, device_scale_factor=2, has_touch=True)
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        await page.goto(URL); await page.wait_for_timeout(400)
        if SLOW > 1:
            cdp = await ctx.new_cdp_session(page); await cdp.send('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        r = await page.evaluate(JS, {'games': GAMES, 'ms': 1500})
        print('processor slowed %gx, %d games a level' % (SLOW, GAMES))
        for lv in sorted(r['levels']): print('  level %s: %s' % (lv, r['levels'][lv]))
        for left in (4, 3):
            e = [x for x in r['end'] if x['left'] == left]
            if not e: continue
            ms = sorted(x['ms'] for x in e)
            print('  level 6 with %d pawns to go: %d decisions, median %d ms, longest %d ms, longest single burst %d ms; found a forced win in %d, ran out of time in %d' % (left, len(e), ms[len(ms) // 2], ms[-1], max(x['worst'] for x in e), sum(1 for x in e if x['forced']), sum(1 for x in e if x['gaveUp'])))
        print('  page errors:', errs)
        await br.close()
asyncio.run(main())
