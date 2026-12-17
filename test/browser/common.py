"""Shared by the browser tests: where the built page is, where screenshots go, how Chrome is started."""
import os, pathlib, tempfile
ROOT = pathlib.Path(__file__).resolve().parents[2]
URL = (ROOT / 'index.html').as_uri()
SHOTS = pathlib.Path(os.environ.get('LACUNA_SHOTS') or tempfile.mkdtemp(prefix='lacuna-shots-'))
SHOTS.mkdir(parents=True, exist_ok=True)

async def launch(p):
    """Playwright's own Chromium, or the browser named in $CHROME."""
    return await p.chromium.launch(executable_path=os.environ.get('CHROME') or None, headless=True, args=['--no-sandbox'])
