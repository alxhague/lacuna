"""Assemble the single-file game from src/ and assets/.

    python3 build.py                     index.html beside this file: the hosted page, with its home-screen icon and manifest links
    python3 build.py page.html --bare    the same page without those links, to use as one standalone file
"""
import json, base64, os, sys
root = os.path.dirname(os.path.abspath(__file__))
def read(p, mode='r'):
    with open(os.path.join(root, p), mode) as f: return f.read()
def uri(p, mime='image/webp'):
    return 'data:%s;base64,%s' % (mime, base64.b64encode(read(p, 'rb')).decode())
vec = json.loads(read('assets/vectors.json')); pond = json.loads(read('assets/pond.json'))
fall = [f for f in pond['falloff'] if abs(f[0] * 2 - round(f[0] * 2)) < 1e-9 and (f[0] <= 4 or f[0] % 2 == 0) and f[0] <= 26]
fall = [[0, 24.5, 19.0, 72.0]] + [[f[0], round(f[1], 1), round(f[2], 1), round(f[3], 1)] for f in fall if f[0] >= 1]
assets = {
    'flowers': vec['flowers'], 'lineColor': vec['lineColor'], 'logo': vec['logo'],
    'pond': {'rings': [[round(r[0], 3), round(r[1], 3)] for r in pond['rings']], 'falloff': fall},
    'img': {'border': uri('assets/mat_border.webp'), 'medalGold': uri('assets/medal_gold.webp'), 'medalSilver': uri('assets/medal_silver.webp'),
            'standGold': uri('assets/stand_gold.webp'), 'standSilver': uri('assets/stand_silver.webp')},
}
html = read('src/index.template.html')
def put(tag, text):
    global html
    marker = '/*{{%s}}*/' % tag
    assert marker in html, tag
    assert '</script' not in text.lower(), 'script-closing sequence inside ' + tag
    html = html.replace(marker + ('null' if tag == 'ASSETS' else ''), text)
put('ASSETS', json.dumps(assets, separators=(',', ':')))
put('SHAPES', read('src/shapes.js')); put('LOGIC', read('src/logic.js')); put('AI', read('src/ai.js')); put('AWARDS', read('src/awards.js')); put('APP', read('src/app.js'))

args = [a for a in sys.argv[1:] if not a.startswith('--')]
bare = '--bare' in sys.argv
if not bare:
    # links that only resolve when the page is served next to icons/ and manifest.webmanifest
    after = '<meta name="theme-color" content="#090405">'
    assert html.count(after) == 1
    html = html.replace(after, after + '''
<meta name="description" content="Lacuna, the two-player flower-collecting game from CMYK, on one phone or tablet: face to face, or against the computer.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">''')
out = args[0] if args else os.path.join(root, 'index.html')
with open(out, 'w') as f: f.write(html)
print('wrote', out, round(len(html.encode()) / 1024), 'KB' + (' (bare)' if bare else ''))
