"""Build the enhanced game from the original single-file HTML.

    python tools/build_enhanced.py

Reads game/original.html, remasters its embedded textures, injects game/enhance.js and
writes dist/Poultry_Farm_Enhanced.html. The original gameplay code is left untouched.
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
src = (ROOT / "game/original.html").read_text(encoding="utf-8")

m = re.search(r'const EMBEDDED_ZIP_B64 = "([A-Za-z0-9+/=]+)";', src)
if not m:
    sys.exit("embedded bundle not found")

work = Path(tempfile.mkdtemp())
with zipfile.ZipFile(io.BytesIO(base64.b64decode(m.group(1)))) as z:
    names = z.namelist()
    z.extractall(work)

subprocess.run([sys.executable, str(ROOT / "tools/remaster.py"), str(work)], check=True)

buf = io.BytesIO()
with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for n in names:  # keep original entry order
        p = work / n
        if p.is_file():
            z.write(p, n)
shutil.rmtree(work)
b64 = base64.b64encode(buf.getvalue()).decode()

out = src[: m.start(1)] + b64 + src[m.end(1):]

style = """
<style id="enh-v6">
#enhVignette{position:fixed;inset:0;pointer-events:none;z-index:10;transition:opacity .4s;
  background:radial-gradient(ellipse 75% 70% at 50% 45%,rgba(255,236,200,0) 55%,rgba(30,40,70,.32) 100%),
             linear-gradient(180deg,rgba(255,226,170,.10) 0%,rgba(255,255,255,0) 35%)}
canvas{transition:filter .4s}
#pcHud{gap:4px!important;padding:5px 7px!important}
#pcHud button{padding:6px 7px!important}
</style>
"""
js = (ROOT / "game/enhance.js").read_text(encoding="utf-8")
out = out.replace("</head>", style + "</head>", 1)
out = out.replace("<title>Poultry Farm — Full-Map Living World Ultra PC</title>", "<title>Poultry Farm — Enhanced HD</title>", 1)
idx = out.rfind("</body>")
out = out[:idx] + '<div id="enhVignette"></div>\n<script>\n' + js + "\n</script>\n" + out[idx:]

(ROOT / "dist").mkdir(exist_ok=True)
(ROOT / "dist/Poultry_Farm_Enhanced.html").write_text(out, encoding="utf-8")
print(f"dist/Poultry_Farm_Enhanced.html  {len(out) / 1e6:.1f} MB (original {len(src) / 1e6:.1f} MB)")
