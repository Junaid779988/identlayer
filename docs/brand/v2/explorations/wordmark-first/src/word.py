"""Sets the word. Spacing is in font units, set by eye at 40 px and 200 px."""
from glyphs import GLYPHS, P
from geom import U, rect, moved

# left and right sidebearings
SB = dict(i=(38, 38), d=(24, 38), e=(24, 21), n=(38, 35), t=(11, 24), l=(38, 38),
          a=(16, 37), y=(6, 5), r=(38, 3))

def layout(text='identlayer', sb=SB):
    """[(letter, glyph path, x of its left ink edge, width)], and the total advance."""
    x, out = 0, []
    for ch in text:
        g, w = GLYPHS[ch]()
        x += sb[ch][0]
        out.append((ch, g, x, w))
        x += w + sb[ch][1]
    return out, x

JOIN_FROM = 70   # the bar starts inside the t's crossbar, 70 units from its left end

def word(text='identlayer', sb=SB, ligature=True):
    items, x = layout(text, sb)
    pos = [it[2] for it in items]
    out = U(*[moved(g, gx) for _, g, gx, _ in items])
    if ligature:
        # The one join: the crossbar of the t runs on into the l, where "ident" meets "layer".
        k = text.index('tl')
        out = U(out, rect(pos[k] + JOIN_FROM, P['XH'] - P['H'], pos[k + 1] + 6, P['XH']))
    return out, x
