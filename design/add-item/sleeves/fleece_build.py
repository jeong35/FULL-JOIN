"""플리스(후리스) 털 그림(12/01 은재 님 "퍼 후리스 입력하고 싶은데 안 보이길래", "2를 새로 추가 해주는데 털 모양도 넣어주세요").

옷 추가 › 아우터 › 점퍼 줄에 '후리스'(서버 종류 '플리스')를 새로 두고, '털' 칸에서 매끈 · 뽀글 · 긴 털을 고른다.
바탕 그림은 점퍼 › 소재 플리스 그림(i188, 지퍼 스탠드 칼라 · 가슴 지퍼 주머니, 핏별)이고, 털 결은 퍼자켓 털 그림과 같은 모양 · 간격이다.
- 매끈(저장 값 '짧은 털'): i188 그대로(아무것도 안 고르면 지금 앱 그림 v12 플리스).
- 뽀글(i188p): 작은 ∩ 결을 엇갈린 줄로 채우고(퍼자켓 뽀글과 같은 크기 · 간격), 윤곽선을 동글동글한 물결로.
- 긴 털(i188l, 화면 이름 '양털'): 큰 털끝 윤곽선(크기가 조금씩 다른 동글동글한 털끝) + 작은 구름(ω) 결을 듬성듬성.
  12/01 "긴털 디자인이 넘 구려" → "큰 털끝은 이뽀요" · "구름이 좋을 것 같아요"(세로 긴 결 · 톱니 윤곽은 뺌).
가운데 지퍼 선 · 가슴 주머니 선 위에는 결을 긋지 않는다.

쓰는 것: sleeves_b.py 상의 그림(source/icons_b.json의 i188 · i188@슬림 · i188@오버사이즈).
만드는 것: source/fleece_b.json  {'i188p[@핏]': 그림, 'i188l[@핏]': 그림} — 좌표는 시안 그림 좌표(gen_add_item.py가 wardrobeArt.ts로).
"""
import json
import math
import os
import random

from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

import argyle_build as AB
import motifs_build as MB
import sleeves_b as SB

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'source')
OUT = os.path.join(SRC, 'fleece_b.json')
FITS = ('', '@슬림', '@오버사이즈')
KIND = '점퍼'          # i188은 점퍼 화면 그림이라 점퍼 배율(log.json place)로 잰다
BASE = 'i188'
C = SB.C

# 퍼자켓 그림(i201 뽀글 · i200 긴 털)의 결을 화면 좌표로 잰 값
BOUCLE = dict(dx=2.875, dy=2.08, mark=[(0, 0.6), (0.3, 0.1), (0.7, 0.0), (1.1, 0.3), (1.1, 0.6)])
# 양털(긴 털): 작은 구름 ω(두 봉우리) — 너비 0.85 · 높이 0.6짜리 봉우리 둘
CLOUD = dict(dx=4.6, dy=4.0, mark=[(0.85 * k + 0.85 * i / 8, 0.6 - 0.6 * math.sin(math.pi * i / 8)) for k in (0, 1) for i in range(9)])
EDGE = {'p': dict(period=1.35, amp=0.42, kind='round'), 'l': dict(period=2.8, amp=0.95, kind='tufts')}


def _resample(ring, step):
    L = ring.length
    n = max(int(L / step), 24)
    return [ring.interpolate(L * i / n) for i in range(n)], L / n


def tufts(poly, period, amp, seed=3, jitter=0.35):
    """큰 털끝: 동글동글하되 털끝마다 길이 · 높이가 조금씩 다르게(양털)."""
    rnd = random.Random(seed)
    ring = poly.exterior
    L = ring.length
    n = int(L / 0.12)
    step = L / n
    bumps, acc = [], 0.0
    while acc < L:
        p = period * (1 + rnd.uniform(-jitter, jitter))
        bumps.append((acc, p, amp * (1 + rnd.uniform(-jitter, jitter))))
        acc += p
    out, bi = [], 0
    for i in range(n):
        u = i * step
        while bi + 1 < len(bumps) and bumps[bi + 1][0] <= u:
            bi += 1
        s0, p, a = bumps[bi]
        d = a * math.sin(math.pi * min(max((u - s0) / p, 0), 1)) ** 0.8
        q, qa, qb = ring.interpolate(u), ring.interpolate((u - 0.1) % L), ring.interpolate((u + 0.1) % L)
        tx, ty = qb.x - qa.x, qb.y - qa.y
        m = math.hypot(tx, ty) or 1
        nx, ny = ty / m, -tx / m
        if poly.contains(Point(q.x + nx * 0.05, q.y + ny * 0.05)):
            nx, ny = -nx, -ny
        out.append((q.x + nx * d, q.y + ny * d))
    return Polygon(out).buffer(0)


