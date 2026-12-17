# Home-screen icon: the gold pawn standing in the pond, drawn as an SVG from the game's own art and colors, then rendered to PNG.
import asyncio, base64, math, os, pathlib
from playwright.async_api import async_playwright
OUT = pathlib.Path(__file__).resolve().parent; GAME = OUT.parent
medal = base64.b64encode((GAME / 'assets/medal_gold.webp').read_bytes()).decode()
def scallop(r, amp, lobes=22, n=880, phase=0.0):
    pts = []
    for i in range(n):
        th = i / n * math.tau
        rr = r - amp * math.cos(lobes * th + phase)
        pts.append('%.2f %.2f' % (256 + rr * math.cos(th), 256 + rr * math.sin(th)))
    return 'M' + 'L'.join(pts) + 'Z'
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs>
  <radialGradient id="g3" cx="256" cy="256" r="262" gradientUnits="userSpaceOnUse"><stop offset=".80" stop-color="#090405"/><stop offset="1" stop-color="#1c1756"/></radialGradient>
  <radialGradient id="g2" cx="256" cy="256" r="236" gradientUnits="userSpaceOnUse"><stop offset=".80" stop-color="#090510"/><stop offset="1" stop-color="#1b1552"/></radialGradient>
  <radialGradient id="g1" cx="256" cy="256" r="210" gradientUnits="userSpaceOnUse"><stop offset=".55" stop-color="#000"/><stop offset="1" stop-color="#19134b"/></radialGradient>
</defs>
<rect width="512" height="512" fill="#090405"/>
<path d="{scallop(262, 5.5)}" fill="url(#g3)"/>
<path d="{scallop(236, 5.0)}" fill="url(#g2)"/>
<path d="{scallop(210, 4.5)}" fill="url(#g1)"/>
<image href="data:image/webp;base64,{medal}" x="118" y="118" width="276" height="276"/>
</svg>'''
(OUT / 'icon.svg').write_text(svg)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME') or None, headless=True, args=['--no-sandbox'])
        for name, px in [('icon-512.png', 512), ('icon-192.png', 192), ('apple-touch-icon.png', 180)]:
            page = await b.new_page(viewport={'width': px, 'height': px}, device_scale_factor=1)
            await page.set_content(f'<body style="margin:0;background:#090405"><img src="data:image/svg+xml;base64,{base64.b64encode(svg.encode()).decode()}" style="display:block;width:{px}px;height:{px}px"></body>')
            await page.wait_for_timeout(250)
            await page.screenshot(path=str(OUT / name), clip={'x': 0, 'y': 0, 'width': px, 'height': px})
            await page.close()
        await b.close()
asyncio.run(main())
