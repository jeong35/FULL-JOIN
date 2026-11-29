"""반팔 니트(11/27 은재 님 "니트에 소매 긴팔 반팔을 둬야 할 것 같아요", 시안 가 · 나 · 다 중 "다가 제일 나아 보임").

다 = 니트 그림의 몸판 · 목은 그대로 두고, 소매만 반소매티 소매로 바꿔 단다.
- 가(반소매티 그림 + 니트 밑단)는 목이 티셔츠 목이 되고, 나(니트 긴 소매를 짧게 자름)는 소매가 아래로 처져 조끼처럼 보였다.
- 소매: 반소매티(같은 목 모양 그림, 없으면 라운드 · 같은 기장 · 같은 핏)의 소매를 화면 좌표로 옮긴 뒤, 어깨 재봉선 꼭대기를
  니트 재봉선 꼭대기에 맞춰 붙인다. 소맷부리 선 · 재봉선도 같이 옮긴다.
- 몸판: 니트 재봉선 사이(몸판 띠). 긴 소매 끝자락이 밑단 옆으로 남지 않게 밑단 높이에서 자르고, 겨드랑이만 살짝 메운다.
- 오프숄더 · 원숄더 목 띠의 골지 줄은 원래 시안 방향으로 돌려놓고(tidy.restore_ribs) 붙인다.

짜임 결(반팔용, 'kn|짜임|같이|반팔' + '@핏'):
- 골지 · 꽈배기: 몸판 결은 그대로, 긴 소매 위 결은 소매 방향(어깨 재봉선 가운데 → 소맷부리 가운데)을 반팔 소매 방향으로
  돌려 옮긴 뒤 반팔 소매(소맷부리 선 안쪽)로 자른다.
- 노르딕 가로 · 목둘레: motifs_build.py와 같은 띠 · 요크를 반팔 그림 윤곽으로 다시 자른다.
- 앙고라 털 결은 gen_add_item.py가 반팔 그림으로 만든다.

쓰는 것: source/icons.json · icons_b.json · halfzip_b.json · crop_b.json · weaves(_b).json · specs.json, log.json.
  sleeves_b.py 상의 · motifs_build.py · crop_build.py · halfzip_build.py 다음, argyle_build.py 앞에 돌린다.
만드는 것: source/halfknit_b.json  {'icons': {니트 그림 id + 'h'(+ '@핏')}, 'weaves': {'kn|짜임|같이|반팔'(+ '@핏')}}
gen_add_item.py가 니트 '소매' 칸(긴팔 · 반팔)과 조합(목 모양 × 기장 × 디테일 × 소매)에 단다.
"""
import copy
import json
import math
import os

from shapely.geometry import LineString, Point, Polygon, box
from shapely.affinity import translate
from shapely.ops import unary_union

import motifs_build as MB
import sleeves_b as SB
import tidy
from geo import poly_to_d

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'source')
OUT = os.path.join(SRC, 'halfknit_b.json')
FITS = ('', '@슬림', '@오버사이즈')
C = SB.C
SUFFIX = 'h'                 # 반팔 그림 id = 니트 그림 id + 'h'
WEAVE_KINDS = ('골지', '꽈배기 가운데', '꽈배기 전체')
SIMPLIFY = 0.03              # 옮기며 잘게 나뉜 선의 점 줄이기(눈에 안 띄는 만큼, 앱 데이터가 커지지 않게)


def J(f):
    return json.load(open(os.path.join(SRC, f), encoding='utf-8'))


def line_d(pts):
    return SB.line_d(LineString(pts).simplify(SIMPLIFY).coords)


def pts_of(d):
    return [p for sp in SB.subpaths(d) for p in sp]


def seam_tops(ic):
    """소매 재봉선 두 줄의 꼭대기(어깨 끝) — 왼쪽부터."""
    return sorted(min(SB.subpaths(d)[0], key=lambda p: p[1]) for d in ic['seams'])


