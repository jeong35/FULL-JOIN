"""앙고라(퍼) 니트(11/27 은재 님 "퍼 니트 없나? 앙고라 퍼니트 여기 없더라", 시안 C "더 보송"으로, 짜임 칸에).

짜임 '앙고라'(니트 · 카디건):
- 보송한 털 결(wisps): 옷 면 안에 짧게 휜 털을 흩뿌린다. 결(weaves)로 넣어 옷 모양대로 잘리고, 앱이 두 색
  (안쪽 선 색 · 옷 색보다 밝은 색)으로 번갈아 옅게 긋는다(KindIcon, 결의 z 표시).
- 가장자리 털(edge_hairs): 윤곽선을 따라 바깥으로 삐죽 나온 짧은 털. 목 모양 · 핏 · 크롭마다 윤곽이 달라서
  그림마다 따로 만들어 그림의 'fuzz' 층에 넣는다(앙고라를 골랐을 때만 앱이 그린다).
같은 그림이면 늘 같은 털이 나오게 그림 id로 씨앗을 정한다.
"""
import math
import random
import zlib

from shapely.geometry import Point
from shapely.ops import unary_union

from geo import to_poly

WISP_PER_AREA = 0.24     # 옷 면 넓이 1당 털 결 개수(시안 C: 니트 기본 그림에 360개쯤)
WISP_LEN = (1.0, 1.8)
HAIR_IN, HAIR_OUT = 0.3, (0.5, 1.0)


def _seed(key):
    return zlib.crc32(key.encode('utf-8'))


def _f(v, nd=2):
    t = f'{v:.{nd}f}'.rstrip('0').rstrip('.')
    return '0' if t in ('', '-0') else t


def wisps(ic, key):
    """옷 면 안의 보송한 털 결(곡선 path 목록)."""
    r = random.Random(_seed(key))
    G = unary_union([to_poly(d) for d in ic['shapes']]).buffer(0)
    inner = G.buffer(-0.5)
    x0, y0, x1, y1 = G.bounds
    n = int(G.area * WISP_PER_AREA)
    out = []
    tries = 0
    while len(out) < n and tries < n * 20:
        tries += 1
        x, y = r.uniform(x0, x1), r.uniform(y0, y1)
        if not inner.contains(Point(x, y)):
            continue
        a = r.uniform(-math.pi, math.pi)
        ln = r.uniform(*WISP_LEN)
        bx, by = x + math.cos(a) * ln * 0.5 + r.uniform(-0.4, 0.4), y + math.sin(a) * ln * 0.5 + r.uniform(-0.4, 0.4)
        ex, ey = x + math.cos(a) * ln, y + math.sin(a) * ln
        out.append(f'M{_f(x)},{_f(y)} Q{_f(bx)},{_f(by)} {_f(ex)},{_f(ey)}')
    return out


HAIR_GRID = 0.3          # 털 자리 후보 격자(종류 · 핏이 같으면 같은 격자 → 목 모양만 다른 그림끼리 털이 똑같아 앱 데이터에서 겹쳐 저장됨)
HAIR_NEAR = 0.16         # 윤곽선에서 이만큼 안에 든 격자점만 털 자리로
HAIR_KEEP = 0.45         # 그중 이만큼만 남긴다(털 사이 간격 ≈ 0.6)


def _h(x, y, salt):
    return zlib.crc32(f'{x:.2f},{y:.2f},{salt}'.encode()) / 0xFFFFFFFF


def edge_hairs(ic, key=None):
    """윤곽선을 따라 바깥으로 나온 짧은 털(직선 path 목록). 털 자리 · 방향 · 길이는 그림 id가 아니라 자리(격자점)로 정해서,
    윤곽이 같은 부분(소매 · 옆선 · 밑단)은 목 모양이 다른 그림끼리도 똑같은 털이 나온다."""
    G = unary_union([to_poly(d) for d in ic['shapes']]).buffer(0)
    out = []
    for g in getattr(G, 'geoms', [G]):
        if g.area < 4:
            continue
        ring = g.exterior
        band = ring.buffer(HAIR_NEAR)
        x0, y0, x1, y1 = band.bounds
        i0, i1 = int(math.floor(x0 / HAIR_GRID)), int(math.ceil(x1 / HAIR_GRID))
        j0, j1 = int(math.floor(y0 / HAIR_GRID)), int(math.ceil(y1 / HAIR_GRID))
        for i in range(i0, i1 + 1):
            for j in range(j0, j1 + 1):
                x, y = i * HAIR_GRID, j * HAIR_GRID
                if _h(x, y, 'k') > HAIR_KEEP or not band.contains(Point(x, y)):
                    continue
                t = ring.project(Point(x, y))
                p = ring.interpolate(t)
                q = ring.interpolate(min(ring.length, t + 0.25)) if t + 0.25 <= ring.length else ring.interpolate(t - 0.25)
                tx, ty = (q.x - p.x, q.y - p.y) if t + 0.25 <= ring.length else (p.x - q.x, p.y - q.y)
                nn = math.hypot(tx, ty) or 1.0
                nx, ny = ty / nn, -tx / nn
                if g.contains(Point(p.x + nx * 0.3, p.y + ny * 0.3)):
                    nx, ny = -nx, -ny
                a = math.atan2(ny, nx) + (_h(x, y, 'a') - 0.5) * 1.2
                ln = HAIR_OUT[0] + (HAIR_OUT[1] - HAIR_OUT[0]) * _h(x, y, 'l')
                sx, sy = p.x - math.cos(a) * HAIR_IN, p.y - math.sin(a) * HAIR_IN
                # 그림이 많아서(니트 · 카디건 모든 목 모양 × 핏) 털은 소수 한 자리로 짧게 적는다
                out.append(f'M{_f(sx, 1)},{_f(sy, 1)}l{_f(math.cos(a) * (ln + HAIR_IN), 1)},{_f(math.sin(a) * (ln + HAIR_IN), 1)}')
    return sorted(set(out))