def edge(poly, period, amp, kind):
    """윤곽선을 바깥으로 동글동글(round, 뽀글) · 큰 털끝(tufts, 양털)으로."""
    if kind == 'tufts':
        return tufts(poly, period, amp)
    ring = poly.exterior
    pts, step = _resample(ring, 0.12)
    out = []
    n = len(pts)
    for i, p in enumerate(pts):
        a, b = pts[i - 1], pts[(i + 1) % n]
        tx, ty = b.x - a.x, b.y - a.y
        m = math.hypot(tx, ty) or 1
        nx, ny = ty / m, -tx / m
        if not poly.contains(Point(p.x + nx * 0.05, p.y + ny * 0.05)):
            pass
        else:
            nx, ny = -nx, -ny
        u = (i * step / period) % 1.0
        d = amp * math.sin(math.pi * u)
        out.append((p.x + nx * d, p.y + ny * d))
    return Polygon(out).buffer(0)


def marks(area, spec, avoid, jit=0.0, seed=5):
    """area 안을 엇갈린 줄로 결 하나씩 채운다(결이 윤곽 · 피할 선에 걸리면 뺀다). jit: 자리를 조금씩 흔든다(양털)."""
    rnd = random.Random(seed)
    x0, y0, x1, y1 = area.bounds
    w = max(p[0] for p in spec['mark'])
    h = max(p[1] for p in spec['mark'])
    out = []
    row = 0
    y = y0 + 0.6
    while y < y1:
        x = x0 + (spec['dx'] / 2 if row % 2 else 0) + 0.4
        while x < x1:
            ox, oy = (rnd.uniform(-jit, jit) * spec['dx'] * 0.4, rnd.uniform(-jit, jit) * spec['dy'] * 0.4) if jit else (0, 0)
            ln = LineString([(x + ox + px, y + oy + py) for px, py in spec['mark']])
            if area.contains(box(x + ox, y + oy, x + ox + w, y + oy + h)) and not ln.intersects(avoid):
                out.append(ln)
            x += spec['dx']
        y += spec['dy']
        row += 1
    return out


def avoid_lines(v):
    """결을 긋지 않을 자리: 가운데 지퍼 선 · 가슴 주머니 지퍼(세로 짧은 선) · 소맷부리 · 밑단 선 둘레."""
    ls = []
    for d in v.get('details', []):
        for sp in SB.subpaths(d):
            if len(sp) > 1:
                ls.append(LineString(sp))
    ls.append(LineString([(C, -5), (C, 80)]))
    return unary_union(ls).buffer(0.55)


def build(v, kind):
    G = unary_union([SB.to_poly(d) for d in v['shapes']]).buffer(0)
    e = EDGE[kind]
    shape = edge(G, **e)
    inner = G.buffer(-0.7)
    tex = marks(inner, BOUCLE, avoid_lines(v)) if kind == 'p' else marks(inner, CLOUD, avoid_lines(v), jit=0.25)
    return shape, tex


def d_line(ln, back):
    return 'M' + ' L'.join(f'{x:.2f},{y:.2f}' for x, y in (back(*c) for c in ln.coords))


def main():
    I = json.load(open(os.path.join(SRC, 'icons_b.json'), encoding='utf-8'))
    log = json.load(open(os.path.join(HERE, 'log.json'), encoding='utf-8'))
    place = log[KIND]['place']
    out = {}
    for fit in FITS:
        raw = I[BASE + fit]
        back = SB.inv(place, raw.get('transform'))
        v = MB.disp(I, BASE + fit, place)
        for kind in ('p', 'l'):
            shape, tex = build(v, kind)
            ic = dict(raw)
            ic['shapes'] = [AB.d_poly(p, back) for p in AB.polys(shape)]
            ic['tex'] = [d_line(t, back) for t in tex]
            out[f'{BASE}{kind}{fit}'] = ic
    json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'fleece_b.json 그림 {len(out)} · 결 {sum(len(v["tex"]) for v in out.values())} · {os.path.getsize(OUT) // 1024}KB')


if __name__ == '__main__':
    main()