def graft(knit, tee, kplace, tplace):
    """니트 몸판 · 목 + 반소매티 소매(어깨 재봉선 꼭대기를 맞춰 붙임)."""
    z = copy.deepcopy(knit)
    KG = unary_union([SB.to_poly(d) for d in knit['shapes']]).buffer(0)
    kstrip = SB.body_strip(knit['seams'])
    body = KG.intersection(kstrip)
    TG = unary_union([SB.to_poly(d) for d in tee['shapes']]).buffer(0)
    tstrip = SB.body_strip(tee['seams'])
    tarm = max(p[1] for d in tee['seams'] for p in SB.subpaths(d)[0])
    # 소매만(겨드랑이 아래 몸판 옆 자락은 빼고)
    tsl = TG.difference(tstrip).intersection(box(-20, -20, 90, tarm + 1.5))
    tsl = unary_union([g for g in getattr(tsl, 'geoms', [tsl]) if g.area > 2])
    ktop, ttop = seam_tops(knit), seam_tops(tee)
    fT, iK = SB.fwd(tplace, tee.get('transform')), SB.inv(kplace, knit.get('transform'))

    def to_knit(side, pts):
        """반소매티 그림 좌표 → 니트 그림 좌표(그 쪽 어깨 재봉선 꼭대기를 맞춤)."""
        tpk = iK(*fT(*ttop[side]))
        kp = ktop[side]
        return [(x + kp[0] - tpk[0], y + kp[1] - tpk[1]) for x, y in (iK(*fT(x, y)) for x, y in pts)]

    parts = []
    for side in (0, 1):
        half = box(-20, -20, C, 90) if side == 0 else box(C, -20, 90, 90)
        s = tsl.intersection(half)
        for g in getattr(s, 'geoms', [s]):
            if g.area >= 0.5:
                parts.append(Polygon(to_knit(side, g.exterior.coords)))
    sleeves = unary_union(parts).buffer(0.15).buffer(-0.15)
    arm = max(p[1] for g in parts for p in g.exterior.coords)
    # 몸판: 재봉선 사이에서 소맷부리 끝자락 같은 가는 조각은 뗀다(어깨 · 겨드랑이 위는 그대로)
    opened = body.buffer(-0.6, join_style=1).buffer(0.6, join_style=1)
    body = opened.union(body.intersection(box(-20, -20, 90, arm + 1))).buffer(0)
    khem = SB.bottom_y(KG, C) or KG.bounds[3]
    body = body.intersection(box(-20, -20, 90, khem + 0.05)).buffer(0)   # 밑단 모서리 아래로 남은 소맷부리 자락 빼기
    G = unary_union([body, sleeves]).buffer(0)
    # 겨드랑이(소매 아래 끝 ~ 몸판 옆선)만 살짝 메워 꺾임 없이
    closed = G.buffer(0.8, join_style=1).buffer(-0.8, join_style=1)
    G = G.union(closed.intersection(box(-20, arm - 3, 90, arm + 4))).buffer(0)
    z['shapes'] = [poly_to_d(g) for g in sorted(getattr(G, 'geoms', [G]), key=lambda g: -g.area) if g.area > 0.5]
    # 디테일: 니트 몸판 선(목 · 밑단 시보리 …) + 반소매티 소맷부리 선
    dets = []
    for d in knit['details']:
        ln = LineString(pts_of(d))
        if ln.intersection(kstrip).length > 0.7 * ln.length:
            dets.append(d)
    for d in tee['details']:
        p = pts_of(d)
        ln = LineString(p)
        if ln.intersection(tstrip).length > 0.3 * ln.length:
            continue
        dets.append(line_d(to_knit(0 if p[0][0] < C else 1, p)))
    z['details'] = dets
    # 재봉선: 반소매티 재봉선(어깨 → 겨드랑이)을 소매와 같이 옮긴다
    z['seams'] = []
    for d in tee['seams']:
        p = SB.subpaths(d)[0]
        z['seams'].append(line_d(to_knit(0 if p[0][0] < C else 1, p)))
    return z


