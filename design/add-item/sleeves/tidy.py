"""선 정리(11/27 은재 님 "니트 오버사이즈 선들이 깔끔하지 못하고요").

핏별 그림(슬림 · 오버사이즈)과 크롭은 소매와 몸판이 떨어지거나(오버사이즈 · 슬림 허리) 몸판이 잘려서(크롭)
소매 재봉선(seams)이 옷 윤곽선 위를 그대로 지나간다. 그러면 진한 윤곽선 옆에 연한 재봉선이 반쯤 겹쳐
두 줄로 보이고, 떨어지기 시작하는 자리에 작은 턱이 생긴다. 밑단 시보리 선도 오버사이즈의 안으로 모인 밑단
모서리를 살짝 넘어가 윤곽선 위에 혹처럼 보였다.

→ 재봉선 · 디테일 선 중 윤곽선 안쪽 INSET 띠 안(= 윤곽선 위)에 놓인 부분만 지운다. 윤곽선에 수직으로 닿는 선은
  윤곽선 굵기(1.1, 안쪽으로 0.55)에 끝이 묻혀 보이므로 그대로 이어져 보인다. 안 잘린 선은 원래 곡선 그대로 둔다.
윤곽은 shapes + tops(칼라 · 후드처럼 몸판 밖으로 나온 면)로 잰다 — 앱도 그 둘로 선을 자른다(KindIcon 클립).

원숄더 끝(11/27 "반소매티 원숄더도 끝이 이상하고요"): 어깨가 드러난 쪽에서 비스듬한 목 띠(tops)가 끝나는 자리 바로 옆으로
소매 윗모서리가 띠보다 위로 뿔처럼 솟아 있었다(B안 소매를 다시 달며 그 쪽 어깨 높이를 그대로 둠). 띠 끝 바깥 · 띠 윗선보다
위에 있는 옷 면을 잘라 내고 그 모서리만 둥글게 한다(fix_horn).
니트 오프숄더 · 원숄더(+크롭)는 어깨 쪽 목 띠의 짧은 골지 줄이 소매 옮기기에 같이 끌려가 비스듬히 모였다 →
원래 그림(시안)의 줄 방향 · 길이로 그 자리에 다시 긋는다(restore_ribs).
니트 오프숄더 · 원숄더 크롭의 오버사이즈는 잘린 몸판 옆에 가는 띠(옷 면)가 소매 옆으로 남아 검은 막대처럼 보였다 →
아래쪽(SLIVER_Y보다 밑)의 가늘고 긴 조각만 뗀다(drop_slivers). 위쪽 가는 면(원피스 어깨 끈)은 그대로.
"""
import math

from shapely.geometry import LineString, box
from shapely.ops import unary_union

from geo import poly_to_d, subpaths, to_poly

INSET = 0.45       # 윤곽선 안쪽으로 이만큼은 '윤곽선 위'로 본다(윤곽선 굵기 1.1의 반쯤)
MIN_LEN = 0.8      # 지우고 남은 조각이 이보다 짧으면 버린다(점처럼 보임)
SIMPLIFY = 0.03    # 잘린 선을 꺾은선으로 다시 쓸 때 점 줄이기(눈에 안 띄는 만큼, 파일이 커지지 않게)
LAYERS = ('seams', 'details')


def _line_d(pts):
    return 'M' + ' L'.join(f'{x:.2f},{y:.2f}' for x, y in pts)


def clip_line(d, inner):
    """선 d에서 inner 밖(윤곽선 위)을 지운다. 그대로면 d, 다 지워지면 None."""
    total = kept = 0.0
    pieces = []
    for sp in subpaths(d):
        if len(sp) < 2:
            continue
        ln = LineString(sp)
        total += ln.length
        part = ln.intersection(inner)
        kept += part.length
        for g in getattr(part, 'geoms', [part]):
            if isinstance(g, LineString) and g.length >= MIN_LEN:
                pieces.append(list(g.simplify(SIMPLIFY).coords))
    if total == 0 or kept >= total - 1e-3:
        return d
    return ' '.join(_line_d(p) for p in pieces) if pieces else None


HORN_MIN = 0.3     # 이보다 넓게 솟은 것만 자른다(옷 면 넓이)


