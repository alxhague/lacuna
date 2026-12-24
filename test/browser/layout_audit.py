# Layout audit across device sizes, seatings and game moments. Prints any overlap or off-screen element.
import asyncio, pathlib, json, sys
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
DEVICES = [('iPhone Duo inner, landscape', 890, 626), ('iPhone Duo inner, portrait', 626, 890), ('iPhone Duo outer, portrait', 466, 678), ('iPhone Duo outer, landscape', 678, 466),
           ('iPhone 16/17, portrait', 393, 759), ('iPhone landscape', 759, 372), ('iPhone SE, portrait', 375, 647), ('iPhone Pro Max, portrait', 440, 863),
           ('iPad mini, portrait', 744, 1089), ('iPad mini, landscape', 1133, 700), ('iPad 11, portrait', 820, 1136), ('iPad 11, landscape', 1180, 776),
           ('iPad Pro 13, portrait', 1024, 1322), ('iPad Pro 13, landscape', 1366, 980), ('laptop window', 1440, 800), ('chat side panel', 520, 760), ('near-square window', 900, 860), ('small embed', 360, 520)]
MODES = [('2p', 'two players'), ('ai', 'one player')]
PROMPTS = ["Takes these two orange flowers. Tap the pawn for another pair here.", "No clear lines are left. Every flower goes to the closest pawn.", "That line is clear, but a pawn won’t fit on it.", "Silver goes first and takes a flower.", "This one wins the game for Silver.", "Too close to call. If Silver is closer, Silver wins the game.", "Too close to call. If Silver is closer, the purple flowers are Silver\u2019s.", "Silver goes first. Take one flower before the rest are poured.",
           "Closest to this silver pawn: three flowers. Three more are too close to call.", "Closest to this silver pawn: nothing for sure. Two are too close to call.", "Too close to call. This one decides the purple flowers.",
           "Three flowers are too close to call. Out comes the ruler.", "Dead level, at 116.93 mm each.", "The next-closest pawns decide it."]
# The title has to fit inside the pool with the wordmark at its full size, whatever the menu holds.
TITLE = """() => { const out = [], t = document.querySelector('#title'), w = t.querySelector('svg.word').getBoundingClientRect(), box = t.getBoundingClientRect(), L = __lacuna.layout;
  const shown = [...t.children].map(c => c.getBoundingClientRect()).filter(r => r.height > 0), top = shown[0].top, bottom = shown[shown.length - 1].bottom;
  if (Math.abs(w.height - w.width * 100 / 531.94) > 1 || w.height < 16) out.push('wordmark squeezed to ' + Math.round(w.height) + ' pt tall');
  // the box it is laid out in is a target; what must hold is that it stays on the pool, inside the outermost ripple
  const ring = 273.6 * L.k; if (top < L.bcy - ring || bottom > L.bcy + ring) out.push('title runs off the pool by ' + Math.round(Math.max(L.bcy - ring - top, bottom - L.bcy - ring)) + ' pt');
  if (top < box.top - 12 || bottom > box.bottom + 12) out.push('title spills out of its box by ' + Math.round(Math.max(box.top - top, bottom - box.bottom)) + ' pt');
  for (const b of t.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (r.height < (t.classList.contains('fit5') ? 39.5 : 43.5)) out.push('"' + b.textContent + '" is only ' + Math.round(r.height) + ' pt tall'); if (b.scrollWidth > b.clientWidth + 1) out.push('"' + b.textContent + '" does not fit its row');
    const far = Math.max(...[[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].map(q => Math.hypot(q[0] - L.bcx, q[1] - L.bcy))); if (far > 304.8 * L.k * 1.02) out.push('"' + b.textContent + '" reaches off the mat'); }
  for (const s of t.querySelectorAll('.menu span, .menu small')) if (s.getClientRects().length > 1) out.push('"' + s.textContent + '" wraps');
  return out; }"""
# The settings sheet: every control a fingertip across, nothing running off the side.
SHEET = """() => { const out = [], sh = document.querySelector('#settings');
  if (sh.hidden) out.push('settings did not open');
  for (const b of sh.querySelectorAll('#levels button, .seg button')) { const r = b.getBoundingClientRect(); if (r.width < 40 || r.height < 40) out.push('settings control ' + (b.textContent || b.getAttribute('aria-label')) + ' is ' + Math.round(r.width) + 'x' + Math.round(r.height)); if (r.left < 8 || r.right > innerWidth - 8) out.push('settings control ' + (b.textContent || b.getAttribute('aria-label')) + ' runs off the side'); }
  if (sh.scrollWidth > sh.clientWidth + 1) out.push('settings sheet scrolls sideways');
  return out; }"""
