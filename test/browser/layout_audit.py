# Layout audit across device sizes, seatings and game moments. Prints any overlap or off-screen element.
import asyncio, pathlib, json, sys
from playwright.async_api import async_playwright
from common import URL, SHOTS, launch
DEVICES = [('iPhone Duo inner, landscape', 890, 626), ('iPhone Duo inner, portrait', 626, 890), ('iPhone Duo outer, portrait', 466, 678), ('iPhone Duo outer, landscape', 678, 466),
           ('iPhone 16/17, portrait', 393, 759), ('iPhone landscape', 759, 372), ('iPhone SE, portrait', 375, 647), ('iPhone Pro Max, portrait', 440, 863),
           ('iPad mini, portrait', 744, 1089), ('iPad mini, landscape', 1133, 700), ('iPad 11, portrait', 820, 1136), ('iPad 11, landscape', 1180, 776),
           ('iPad Pro 13, portrait', 1024, 1322), ('iPad Pro 13, landscape', 1366, 980), ('laptop window', 1440, 800), ('chat side panel', 520, 760), ('near-square window', 900, 860), ('small embed', 360, 520)]
MODES = [('2p', 'two players'), ('ai', 'one player')]
PROMPTS = ["Takes these two orange flowers. Tap the pawn for another pair here.", "No clear lines are left. Every flower goes to the closest pawn.", "That line is clear, but a pawn won’t fit on it.", "Silver goes first and takes a flower.",
           "Closest to this silver pawn: three flowers. Three more are too close to call.", "Closest to this silver pawn: nothing for sure. Two are too close to call.", "Too close to call. This one decides the purple flowers.",
           "Three flowers are too close to call. Out comes the ruler.", "Dead level, at 116.93 mm each.", "The next-closest pawns decide it."]
async def main():
    bad = 0; rows = []
    async with async_playwright() as p:
        b = await launch(p)
        for name, w, h in DEVICES:
            ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=True)
            page = await ctx.new_page(); errs = []
            page.on('pageerror', lambda e: errs.append(str(e)))
            await page.goto(URL); await page.wait_for_timeout(350)
            for mode, seat in MODES:
                await page.evaluate(f"() => {{ __lacuna.start('{mode}', {{ level: 0, start: 0 }}); }}")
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
                    const acts = document.querySelector('#seat0 .acts'); acts.innerHTML = '<button class="quiet">Slow down</button>';
                    { const ar0 = acts.getBoundingClientRect(); for (const bt of acts.children) { const r = bt.getBoundingClientRect(); if (r.left < ar0.left - 1 || r.right > ar0.right + 1 || r.top < ar0.top - 1 || r.bottom > ar0.bottom + 1) out.push('button "Slow down" spills out of its row'); if (r.height < 40) out.push('button "Slow down" is only ' + Math.round(r.height) + ' pt tall'); } }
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
            for e in errs: print('PAGEERROR', name, e); bad += 1
            await ctx.close()
        await b.close()
    print('%-30s %-12s %6s %6s %6s %5s  %-12s %-10s  problems' % ('screen', 'seating', 'flower', 'pawn', 'board', 'tray', 'grid cell', 'prompt'))
    for r in rows: print('%-30s %-12s %6.1f %6.1f %6d %5d  %-12s %-10s  %s' % (r[0], r[1], r[2], r[3], r[4], r[5], str(r[6]), str(r[7]), '; '.join(r[8]) if r[8] else 'ok'))
    print('\nTOTAL PROBLEMS:', bad)
asyncio.run(main())
