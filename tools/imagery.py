# 每座機場的衛星地表貼圖：Sentinel-2 L2A（Copernicus，AWS 公開資料）去雲後取中位數，切成 6x6 張 JPEG
# 資料：Contains modified Copernicus Sentinel data（2025–2026）。用法：tools/dl/venv/Scripts/python tools/imagery.py [ICAO ...]
import sys, os, json, math, time, urllib.request, numpy as np
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = os.path.join(ROOT, 'tools', 'dl', 'img_tmp')
OUT = os.path.join(ROOT, 'img')
N, TILE_PX, DLAT = 6, 640, 0.1          # 6x6 張，每張 0.1° 緯度（約 11 公里）、640 像素（約 17 公尺）
os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True)
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='2', VSI_CACHE='TRUE', VSI_CACHE_SIZE='100000000', GDAL_HTTP_MULTIPLEX='YES')

def airports():
    d = json.load(open(os.path.join(ROOT, 'tools', 'dl', 'ap_refs.json')))
    return d

def grid(lat, lon):
    k = max(0.5, math.cos(math.radians(lat)))
    dlon = DLAT / k
    return dict(lat0=lat - N / 2 * DLAT, lon0=lon - N / 2 * dlon, dlat=DLAT, dlon=dlon, n=N, px=TILE_PX)

def stac(bbox):
    body = {"collections": ["sentinel-2-l2a"], "bbox": bbox, "datetime": "2025-03-01T00:00:00Z/2026-11-30T23:59:59Z", "limit": 100,
            "query": {"eo:cloud_cover": {"lt": 25}}, "sortby": [{"field": "properties.eo:cloud_cover", "direction": "asc"}]}
    for t in range(4):
        try:
            r = urllib.request.Request("https://earth-search.aws.element84.com/v1/search", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
            return json.load(urllib.request.urlopen(r, timeout=90))['features']
        except Exception as e:
            time.sleep(3)
    return []

def pick(items):
    by = {}
    for f in items:
        tile = f['id'].split('_')[1]
        by.setdefault(tile, []).append(f)
    out = []
    for tile, fs in by.items():
        seen = set()
        for f in fs:                      # 已按雲量排序；同一天不重複
            day = f['properties']['datetime'][:10]
            if day in seen: continue
            seen.add(day); out.append(f)
            if len(seen) >= 3: break
    return out

def warp(url, dst_shape, transform, resampling, bands, dtype):
    dst = np.zeros((bands,) + dst_shape, dtype)
    for t in range(3):
        try:
            with rasterio.open(url) as src:
                for b in range(bands):
                    reproject(rasterio.band(src, b + 1), dst[b], dst_transform=transform, dst_crs='EPSG:4326', resampling=resampling)
            return dst
        except Exception as e:
            err = e; time.sleep(3)
    raise err

def build(icao, lat, lon):
    g = grid(lat, lon)
    d = os.path.join(OUT, icao)
    if os.path.exists(os.path.join(d, 'meta.json')):
        print(icao, '略過'); return
    t0 = time.time()
    H = W = N * TILE_PX
    lat1, lon1 = g['lat0'] + N * g['dlat'], g['lon0'] + N * g['dlon']
    items = pick(stac([g['lon0'], g['lat0'], lon1, lat1]))
    print(icao, '場景', len(items), flush=True)
    tr = from_bounds(g['lon0'], g['lat0'], lon1, lat1, W, H)
    stack = []
    for f in items:
        try:
            tci = warp(f['assets']['visual']['href'], (H, W), tr, Resampling.average, 3, np.uint8)
            scl = warp(f['assets']['scl']['href'], (H, W), tr, Resampling.nearest, 1, np.uint8)[0]
        except Exception as e:
            print('  失敗', f['id'], e); continue
        bad = np.isin(scl, [0, 1, 3, 8, 9, 10]) | (tci.max(0) == 0)
        p = os.path.join(TMP, f"{icao}_{f['id']}")
        np.save(p + '_t.npy', tci); np.save(p + '_b.npy', bad)
        stack.append(p); print('  ', f['id'], f"{time.time()-t0:.0f}s", flush=True)
    if not stack:
        print(icao, '沒有可用場景'); return
    os.makedirs(d, exist_ok=True)
    # 逐列帶取中位數
    mosaic = np.zeros((H, W, 3), np.uint8)
    tcis = [np.load(p + '_t.npy', mmap_mode='r') for p in stack]; bads = [np.load(p + '_b.npy', mmap_mode='r') for p in stack]
    for y in range(0, H, 160):
        sl = slice(y, min(H, y + 160))
        v = np.stack([t[:, sl] for t in tcis]).astype(np.float32)      # n,3,h,w
        m = np.stack([b[sl] for b in bads])                              # n,h,w
        vm = np.where(m[:, None], np.nan, v)
        with np.errstate(all='ignore'):
            med = np.nanmedian(vm, axis=0)
        # 全部被遮住的像素：用第一張的原值
        none = np.isnan(med)
        med = np.where(none, v[0], med)
        mosaic[sl] = np.clip(med.transpose(1, 2, 0), 0, 255).astype(np.uint8)
    del tcis, bads, v, m, vm
    import gc; gc.collect()
    for p in stack:
        for x in ('_t.npy', '_b.npy'):
            try: os.remove(p + x)
            except OSError: pass
    for j in range(N):
        for i in range(N):
            # 影像第 0 列是北邊；j 從南往北
            r0 = (N - 1 - j) * TILE_PX
            im = Image.fromarray(mosaic[r0:r0 + TILE_PX, i * TILE_PX:(i + 1) * TILE_PX])
            im.save(os.path.join(d, f't{j}_{i}.jpg'), quality=74, optimize=True, progressive=True)
    json.dump({**g, 'scenes': [f['id'] for f in items], 'src': 'Contains modified Copernicus Sentinel data 2025-2026'}, open(os.path.join(d, 'meta.json'), 'w'))
    size = sum(os.path.getsize(os.path.join(d, x)) for x in os.listdir(d))
    print(icao, '完成', f"{time.time()-t0:.0f}s {size/1e6:.1f}MB", flush=True)

if __name__ == '__main__':
    refs = airports()
    want = sys.argv[1:] or list(refs)
    for icao in want:
        lat, lon = refs[icao]
        try: build(icao, lat, lon)
        except Exception as e: print(icao, '錯誤', e, flush=True)
