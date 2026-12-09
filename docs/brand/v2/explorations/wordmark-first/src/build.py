"""Builds every file in this folder from glyphs.py and word.py.
Run: <python with skia-pathops> src/build.py  (then node src/sheet.mjs for the PNGs)"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.dirname(HERE)
from glyphs import GLYPHS, P
from word import word, layout
from geom import U, D, rect, sell, moved, svg_d, Path

INK, COBALT, WHITE = '#15203a', '#2e48d6', '#ffffff'

def write(name, s):
    open(os.path.join(OUT, name), 'w').write(s + '\n')

def svg(vb_w, vb_h, body, title='identlayer', extra=''):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb_w:g} {vb_h:g}" '
            f'role="img" aria-label="{title}">{extra}{body}</svg>')

# ---------- wordmark ----------
W, _ = word()
x0, y0, x1, y1 = W.bounds          # y up
TOP, BOT = P['ASC'], P['DESC']      # box runs from ascender to descender
WW = x1 - x0
WH = TOP - BOT
wd = svg_d(W, dx=-x0, flip_h=TOP, nd=1)
for name, fill in [('wordmark.svg', INK), ('wordmark-white.svg', WHITE), ('wordmark-cobalt.svg', COBALT)]:
    write(name, svg(round(WW, 1), WH, f'<path fill="{fill}" d="{wd}"/>'))

# ---------- mark: "id", the first two letters of the word ----------
GAP = 64                           # i to d, 8 steps
i_, iw = GLYPHS['i']()
d_, dw = GLYPHS['d']()
M = U(i_, moved(d_, iw + GAP))     # 680 wide, 736 tall (+12 overshoot below)
MW = iw + GAP + dw
assert MW == 680

def mark_d(scale, dx, base_y, nd=2):
    """Mark path data at a scale, its left edge at dx and its baseline at screen y base_y."""
    return svg_d(M.transform(scale, 0, 0, -scale, dx, base_y), nd=nd)

# vector mark on a 1440 square (8 units = 1 px at 180)
def mark_svg(fill, bg=None, side=1440, radius=None):
    dx = 376
    base = 1088
    body = ''
    if bg:
        r = f' rx="{radius}"' if radius else ''
        body += f'<rect width="{side}" height="{side}"{r} fill="{bg}"/>'
    body += f'<path fill="{fill}" d="{mark_d(1, dx, base)}"/>'
    return svg(side, side, body, 'identlayer')
write('mark.svg', mark_svg(INK))
write('mark-white.svg', mark_svg(WHITE))
write('mark-cobalt.svg', mark_svg(COBALT))
write('mark-tile.svg', mark_svg(WHITE, COBALT, radius=324))

# app icons, drawn at their pixel size so stems land on whole pixels
def icon(size, scale, dx, base):
    body = f'<rect width="{size}" height="{size}" fill="{COBALT}"/><path fill="{WHITE}" d="{mark_d(scale, dx, base)}"/>'
    return svg(size, size, body)
write('app-icon-180.svg', icon(180, 1 / 8, 47, 136))      # stem 14 px, x-height 65 px
write('app-icon-512.svg', icon(512, 3 / 8, 128, 394))     # stem 42 px, x-height 195 px

# ---------- small drawings on the pixel grid ----------
def rrect(x0, y0, x1, y1, r_tl=0, r_tr=0, r_br=0, r_bl=0, k=0.55):
    """Rounded rectangle in screen space (y down), returned y-up (negated)."""
    p = Path()
    pts = []
    p.moveTo(x0 + r_tl, -y0)
    p.lineTo(x1 - r_tr, -y0)
    if r_tr: p.cubicTo(x1 - r_tr * (1 - k), -y0, x1, -(y0 + r_tr * (1 - k)), x1, -(y0 + r_tr))
    p.lineTo(x1, -(y1 - r_br))
    if r_br: p.cubicTo(x1, -(y1 - r_br * (1 - k)), x1 - r_br * (1 - k), -y1, x1 - r_br, -y1)
    p.lineTo(x0 + r_bl, -y1)
    if r_bl: p.cubicTo(x0 + r_bl * (1 - k), -y1, x0, -(y1 - r_bl * (1 - k)), x0, -(y1 - r_bl))
    p.lineTo(x0, -(y0 + r_tl))
    if r_tl: p.cubicTo(x0, -(y0 + r_tl * (1 - k)), x0 + r_tl * (1 - k), -y0, x0 + r_tl, -y0)
    p.close()
    return p

def small(px):
    """Drawn by hand for the pixel grid, screen coordinates (y down).
    Every straight edge sits on a whole pixel; the bowl of the d is a rectangle with
    rounded corners on its open side, so its left wall is a crisp column of pixels."""
    R = lambda a, b, c, d: rrect(a, b, c, d)
    if px == 16:
        # ascender line y 2, x-height y 6, baseline y 14. Stems 2 px. Drawn as whole pixels:
        # the bowl's rounding is one pixel taken off each outer corner, so nothing is grey.
        bowl = D(R(6, 6, 12, 14), R(6, 6, 7, 7), R(6, 13, 7, 14), R(8, 8, 12, 12))
        return U(R(3, 6, 5, 14),                           # i stem
                 R(3, 2, 5, 4),                            # dot
                 R(12, 2, 14, 14),                         # d stem
                 bowl)
    # 32: ascender y 4, x-height y 11, baseline y 28. Stems 4 px, bowl walls 3 px.
    return U(R(5, 11, 9, 28),
             R(5, 4, 9, 8),
             R(23, 4, 27, 28),
             D(rrect(11, 11, 25, 28, r_tl=6.5, r_bl=6.5, r_tr=3, r_br=3),
               rrect(15, 14, 23, 25, r_tl=3.5, r_bl=3.5)))

for px in (16, 32):
    d = svg_d(small(px).transform(1, 0, 0, -1, 0, 0), nd=2)
    write(f'mark-{px}.svg', svg(px, px, f'<path fill="{INK}" d="{d}"/>'))
    write(f'mark-{px}-white.svg', svg(px, px, f'<path fill="{WHITE}" d="{d}"/>'))
# favicon: the 16 drawing, turns white in a dark colour scheme
d16 = svg_d(small(16).transform(1, 0, 0, -1, 0, 0), nd=2)
write('favicon.svg', svg(16, 16, f'<path d="{d16}"/>',
      extra=f'<style>path{{fill:{INK}}}@media (prefers-color-scheme:dark){{path{{fill:{WHITE}}}}}</style>'))

# ---------- lockup: tile + wordmark, for places where the icon already shows ----------
T = WH                               # tile side = full height of the word box
G = 272                              # tile to word
LW = T + G + WW
tile_scale = T / 1440
tile = (f'<rect width="{T}" height="{T}" rx="{T * 0.225:.1f}" fill="{COBALT}"/>'
        f'<path fill="{WHITE}" d="{svg_d(M.transform(tile_scale, 0, 0, -tile_scale, 376 * tile_scale, 1088 * tile_scale), nd=1)}"/>')
wd_l = svg_d(W, dx=-x0 + T + G, flip_h=TOP, nd=1)
write('lockup.svg', svg(round(LW, 1), T, tile + f'<path fill="{INK}" d="{wd_l}"/>'))
tile_w = tile.replace(f'fill="{COBALT}"', 'fill="#ffffff"').replace(f'<path fill="{WHITE}"', f'<path fill="{INK}"')
write('lockup-white.svg', svg(round(LW, 1), T, tile_w + f'<path fill="{WHITE}" d="{wd_l}"/>'))

# ---------- numbers for the notes ----------
print('wordmark box', round(WW, 1), 'x', WH, ' ink bounds', [round(v, 1) for v in W.bounds])
print('mark', M.bounds)

# ---------- construction drawing ----------
def construction():
    pad_l, pad_r, pad_t, pad_b = 40, 880, 90, 120
    vw, vh = WW + pad_l + pad_r, WH + pad_t + pad_b
    X = lambda x: x - x0 + pad_l
    Y = lambda y: TOP - y + pad_t
    lines = [(P['ASC'], 'ascender 736, top of d, l and the dot'), (P['TT'], 't 648'),
             (P['XH'], 'x-height 520'), (0, 'baseline 0'), (P['DESC'], 'descender -208')]
    g = []
    # the join, marked: the gap between the t's stem and the l, where the bar runs
    from word import layout
    items, _ = layout()
    t = next(it for it in items if it[0] == 't'); l = next(it for it in items if it[0] == 'l')
    t_stem_right = t[2] + 78 + P['S']
    cx = X((t_stem_right + l[2]) / 2); cy = Y(P['XH'] - P['H'] / 2)
    g.append(f'<circle cx="{cx:.0f}" cy="{cy:.0f}" r="132" fill="#dde5ff"/>')
    for y, label in lines:
        g.append(f'<line x1="0" x2="{vw - pad_r + 80:.0f}" y1="{Y(y):.0f}" y2="{Y(y):.0f}" stroke="#3b5bfd" stroke-width="3" opacity=".45"/>')
        g.append(f'<text x="{vw - pad_r + 120:.0f}" y="{Y(y) + 12:.0f}" font-family="Inter, sans-serif" font-size="34" fill="#2238b8">{label}</text>')
    g.append(f'<path fill="{INK}" d="{svg_d(W, dx=pad_l - x0, flip_h=TOP + pad_t, nd=1)}"/>')
    g.append(f'<text x="{cx:.0f}" y="{Y(P["DESC"]) + 80:.0f}" text-anchor="middle" font-family="Inter, sans-serif" font-size="34" fill="#2238b8">the one join: ident meets layer</text>')
    g.append(f'<line x1="{cx:.0f}" x2="{cx:.0f}" y1="{cy + 132:.0f}" y2="{Y(P["DESC"]) + 40:.0f}" stroke="#2238b8" stroke-width="3"/>')
    # stem and bar callouts on the i
    g.append(f'<text x="{X(38) + 56:.0f}" y="{Y(-60):.0f}" text-anchor="middle" font-family="Inter, sans-serif" font-size="34" fill="#2238b8">stem 112</text>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vw:.0f} {vh:.0f}">' + ''.join(g) + '</svg>'
write('construction.svg', construction())

def mark_grid():
    """The vector mark on its 1440 artboard with the 8-unit step lines that fall on pixels at 180."""
    side = 1440
    g = [f'<rect width="{side}" height="{side}" fill="#fff"/>']
    for v in range(0, side + 1, 80):
        g.append(f'<line x1="{v}" x2="{v}" y1="0" y2="{side}" stroke="#dde5ff" stroke-width="2"/>')
        g.append(f'<line y1="{v}" y2="{v}" x1="0" x2="{side}" stroke="#dde5ff" stroke-width="2"/>')
    for y, c in [(1088, 'baseline'), (1088 - 520, 'x-height'), (1088 - 736, 'ascender')]:
        g.append(f'<line x1="0" x2="{side}" y1="{y}" y2="{y}" stroke="#3b5bfd" stroke-width="4" opacity=".5"/>')
    g.append(f'<path fill="{INK}" fill-opacity=".92" d="{mark_d(1, 376, 1088)}"/>')
    return svg(side, side, ''.join(g))
write('mark-construction.svg', mark_grid())
