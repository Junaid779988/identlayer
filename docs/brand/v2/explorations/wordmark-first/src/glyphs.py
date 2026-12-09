"""The nine letters of identlayer, drawn from a handful of numbers.
Each glyph is drawn with its leftmost ink at x = 0."""
from geom import rect, poly, sell, circle, U, D, I, moved

# Every vertical metric and every stem is a whole number of 8-unit steps,
# so the drawing lands on whole pixels at 1/8 scale (the 180 px icon) and 3/8 scale (512 px).
P = dict(
    XH=520,      # x-height, 65 steps
    ASC=736,     # ascender: d, l, and the top of the dot of the i, 92 steps
    TT=648,      # top of t, 81 steps
    DESC=-208,   # descender of y, 26 steps
    O=12,        # overshoot of round forms
    S=112,       # vertical stem, 14 steps
    H=96,        # horizontal stroke (bowls, arches, bars), 12 steps
    K=0.62,      # bowl squareness (0.5523 = circle)
)

def g_i(p=P):
    """Stem plus a square dot one stem wide. The dot's top sits on the ascender line,
    level with the tops of d and l."""
    S, XH, ASC = p['S'], p['XH'], p['ASC']
    return U(rect(0, 0, S, XH), rect(0, ASC - S, S, ASC)), S

def g_l(p=P):
    return rect(0, 0, p['S'], p['ASC']), p['S']

def bowl(x0, x1, p=P, y0=None, y1=None, k=None):
    """A closed oval ring between x0 and x1 at x-height."""
    S, H, O, XH = p['S'], p['H'], p['O'], p['XH']
    y0 = -O if y0 is None else y0
    y1 = XH + O if y1 is None else y1
    k = p['K'] if k is None else k
    outer = sell(x0, y0, x1, y1, k=k)
    inner = sell(x0 + S, y0 + H, x1 - S, y1 - H, k=k + 0.02)
    return outer, inner

def g_d(p=P, W=504):
    S, H, O, XH, ASC = p['S'], p['H'], p['O'], p['XH'], p['ASC']
    outer = sell(0, -O, W - S * 0.55, XH + O, k=p['K'])
    inner = sell(S * 0.98, -O + H, W - S + 2, XH + O - H, k=p['K'] + 0.03)
    stem = rect(W - S, 0, W, ASC)
    g = D(U(outer, stem), inner)
    return g, W

def g_e(p=P, W=496):
    S, H, O, XH = p['S'], p['H'], p['O'], p['XH']
    outer = sell(0, -O, W, XH + O, k=p['K'])
    inner = sell(S, -O + H, W - S * 0.96, XH + O - H, k=p['K'] + 0.02)
    ring = D(outer, inner)
    bar_y0 = 252
    bar = I(outer, rect(0, bar_y0, W, bar_y0 + H * 0.92))
    g = U(ring, bar)
    # aperture: open the right side between the bar and a flat terminal
    term_y = 150
    g = D(g, rect(W * 0.52, term_y, W + 10, bar_y0))
    return g, W

def arch(x0, x1, p=P, top=None, k=None, join=0.45):
    """n-style arch: outer top half plus right leg, counter cut out.
    join: how far into the left stem the outer curve starts (in stems)."""
    S, H, O, XH = p['S'], p['H'], p['O'], p['XH']
    top = XH + O if top is None else top
    k = p['K'] if k is None else k
    h = 2 * (x1 - x0) * 0.62           # height of the oval the arch is cut from
    oy0 = top - h
    cy = top - h / 2
    outer = sell(x0 + S * join, oy0, x1, top, k=k)
    outer = I(outer, rect(x0 - 1, cy, x1 + 1, top + 1))
    leg = rect(x1 - S, 0, x1, cy + 1)
    inner = sell(x0 + S, oy0 + H, x1 - S, top - H, k=k + 0.03)
    inner = U(I(inner, rect(x0, cy, x1, top)), rect(x0 + S, -50, x1 - S, cy + 1))
    return U(outer, leg), inner, cy

def g_n(p=P, W=464):
    S, XH = p['S'], p['XH']
    a, inner, _ = arch(0, W, p)
    stem = rect(0, 0, S, XH)
    g = D(U(stem, a), inner)
    return g, W

