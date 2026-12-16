"""Crea las copias pequenas (-800 y -200) de las fotos ya publicadas y pone caché de un año en todas.

Uso (desde la raiz del repo, con las variables de .env cargadas):
    set -a && . ./.env && set +a && python3 docs/marca-agua/rellenar-miniaturas.py

Lee ../fotos-originales-sin-marca/sustituciones.json (URL original -> URL marcada). No borra nada.
Se puede repetir: sobrescribe las mismas rutas.
"""
import io, json, os, re, urllib.request
from pathlib import Path
from PIL import Image

BASE = os.environ["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
BUCKET = "property-images"
MAP = Path(__file__).resolve().parents[3] / "fotos-originales-sin-marca" / "sustituciones.json"

def get(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read()

def put(path, data):
    req = urllib.request.Request(
        f"{BASE}/storage/v1/object/{BUCKET}/{path}", data=data, method="POST",
        headers={"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "image/jpeg",
                 "cache-control": "max-age=31536000", "x-upsert": "true"})
    urllib.request.urlopen(req, timeout=60).read()

def shrink(img, side, quality):
    im = img.copy(); im.thumbnail((side, side), Image.LANCZOS)
    out = io.BytesIO(); im.save(out, "JPEG", quality=quality, optimize=True, progressive=True)
    return out.getvalue()

urls = sorted(set(json.loads(MAP.read_text()).values()))
sizes = {"full": 0, "card": 0, "thumb": 0}
for n, url in enumerate(urls, 1):
    path = re.search(r"/object/public/" + BUCKET + r"/(.+\.jpg)$", url).group(1)
    raw = get(url)
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    card, thumb = shrink(img, 800, 75), shrink(img, 200, 75)
    put(path, raw)  # misma foto, ahora con cache de un año
    put(path[:-4] + "-800.jpg", card)
    put(path[:-4] + "-200.jpg", thumb)
    sizes["full"] += len(raw); sizes["card"] += len(card); sizes["thumb"] += len(thumb)
    if n % 25 == 0 or n == len(urls):
        print(f"{n}/{len(urls)}", {k: f"{v/1e6:.1f} MB" for k, v in sizes.items()})