# ── 짜임 결 ──
def sleeve_frame(ic, side):
    """한쪽 소매의 (어깨 재봉선 가운데, 소맷부리 선 가운데, 소맷부리 선 길이, 소매 면(소맷부리 선 안쪽))."""
    G = unary_union([SB.to_poly(d) for d in ic['shapes']]).buffer(0)
    strip = SB.body_strip(ic['seams'])
    seam = sorted((SB.subpaths(d)[0] for d in ic['seams']), key=lambda sp: sp[0][0])[side]
    sl = LineString(seam)
    m = sl.interpolate(0.5, normalized=True)
    half = box(-20, -20, C, 90) if side == 0 else box(C, -20, 90, 90)
    cuffs = []
    for d in ic.get('details', []):
        p = pts_of(d)
        ln = LineString(p)
        if ln.length > 1.5 and half.contains(ln) and ln.intersection(strip).length < 0.2 * ln.length:
            cuffs.append(ln)
    cuff = max(cuffs, key=lambda ln: ln.centroid.distance(m))    # 어깨에서 가장 먼 소매 선 = 소맷부리
    region = G.intersection(half).difference(strip.buffer(0.05))
    (x1, y1), (x2, y2) = cuff.coords[0], cuff.coords[-1]
    dx, dy = x2 - x1, y2 - y1
    n = math.hypot(dx, dy)
    dx, dy = dx / n, dy / n
    nx, ny = -dy, dx
    c = cuff.interpolate(0.5, normalized=True)
    if (c.x - m.x) * nx + (c.y - m.y) * ny < 0:
        nx, ny = -nx, -ny
    a, b = (x1 - dx * 8, y1 - dy * 8), (x2 + dx * 8, y2 + dy * 8)
    region = region.difference(Polygon([a, b, (b[0] + nx * 20, b[1] + ny * 20), (a[0] + nx * 20, a[1] + ny * 20)]))
    return (m.x, m.y), (c.x, c.y), cuff.length, region.buffer(0)


def short_weave(lines, long_ic, short_ic):
    """긴팔 니트 결(같은 핏) → 반팔 니트 결."""
    lstrip = SB.body_strip(long_ic['seams'])
    SG = unary_union([SB.to_poly(d) for d in short_ic['shapes']]).buffer(0)
    sstrip = SB.body_strip(short_ic['seams'])
    body_keep = SG.intersection(sstrip).buffer(0.05)
    maps = []
    for side in (0, 1):
        (lm, lc, lw, _), (sm, sc, sw, sreg) = sleeve_frame(long_ic, side), sleeve_frame(short_ic, side)
        la = math.atan2(lc[1] - lm[1], lc[0] - lm[0])
        sa = math.atan2(sc[1] - sm[1], sc[0] - sm[0])
        k = min(1.25, max(0.85, sw / lw))    # 소매 폭에 맞춰 결 간격을 조금만 늘리거나 줄인다

        def f(x, y, lm=lm, sm=sm, la=la, sa=sa, k=k):
            u, v = x - lm[0], y - lm[1]
            along = u * math.cos(la) + v * math.sin(la)
            across = (-u * math.sin(la) + v * math.cos(la)) * k
            return (sm[0] + along * math.cos(sa) - across * math.sin(sa), sm[1] + along * math.sin(sa) + across * math.cos(sa))
        lside = box(-20, -20, C, 90) if side == 0 else box(C, -20, 90, 90)
        maps.append((lside.difference(lstrip), f, sreg.buffer(-0.3)))
    out, same = [], []
    body_reg = body_keep.intersection(lstrip.buffer(0.3))
    for d in lines:
        sps = [sp for sp in SB.subpaths(d) if len(sp) >= 2]
        if sps and all(body_reg.contains(LineString(sp)) for sp in sps):
            same.append(d)          # 몸판 안에 다 든 선은 원래 글자 그대로
            continue
        for sp in sps:
            ln = LineString(sp)
            out += MB.clip([sp], body_reg)
            for lreg, f, sreg in maps:
                part = ln.intersection(lreg)
                for g in getattr(part, 'geoms', [part]):
                    if g.is_empty or g.geom_type != 'LineString' or g.length < 0.35:
                        continue
                    out += MB.clip([[f(*c) for c in g.coords]], sreg)
    return same + [line_d(p) for p in out]


