"""Shape helpers for the identlayer wordmark. Units: 1000 per em, y up, baseline 0.
Run with a Python that has skia-pathops and fonttools (kept outside the repo)."""
import pathops
from pathops import Path, PathOp

def rect(x0, y0, x1, y1):
    p = Path()
    p.moveTo(x0, y0); p.lineTo(x1, y0); p.lineTo(x1, y1); p.lineTo(x0, y1); p.close()
    return p

def poly(pts):
    p = Path()
    p.moveTo(*pts[0])
    for q in pts[1:]:
        p.lineTo(*q)
    p.close()
    return p

def sell(x0, y0, x1, y1, k=0.58, kx=None, ky=None):
    """Superellipse-like oval in the box, four cubic arcs. k=0.5523 is a circle."""
    kx = k if kx is None else kx
    ky = k if ky is None else ky
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    rx, ry = (x1 - x0) / 2, (y1 - y0) / 2
    p = Path()
    p.moveTo(cx + rx, cy)
    p.cubicTo(cx + rx, cy + ky * ry, cx + kx * rx, cy + ry, cx, cy + ry)
    p.cubicTo(cx - kx * rx, cy + ry, cx - rx, cy + ky * ry, cx - rx, cy)
    p.cubicTo(cx - rx, cy - ky * ry, cx - kx * rx, cy - ry, cx, cy - ry)
    p.cubicTo(cx + kx * rx, cy - ry, cx + rx, cy - ky * ry, cx + rx, cy)
    p.close()
    return p

def circle(cx, cy, r):
    return sell(cx - r, cy - r, cx + r, cy + r, k=0.5523)

def U(*ps):
    out = ps[0]
    for p in ps[1:]:
        out = pathops.op(out, p, PathOp.UNION)
    return out

def D(a, *bs):
    for b in bs:
        a = pathops.op(a, b, PathOp.DIFFERENCE)
    return a

def I(a, b):
    return pathops.op(a, b, PathOp.INTERSECTION)

def moved(p, dx, dy=0):
    return p.transform(1, 0, 0, 1, dx, dy)

def scaled(p, s, dx=0, dy=0):
    return p.transform(s, 0, 0, s, dx, dy)

def bounds(p):
    return p.bounds

def svg_d(p, scale=1.0, dx=0.0, dy=0.0, flip_h=None, nd=2):
    """SVG path data. flip_h: if given, y' = flip_h - y (font to screen)."""
    q = Path(); q.addPath(p)
    q = pathops.simplify(q, clockwise=False)
    out = []
    f = lambda v: (('%.' + str(nd) + 'f') % v).rstrip('0').rstrip('.') if nd else str(int(round(v)))
    def T(x, y):
        X = x * scale + dx
        Y = (flip_h - y) * scale + dy if flip_h is not None else y * scale + dy
        return f(X) + ' ' + f(Y)
    for verb, pts in q.segments:
        if verb == 'moveTo':
            out.append('M' + T(*pts[0]))
        elif verb == 'lineTo':
            out.append('L' + T(*pts[0]))
        elif verb == 'curveTo':
            out.append('C' + ' '.join(T(*pt) for pt in pts))
        elif verb == 'qCurveTo':
            out.append('Q' + ' '.join(T(*pt) for pt in pts))
        elif verb == 'closePath':
            out.append('Z')
        elif verb == 'endPath':
            pass
    return ''.join(out)
