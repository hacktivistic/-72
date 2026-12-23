"""Build the game from its source.

    python tools/build_enhanced.py

Takes the asset bundle embedded in game/original.html, remasters its textures and patches its
engine shaders, then compiles game/src/ (the original page source, now edited directly) into
the single playable file dist/Poultry_Farm_Enhanced.html.
"""
import base64
import io
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "game/src"

m = re.search(r'const EMBEDDED_ZIP_B64 = "([A-Za-z0-9+/=]+)";', (ROOT / "game/original.html").read_text(encoding="utf-8"))
if not m:
    sys.exit("embedded bundle not found")

work = Path(tempfile.mkdtemp())
with zipfile.ZipFile(io.BytesIO(base64.b64decode(m.group(1)))) as z:
    names = z.namelist()
    z.extractall(work)

for tool in ("remaster.py", "patch_engine.py"):
    subprocess.run([sys.executable, str(ROOT / "tools" / tool), str(work)], check=True)

buf = io.BytesIO()
with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for n in names:  # keep original entry order
        if (work / n).is_file():
            z.write(work / n, n)
shutil.rmtree(work)

page = (SRC / "index.html").read_text(encoding="utf-8")
page = re.sub(r"/\*@@include ([\w.]+)\*/", lambda i: (SRC / i.group(1)).read_text(encoding="utf-8"), page)
page = page.replace("@@BUNDLE@@", base64.b64encode(buf.getvalue()).decode(), 1)

(ROOT / "dist").mkdir(exist_ok=True)
out = ROOT / "dist/Poultry_Farm_Enhanced.html"
out.write_text(page, encoding="utf-8")
print(f"{out.relative_to(ROOT)}  {len(page) / 1e6:.1f} MB")
