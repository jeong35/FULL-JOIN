"""퍼자켓 소매 구분선(11/30 은재 님 "퍼자켓.. 팔이 없어서 디자인 변경하고 싶어요").

퍼자켓 그림(시안)은 소매와 몸판이 한 덩어리라 소매 구분선(seams)이 없었다(B안에서도 핏만 만듦, README '퍼자켓(소매 구분선이 없어 핏만)').
→ 윤곽에서 겨드랑이(소매 안쪽 선과 몸판 옆선 사이 틈의 맨 위)를 재고, 그 자리에서 어깨 윤곽까지 다른 아우터(점퍼 · 레더재킷 B안)처럼
  거의 곧은 재봉선을 긋는다. 어깨 쪽 끝은 겨드랑이보다 SLANT만큼 바깥이라 어깨가 살짝 떨어진 퍼자켓 모양을 따른다.
  칼라 · 후드(tops) 밑으로 들어가는 부분은 지운다. 윤곽선 위에 걸친 끝은 gen_add_item.py의 tidy가 정리한다.
털 길이(짧은 털 · 긴 털 · 뽀글) · 칼라 · 핏이 달라도 윤곽에서 다시 재므로 그림마다 맞는다. 긴 털처럼 윤곽이 들쭉날쭉한 그림은
가로줄로 잴 때 털 끝의 작은 조각(MIN_PIECE보다 짧은 것)과 좁은 틈(MIN_GAP)을 무시한다.
"""
from shapely.geometry import LineString
from shapely.ops import unary_union

from geo import to_poly

SLANT = 0.7       # 어깨 쪽 끝을 겨드랑이보다 이만큼 바깥으로
MIN_PIECE = 1.2   # 가로줄 조각이 이보다 짧으면 털 끝으로 보고 뺀다
MIN_GAP = 0.25    # 조각 사이 틈이 이보다 좁으면 붙어 있다고 본다
STEP = 0.1


def _pieces(poly, y):
    inter = poly.intersection(LineString([(-20, y), (84, y)]))
    parts = [g for g in getattr(inter, 'geoms', [inter]) if g.length > 0]
    segs = sorted((min(p.coords[0][0], p.coords[-1][0]), max(p.coords[0][0], p.coords[-1][0])) for p in parts)
    merged = []
    for a, b in segs:
        if merged and a - merged[-1][1] < MIN_GAP:
            merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        else:
            merged.append((a, b))
    return [s for s in merged if s[1] - s[0] >= MIN_PIECE]


def _gaps(poly, y, cx):
    """가로줄 y에서 몸판 조각(가운데 cx를 지나는 조각) 양옆 틈의 가운데 x. 양쪽에 소매 조각이 없으면 None."""
    segs = _pieces(poly, y)
    for i, (a, b) in enumerate(segs):
        if a <= cx <= b:
            if 0 < i < len(segs) - 1:
                return (segs[i - 1][1] + a) / 2, (b + segs[i + 1][0]) / 2
            return None
    return None


def armpits(poly):
    """(왼쪽 겨드랑이 x, 높이 y, 오른쪽 겨드랑이 x) = 소매와 몸판 사이 틈의 맨 위.
    밑단 털 끝처럼 잠깐 생기는 틈에 속지 않게, 몸판 양옆에 틈이 이어지는 가장 긴 구간의 맨 위를 쓴다."""
    minx, miny, maxx, maxy = poly.bounds
    cx = (minx + maxx) / 2
    runs, cur = [], []
    y = maxy - 0.3
    while y > miny + 4:
        g = _gaps(poly, y, cx)
        if g is not None:
            cur.append((y, g))
        elif cur:
            runs.append(cur)
            cur = []
        y -= STEP
    if cur:
        runs.append(cur)
    if not runs:
        return None
    y, (lx, rx) = max(runs, key=len)[-1]
    return lx, y, rx


def _top_y(poly, x):
    inter = poly.intersection(LineString([(x, -10), (x, 80)]))
    ys = [c[1] for g in getattr(inter, 'geoms', [inter]) for c in getattr(g, 'coords', [])]
    return min(ys) if ys else None


def add_seams(ic):
    """퍼자켓 그림 ic에 소매 구분선(seams)을 넣은 새 사전. 못 재면 그대로."""
    body = to_poly(ic['shapes'][0]) if len(ic['shapes']) == 1 else unary_union([to_poly(d) for d in ic['shapes']])
    pits = armpits(body)
    if pits is None:
        return ic
    lx, y, rx = pits
    tops = unary_union([to_poly(d) for d in ic.get('tops') or []]) if ic.get('tops') else None
    seams = []
    for x, out in ((lx, -SLANT), (rx, SLANT)):
        ty = _top_y(body, x + out)
        if ty is None:
            continue
        line = LineString([(x + out, ty), (x, y)])
        if tops is not None and not tops.is_empty:
            line = line.difference(tops.buffer(0.15))
        for g in getattr(line, 'geoms', [line]):
            if g.length > 0.8:
                seams.append('M' + ' L'.join(f'{px:.2f},{py:.2f}' for px, py in g.coords))
    return dict(ic, seams=(ic.get('seams') or []) + seams) if seams else ic