async def main():
    bad = 0; rows = []; title_rows = []
    async with async_playwright() as p:
        b = await launch(p)
        for name, w, h in DEVICES:
            ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=True)
            page = await ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            await page.goto(URL); await page.wait_for_timeout(350)
            tp = await page.evaluate(TITLE); bad += len(tp); title_rows.append((name, 'title', tp))
            for mode, seat in MODES:
                await page.evaluate(f"() => {{ __lacuna.start('{mode}', {{ skill: 1, start: 0 }}); }}")
                await page.wait_for_timeout(120)
                res = await page.evaluate("""(prompts) => { const out = []; const a0 = __lacuna.audit(); a0.problems.forEach(x => out.push(x));
                    // longest prompts must fit their box without clipping, at a readable size
                    for (const p of [0, 1]) { const say = document.querySelector('#seat' + p + ' .say'); const keep = say.textContent;
                      for (const t of prompts) { say.textContent = t; const it = __lacuna.layout.seats[p].items.say; let fs = it.fs; say.style.fontSize = fs + 'px';
                        while (fs > 12 && say.scrollHeight > it.h + 1) { fs -= 1; say.style.fontSize = fs + 'px'; }
                        if (say.scrollHeight > it.h + 1) out.push('seat ' + p + ' prompt clipped at ' + fs + 'px: needs ' + say.scrollHeight + ' has ' + Math.round(it.h));
                        const r = say.getBoundingClientRect(); if (r.width < 1) out.push('say collapsed'); }
                      say.textContent = keep; }
                    // buttons must fit their row
                    const acts = document.querySelector('#seat0 .acts'); acts.innerHTML = '<button class="quiet hold">Hold to speed up</button>';
                    { const ar0 = acts.getBoundingClientRect(); for (const bt of acts.children) { const r = bt.getBoundingClientRect(); if (r.left < ar0.left - 1 || r.right > ar0.right + 1 || r.top < ar0.top - 1 || r.bottom > ar0.bottom + 1) out.push('button "Hold to speed up" spills out of its row'); if (r.height < 40) out.push('button "Slow down" is only ' + Math.round(r.height) + ' pt tall'); } }
                    acts.innerHTML = '<button class="go">Take this flower</button>';
                    let ar = acts.getBoundingClientRect(); for (const bt of acts.children) { const r = bt.getBoundingClientRect(); if (r.left < ar.left - 1 || r.right > ar.right + 1 || r.top < ar.top - 1 || r.bottom > ar.bottom + 1) out.push('button "' + (bt.textContent || 'x') + '" spills out of its row (' + Math.round(r.width) + 'x' + Math.round(r.height) + ' in ' + Math.round(ar.width) + 'x' + Math.round(ar.height) + ')'); }
                    { const it = __lacuna.layout.seats[0].items.acts, r = it.over; acts.style.left = r.x + 'px'; acts.style.top = r.y + 'px'; acts.style.width = r.w + 'px'; acts.style.height = r.h + 'px'; if (!it.col) acts.classList.add('wrap'); }
                    acts.innerHTML = '<button class="go">Play again</button><button class="quiet">Menu</button>';
                    ar = acts.getBoundingClientRect();
                    for (const bt of acts.children) { const r = bt.getBoundingClientRect(); if (r.left < ar.left - 1 || r.right > ar.right + 1 || r.top < ar.top - 1 || r.bottom > ar.bottom + 1) out.push('button "' + bt.textContent + '" spills out of its row'); }
                    acts.innerHTML = ''; acts.dataset.sig = '?'; __lacuna.refresh();
                    return { problems: out, a: a0 }; }""", PROMPTS)
                a = res['a']
                rows.append((name, seat, a['flower'], a['pawn'], a['board'], a['tray'], a['cell'], a['say'], res['problems']))
                bad += len(res['problems'])
            await page.evaluate("() => __lacuna.toTitle()"); await page.wait_for_timeout(120)
            tp = await page.evaluate(TITLE); bad += len(tp); title_rows.append((name, 'title, game saved', tp))
            await page.evaluate("() => [...document.querySelectorAll('#mainMenu button')].find(b => b.textContent === 'Settings').click()"); await page.wait_for_timeout(80)
            sp = await page.evaluate(SHEET); bad += len(sp); title_rows.append((name, 'settings', sp))
            for e in errs: print('PAGEERROR', name, e); bad += 1
            await ctx.close()
        await b.close()
    print('%-30s %-12s %6s %6s %6s %5s  %-12s %-10s  problems' % ('screen', 'seating', 'flower', 'pawn', 'board', 'tray', 'grid cell', 'prompt'))
    for r in rows: print('%-30s %-12s %6.1f %6.1f %6d %5d  %-12s %-10s  %s' % (r[0], r[1], r[2], r[3], r[4], r[5], str(r[6]), str(r[7]), '; '.join(r[8]) if r[8] else 'ok'))
    for r in title_rows:
        if r[2]: print('%-30s %-18s %s' % (r[0], r[1], '; '.join(r[2])))
    print('title and settings: %d screens checked, %d with problems' % (len(title_rows), sum(1 for r in title_rows if r[2])))
    print('\nTOTAL PROBLEMS:', bad)
asyncio.run(main())