def nordic_weaves(short_disp, place):
    """노르딕 띠 · 요크(motifs_build.py와 같은 크기 · 자리)를 반팔 그림 윤곽으로 자른 결(그림 좌표)."""
    G, top, right, strip = MB.geo(short_disp)
    sx = (right[0][0] - C) / 13.9
    back = SB.inv(place, None)
    out = {}
    for label, kind in MB.NORDIC_KINDS.items():
        lines = MB.band(top + 10.5) if kind == 'band' else MB.yoke(C, top - 3.5, 9.8 * sx, 19.0 * sx)
        out[label] = [line_d([back(x, y) for x, y in pts]) for pts in MB.clip(lines, G.buffer(0.6))]
    return out


def main():
    I = J('icons.json')
    ORIG = dict(I)
    I.update(J('icons_b.json'))
    hz = J('halfzip_b.json')
    I.update(hz['neck'])
    I.update(hz['zip'])
    if os.path.exists(os.path.join(SRC, 'crop_b.json')):
        I.update(J('crop_b.json'))
    W = J('weaves.json')
    W.update(J('weaves_b.json'))
    specs = {s['name']: s for s in J('specs.json')}
    log = json.load(open(os.path.join(HERE, 'log.json'), encoding='utf-8'))
    kplace, tplace = log['니트']['place'], log['반소매티']['place']

    def combo(name):
        m = dict(specs[name]['combos'][0]['map'])
        for k, v in list(m.items()):     # 하프집업 = 하프넥 그림 id + 'z'(gen_add_item.py와 같게)
            if k.startswith('하프넥|') and v + 'z' in hz['zip']:
                m['하프집업|' + k.split('|', 1)[1]] = v + 'z'
        return m
    kmap, tmap = combo('니트'), combo('반소매티')
    icons, weaves = {}, {}
    for key, kid in kmap.items():
        neck, length = key.split('|')[:2]
        tid = tmap.get(f'{neck}|{length}') or tmap[f'라운드|{length}']
        for fit in FITS:
            if kid + fit not in I or tid + fit not in I:
                raise KeyError(f'{kid + fit} / {tid + fit} 그림이 없어요')
            knit = tidy.restore_ribs(I[kid + fit], ORIG.get(kid))
            icons[kid + SUFFIX + fit] = graft(knit, I[tid + fit], kplace, tplace)
    base = specs['니트']['baseIcon']
    for fit in FITS:
        long_ic, short_ic = I[base + fit], icons[base + SUFFIX + fit]
        for w in WEAVE_KINDS:
            src = W.get(f'kn|{w}|같이{fit}') or W[f'kn|{w}|같이']
            weaves[f'kn|{w}|같이|반팔{fit}'] = short_weave(src['t'] if isinstance(src, dict) else src, long_ic, short_ic)
        for label, lines in nordic_weaves(MB.disp(icons, base + SUFFIX + fit, kplace), kplace).items():
            weaves[f'kn|{label}|같이|반팔{fit}'] = lines
    json.dump({'icons': icons, 'weaves': weaves}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'halfknit_b.json 반팔 니트 그림 {len(icons)}개(목 모양 · 기장 · 목 끈 {len(kmap)} × 핏 {len(FITS)}) · 결 {len(weaves)}개 · '
          f'{os.path.getsize(OUT) // 1024}KB')


if __name__ == '__main__':
    main()
