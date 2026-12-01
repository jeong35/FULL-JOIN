"""과잠(학교 잠바 · 야구점퍼) 그림(11/30 은재 님 "학교 잠바는 기본 색을 정할 수 있어야 하고 팔 색도 정할 수 있어야 해요",
12/01 "일단 단추만 하구" — 점퍼 › 모양 '과잠', 여밈은 똑딱단추만).

점퍼 '블루종' 그림(i186, 핏별)을 바탕으로:
- 소매(시보리 빼고)를 '팔 색'으로 칠한다 — 몸판 · 소매 자리는 argyle_build.regions로 잰다.
- 목 · 소맷부리 · 밑단 시보리는 옷 색 그대로 두고, 팔 색 줄 두 개를 긋는다(사진처럼).
- 앞여밈: 지퍼 손잡이를 빼고 똑딱단추 다섯 개(팔 색).
- 주머니 선에 팔 색 테두리(파이핑).

쓰는 것: sleeves_b.py 상의 그림(source/icons_b.json의 i186 · i186@슬림 · i186@오버사이즈).
만드는 것: source/varsity_b.json
  icons: 'i186v[@핏]' = 블루종 그림에서 지퍼 손잡이(dots)를 뺀 그림(점퍼 › 모양 '과잠' 보기 그림)
  fills: 'vs|점퍼|과잠[@핏]' = {'f': 팔 색으로 칠할 면, 'l': [], 's': 1, 'c': 똑딱단추 [x, y, r]}
  좌표는 시안 그림 좌표 — gen_add_item.py가 wardrobeArt.ts의 icons · argyles로 넣는다.
  앱(wardrobeLook.ts argyleFor · KindIcon)은 아가일처럼 면을 '팔 색'으로 칠하고, 단추는 맨 위에 팔 색 + 윤곽선으로 찍는다.
"""
import json
import math
import os

from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

import argyle_build as AB
import motifs_build as MB
import sleeves_b as SB

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'source')
OUT = os.path.join(SRC, 'varsity_b.json')
FITS = ('', '@슬림', '@오버사이즈')
KIND = '점퍼'
BASE = 'i186'
ICON = 'i186v'

C = SB.C
STRIPE_W = 0.62      # 시보리 줄 굵기
SNAPS = 5
SNAP_R = 0.95
PIPING_W = 1.5


def _pts(d):
    return [p for sp in SB.subpaths(d) for p in sp]


def _neck_curve(v):
    """목 시보리 아랫선(목 둘레 곡선): 가운데를 지나는 짧은 곡선 detail."""
    best = None
    for d in v.get('details', []):
        pts = _pts(d)
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        if min(xs) < C < max(xs) and max(xs) - min(xs) < 16 and max(ys) < 16 and max(ys) - min(ys) < 3:
            best = pts
    return sorted(best) if best else None


def _hem_line(v):
    for d in v.get('details', []):
        pts = _pts(d)
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        if max(xs) - min(xs) > 15 and max(ys) - min(ys) < 0.6 and min(ys) > 30:
            return min(xs), max(xs), sum(ys) / len(ys)
    return None


def _cuffs(v):
    out = []
    for d in v.get('details', []):
        pts = _pts(d)
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        if max(xs) - min(xs) < 7 and min(ys) > AB.CUFF_Y and (max(xs) < C - 8 or min(xs) > C + 8):
            out.append((pts[0], pts[-1]))
    return out


def _band(line, G):
    return line.buffer(STRIPE_W / 2, cap_style=2).intersection(G)


def _down(G, x):
    hit = G.intersection(LineString([(x, -5), (x, 80)]))
    ys = [c[1] for g in getattr(hit, 'geoms', [hit]) for c in getattr(g, 'coords', [])]
    return max(ys) if ys else None


