# 每座機場的土地覆蓋圖：ESA WorldCover 10 m（2021 v200，CC BY 4.0，© ESA WorldCover project / Contains modified Copernicus Sentinel data）
# 輸出 img/<icao>/lc.png（8 位元，1920x1920，涵蓋和衛星貼圖同一個方框），數值：
#   1 樹 2 灌木 3 草 4 農田 5 建成 6 裸地 7 雪冰 8 水 9 濕地 10 紅樹林 11 苔 0 無資料
# 用法：C:\Users\junic\flightenv\Scripts\python tools/landcover.py [ICAO ...]
import sys, os, json, math, time, numpy as np
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'img')
N, DLAT, PX = 6, 0.1, 1920
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='2')
CODE = {10: 1, 20: 2, 30: 3, 40: 4, 50: 5, 60: 6, 70: 7, 80: 8, 90: 9, 95: 10, 100: 11}
LUT = np.zeros(256, np.uint8)
for k, v in CODE.items(): LUT[k] = v

def tile_name(la, lo):
    return 'ESA_WorldCover_10m_2021_v200_%s%02d%s%03d_Map.tif' % ('N' if la >= 0 else 'S', abs(la), 'E' if lo >= 0 else 'W', abs(lo))

def build(icao, lat, lon):
    d = os.path.join(OUT, icao)
    if os.path.exists(os.path.join(d, 'lc.png')): print(icao, '略過'); return
    k = max(0.5, math.cos(math.radians(lat))); dlon = DLAT / k
    lat0, lon0 = lat - N / 2 * DLAT, lon - N / 2 * dlon
    lat1, lon1 = lat0 + N * DLAT, lon0 + N * dlon
    tr = from_bounds(lon0, lat0, lon1, lat1, PX, PX)
    dst = np.zeros((PX, PX), np.uint8)
    t0 = time.time()
    for la in range(math.floor(lat0 / 3) * 3, math.floor(lat1 / 3) * 3 + 1, 3):
        for lo in range(math.floor(lon0 / 3) * 3, math.floor(lon1 / 3) * 3 + 1, 3):
            url = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/' + tile_name(la, lo)
            part = np.zeros((PX, PX), np.uint8)
            for t in range(3):
                try:
                    with rasterio.open(url) as src:
                        reproject(rasterio.band(src, 1), part, dst_transform=tr, dst_crs='EPSG:4326', resampling=Resampling.mode)
                    break
                except Exception as e:
                    err = str(e)
                    if 'not exist' in err or 'No such file' in err or 'HTTP response code: 404' in err: break   # 海上沒有檔
                    time.sleep(3)
            dst = np.where(dst == 0, part, dst)
    out = LUT[dst]
    os.makedirs(d, exist_ok=True)
    im = Image.fromarray(out, 'L'); im.save(os.path.join(d, 'lc.png'), optimize=True)
    cnt = np.bincount(out.ravel(), minlength=12) / out.size
    print(icao, '完成 %.0fs %.0fKB' % (time.time() - t0, os.path.getsize(os.path.join(d, 'lc.png')) / 1e3), ' '.join('%d:%.0f%%' % (i, c * 100) for i, c in enumerate(cnt) if c > 0.01), flush=True)

if __name__ == '__main__':
    refs = json.load(open(os.path.join(ROOT, 'tools', 'dl', 'ap_refs.json')))
    for icao in (sys.argv[1:] or list(refs)):
        lat, lon = refs[icao]
        try: build(icao, lat, lon)
        except Exception as e: print(icao, '錯誤', e, flush=True)