def g_r(p=P, W=288):
    S, XH = p['S'], p['XH']
    a, inner, cy = arch(0, 424, p, join=0.45)
    g = D(U(rect(0, 0, S, XH), I(a, rect(0, cy, W, 2000))), inner)
    return g, W

def g_t(p=P):
    S, H, O, XH, TT = p['S'], p['H'], p['O'], p['XH'], p['TT']
    L = 78                      # crossbar to the left of the stem
    R = 140                     # crossbar to the right of the stem
    x0 = L                      # stem left edge
    bar_end = x0 + S + R
    bar = rect(0, XH - H, bar_end, XH)
    # foot: lower-left quarter of an oval ring, then a short straight run to a vertical cut
    rx, ry = 172, 168
    oy0 = -O
    outer = sell(x0, oy0, x0 + 2 * rx, oy0 + 2 * ry, k=p['K'])
    inner = sell(x0 + S, oy0 + H, x0 + 2 * rx - S, oy0 + 2 * ry - H, k=p['K'] + 0.03)
    cx, cy = x0 + rx, oy0 + ry
    foot = I(D(outer, inner), rect(x0 - 1, oy0 - 1, cx + 1, cy + 1))
    run_end = x0 + S + 96
    run = rect(cx, oy0, run_end, oy0 + H)
    stem = rect(x0, cy, x0 + S, TT)
    g = U(stem, bar, foot, run)
    return g, bar_end

def g_a(p=P, W=456):
    S, H, O, XH = p['S'], p['H'], p['O'], p['XH']
    # top arch with flat terminal on the left
    outer = sell(10, XH - 2 * 250 * 0.86, W, XH + O, k=p['K'])
    inner = sell(10 + S * 0.94, XH - 2 * 250 * 0.86 + H, W - S, XH + O - H, k=p['K'] + 0.03)
    cy = XH + O - 250 * 0.86
    top = I(D(outer, inner), rect(0, cy, W + 1, XH + 50))
    top = D(top, rect(0, cy, W / 2, 392))      # flat terminal
    stem = rect(W - S, 0, W, cy + 1)
    # lower bowl
    by1 = 318
    bo = sell(0, -O, W - S * 0.55, by1, k=p['K'])
    bi = sell(S * 0.96, -O + H, W - S + 2, by1 - H * 0.92, k=p['K'] + 0.04)
    bowl_ = D(bo, bi)
    bowl_ = D(bowl_, rect(W - S, -100, W + 50, 1000))
    g = U(top, stem, bowl_)
    g = D(g, bi)
    return g, W

def g_y(p=P, W=500):
    S, XH, DESC = p['S'], p['XH'], p['DESC']
    w = S * 1.06                  # horizontal width of a diagonal (reads as S)
    vx = W * 0.5                  # x of the vertex on the baseline (centre of the stroke join)
    # right arm: from top right down through the vertex to the descender, straight
    top_r = (W - w, XH)
    slope = (vx + w * 0.5 - (W - w * 0.5)) / (0 - XH)  # dx per dy along the centre line
    def at(y, xc):
        return xc + slope * (y - XH)
    cxr = W - w / 2
    r_pts = [(at(XH, cxr) - w / 2, XH), (at(XH, cxr) + w / 2, XH),
             (at(DESC, cxr) + w / 2, DESC), (at(DESC, cxr) - w / 2, DESC)]
    right = poly(r_pts)
    # left arm: mirror slope, from top left to the vertex
    cxl = w / 2
    sl = -(at(60, cxr) - cxl) / (60 - XH)
    def atl(y):
        return cxl + sl * (XH - y)
    lw = w * 0.97
    left = poly([(atl(XH) - lw / 2, XH), (atl(XH) + lw / 2, XH),
                 (atl(-120) + lw / 2, -120), (atl(-120) - lw / 2, -120)])
    # clip the left arm to the right arm's outer edge
    (ax, ay), (bx, by) = r_pts[1], r_pts[2]
    half = poly([(-500, 2000), (ax + (bx - ax) * (2000 - ay) / (by - ay), 2000),
                 (ax + (bx - ax) * (-2000 - ay) / (by - ay), -2000), (-500, -2000)])
    left = I(left, half)
    g = U(right, left)
    return g, W

GLYPHS = dict(i=g_i, d=g_d, e=g_e, n=g_n, t=g_t, l=g_l, a=g_a, y=g_y, r=g_r)