def build(v, closure='단추'):
    """v: 블루종 그림(층 사전). → {'f': 팔 색 면(shapely), 'snaps': [(x, y, r)], 'icon': 지퍼 손잡이를 뺀 그림}"""
    G, top, body, sleeves = AB.regions(v)
    fills = [sleeves]
    # 목 시보리 줄: 목 둘레 곡선을 위로 옮긴 두 줄
    neck = _neck_curve(v)
    if neck:
        above = Polygon(neck + [(neck[-1][0] + 1.5, neck[-1][1]), (neck[-1][0] + 1.5, -5), (neck[0][0] - 1.5, -5), (neck[0][0] - 1.5, neck[0][1])])
        collar = G.intersection(above)
        h = min(max(neck[len(neck) // 2][1] - top, 3.5), 8)   # 가운데에서 잰 목 시보리 높이
        for t in (0.42, 0.66):
            fills.append(_band(LineString([(x, y - h * t) for x, y in neck]), collar))
    # 밑단 시보리 줄
    hem = _hem_line(v)
    if hem:
        x0, x1, hy = hem
        rib = G.intersection(box(x0 - 0.3, hy, x1 + 0.3, 90))
        for t in (0.36, 0.66):
            pts = []
            for i in range(41):
                x = x0 + (x1 - x0) * i / 40
                b = _down(rib, x) if not rib.is_empty else None
                if b is not None:
                    pts.append((x, hy + (b - hy) * t))
            if len(pts) > 2:
                fills.append(_band(LineString(pts), rib))
    # 소맷부리 시보리 줄
    for (ax, ay), (bx, by) in _cuffs(v):
        dx, dy = bx - ax, by - ay
        n = math.hypot(dx, dy)
        dx, dy = dx / n, dy / n
        nx, ny = -dy, dx
        if ny < 0:
            nx, ny = -nx, -ny
        mx, my = (ax + bx) / 2, (ay + by) / 2
        ray = LineString([(mx, my), (mx + nx * 15, my + ny * 15)]).intersection(G)
        depth = max((Point(mx, my).distance(Point(c)) for g in getattr(ray, 'geoms', [ray]) for c in getattr(g, 'coords', [])), default=4)
        for t in (0.34, 0.64):
            o = depth * t
            ln = LineString([(ax - dx * 6 + nx * o, ay - dy * 6 + ny * o), (bx + dx * 6 + nx * o, by + dy * 6 + ny * o)])
            fills.append(_band(ln, G))
    # 주머니 파이핑(가운데에서 조금 떨어진 비스듬한 짧은 선)
    for d in v.get('details', []):
        pts = _pts(d)
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        L = math.hypot(xs[-1] - xs[0], ys[-1] - ys[0])
        if 4 < L < 10 and 30 < min(ys) and abs(sum(xs) / len(xs) - C) > 3 and abs(sum(xs) / len(xs) - C) < 12:
            fills.append(LineString(pts).buffer(PIPING_W / 2, cap_style=1).intersection(body))
    ic = dict(v)
    snaps = []
    if closure == '단추':
        ic['dots'] = []   # 지퍼 손잡이 빼기
        y0 = (neck[len(neck) // 2][1] if neck else top + 6) + 3.2
        y1 = (hem[2] if hem else 46) - 2.6
        snaps = [(C, y0 + (y1 - y0) * i / (SNAPS - 1), SNAP_R) for i in range(SNAPS)]
    return {'f': unary_union([f for f in fills if not f.is_empty]).buffer(0), 'snaps': snaps, 'icon': ic}


def main():
    I = json.load(open(os.path.join(SRC, 'icons_b.json'), encoding='utf-8'))
    log = json.load(open(os.path.join(HERE, 'log.json'), encoding='utf-8'))
    place = log[KIND]['place']
    icons, fills = {}, {}
    for fit in FITS:
        raw = I[BASE + fit]
        t = raw.get('transform') or [0, 0, 1]
        back = SB.inv(place, raw.get('transform'))
        out = build(MB.disp(I, BASE + fit, place), '단추')
        icons[ICON + fit] = {k: v for k, v in raw.items() if k != 'dots'}
        scale = place[2] * t[2]
        snaps = [[round(c, 3) for c in (*back(x, y), r / scale)] for x, y, r in out['snaps']]
        fills[f'vs|{KIND}|과잠{fit}'] = {'f': [AB.d_poly(p, back) for p in AB.polys(out['f'])], 'l': [], 's': 1, 'c': snaps}
    json.dump({'icons': icons, 'fills': fills}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'varsity_b.json 그림 {len(icons)} · 팔 색 면 {len(fills)} · {os.path.getsize(OUT) // 1024}KB')


if __name__ == '__main__':
    main()
