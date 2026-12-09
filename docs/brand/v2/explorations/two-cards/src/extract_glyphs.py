"""Extract outlines for the wordmark from Inter Display (SIL OFL 1.1).

Run with fontTools on the path (it is not a repo dependency):
  PYTHONPATH=<scratch>/pylib python3 extract_glyphs.py <font.otf> <weight-name> > glyphs-<weight>.json
Writes font-unit outlines (y up) for the letters of "identlayer".
"""
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.boundsPen import BoundsPen

font = TTFont(sys.argv[1])
gs = font.getGlyphSet()
cmap = font.getBestCmap()
os2 = font['OS/2']
out = {"unitsPerEm": font['head'].unitsPerEm, "xHeight": os2.sxHeight, "capHeight": os2.sCapHeight,
       "ascender": font['hhea'].ascent, "descender": font['hhea'].descent, "glyphs": {}}
for ch in "identlayr":
    name = cmap[ord(ch)]
    g = gs[name]
    rec = DecomposingRecordingPen(gs); g.draw(rec)
    # split into contours
    contours, cur = [], []
    for op, args in rec.value:
        cur.append((op, args))
        if op in ("closePath", "endPath"):
            contours.append(cur); cur = []
    cs = []
    for c in contours:
        sp = SVGPathPen(gs); bp = BoundsPen(gs)
        for op, args in c:
            getattr(sp, op)(*args); getattr(bp, op)(*args)
        cs.append({"d": sp.getCommands(), "bounds": bp.bounds})
    out["glyphs"][ch] = {"name": name, "advance": g.width, "contours": cs}
json.dump(out, sys.stdout, indent=1)