def fix_horn(ic):
    """원숄더처럼 비스듬한 목 띠(tops) 끝 바깥으로 옷 면이 띠보다 위로 솟은 '뿔'을 잘라 낸 새 사전(없으면 그대로)."""
    shapes = ic.get('shapes', [])
    if len(shapes) != 1:
        return ic
    G = to_poly(shapes[0]).buffer(0)
    cut = None
    for d in ic.get('tops', []):
        P = to_poly(d).buffer(0)
        if P.is_empty or not hasattr(P, 'exterior'):
            continue
        x0, y0, x1, y1 = P.bounds
        if x1 - x0 < 18 or y1 - y0 < 7:
            continue
        pts = list(P.exterior.coords)
        for side in (-1, 1):
            ex = x0 if side < 0 else x1
            ty = min(p[1] for p in pts if abs(p[0] - ex) < 1.0)
            area = box(-20, -20, ex + 0.8, ty) if side < 0 else box(ex - 0.8, -20, 90, ty)
            if G.intersection(area).area > HORN_MIN:
                cut = area if cut is None else cut.union(area)
                near = box(ex - 3, ty - 3, ex + 2.5, ty + 2.5) if side < 0 else box(ex - 2.5, ty - 3, ex + 3, ty + 2.5)
                body = G.difference(area).buffer(0)
                rounded = body.buffer(-0.5, join_style=1).buffer(0.5, join_style=1)
                G = body.difference(near).union(rounded.intersection(near)).buffer(0)
    if cut is None:
        return ic
    parts = [g for g in getattr(G, 'geoms', [G]) if g.area > 0.5]
    out = dict(ic)
    out['shapes'] = [poly_to_d(g) for g in sorted(parts, key=lambda g: -g.area)]
    return out


RIB_MAX = 5.0      # 이보다 짧은 선만 '목 띠 골지 줄'로 본다
RIB_TOP = 28.0     # 목 띠 근처(이 높이보다 위)
RIB_TURN = 0.5     # 원래 그림보다 이만큼(라디안) 넘게 돌아간 줄만 고친다


def _pts(d):
    return [p for sp in subpaths(d) for p in sp]


def _angle(ln):
    (x0, y0), (x1, y1) = ln.coords[0], ln.coords[-1]
    return math.atan2(y1 - y0, x1 - x0)


def restore_ribs(ic, orig):
    """목 띠의 짧은 골지 줄이 원래 그림(orig, 같은 순서의 details)보다 크게 돌아갔으면 원래 방향 · 길이로 그 자리에 다시 긋는다."""
    if not orig or not orig.get('details') or len(orig['details']) != len(ic.get('details', [])):
        return ic
    out = None
    for i, (da, db) in enumerate(zip(orig['details'], ic['details'])):
        pa, pb = _pts(da), _pts(db)
        if len(pa) < 2 or len(pb) < 2:
            continue
        la, lb = LineString(pa), LineString(pb)
        if not 1.0 <= la.length <= RIB_MAX or max(p[1] for p in pa) > RIB_TOP:
            continue
        turn = abs((_angle(la) - _angle(lb) + math.pi) % (2 * math.pi) - math.pi)
        if min(turn, math.pi - turn) <= RIB_TURN:
            continue
        ca, cb = la.interpolate(0.5, normalized=True), lb.interpolate(0.5, normalized=True)
        if out is None:
            out = dict(ic, details=list(ic['details']))
        out['details'][i] = _line_d([(x - ca.x + cb.x, y - ca.y + cb.y) for x, y in pa])
    return out or ic


SLIVER_W = 0.4     # 이 반지름으로 열어서(깎았다 다시 불림) 없어지는 = 폭 0.8보다 가는 조각
SLIVER_LEN = 2.5   # 그중 이보다 긴 것만
SLIVER_Y = 30.0    # 이 높이보다 아래에 있는 것만(위쪽 끈은 남김)


def drop_slivers(ic):
    """옷 면 아래쪽에 남은 가늘고 긴 조각을 뗀 새 사전(없으면 그대로)."""
    changed = False
    shapes = []
    for d in ic.get('shapes', []):
        G = to_poly(d).buffer(0)
        opened = G.buffer(-SLIVER_W, join_style=1).buffer(SLIVER_W, join_style=1)
        thin = G.difference(opened.buffer(0.02))
        drop = [g for g in getattr(thin, 'geoms', [thin]) if not g.is_empty and g.area > 0.2 and g.bounds[1] > SLIVER_Y
                and max(g.bounds[2] - g.bounds[0], g.bounds[3] - g.bounds[1]) > SLIVER_LEN]
        if not drop:
            shapes.append(d)
            continue
        G = G.difference(unary_union(drop).buffer(0.05)).buffer(0)
        parts = [g for g in getattr(G, 'geoms', [G]) if g.area > 0.5]
        shapes += [poly_to_d(g) for g in sorted(parts, key=lambda g: -g.area)]
        changed = True
    return dict(ic, shapes=shapes) if changed else ic


def tidy(ic, orig=None):
    """그림 하나(같은 좌표의 층 사전)의 뿔(원숄더)을 자르고, 돌아간 목 띠 골지 줄을 바로잡고(orig = 원래 시안 그림),
    재봉선 · 디테일 선을 정리한 새 사전."""
    ic = restore_ribs(drop_slivers(fix_horn(ic)), orig)
    faces = list(ic.get('shapes', [])) + list(ic.get('tops', []))
    if not faces or not any(ic.get(k) for k in LAYERS):
        return ic
    G = unary_union([to_poly(d) for d in faces]).buffer(0)
    inner = G.buffer(-INSET)
    out = dict(ic)
    for k in LAYERS:
        if ic.get(k):
            out[k] = [q for q in (clip_line(d, inner) for d in ic[k]) if q]
    return out
