# Cuts the two typefaces of the interface out of their sources; called by tools/ui-fonts.mjs, run with python -I.
#   ui-fonts.py <job.json>   { faces: [{ from, to, family, slant }], text, reserve, limit }
# Every face gets: only the characters asked for, digits of one width, a line box centred on the Chinese characters, a
# dash that joins its neighbour, a note, and (slant) a lean of so many degrees drawn into the outlines. The outlines become
# TrueType ones, never further than one thousandth of the size from the original: a fifth smaller after compression.
import io, json, logging, math, sys
from fontTools import subset
from fontTools.misc.transform import Transform
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont, newTable

MIDDLE = 380  # height of the middle of a Chinese character, units
LINE = (1000, -240)  # ascent and descent around it
logging.disable(logging.WARNING)
DIGIT = 580  # width of every digit, units
HOSTS = {0x266A: 0x25CE}  # characters the source lacks: drawn here into the place of a sign nobody uses


def note(pen, weight):
    """An eighth note."""
    s = 62 + weight * 34
    def poly(*p):
        pen.moveTo(p[0])
        for q in p[1:]: pen.lineTo(q)
        pen.closePath()
    cx, cy, rx, ry, k = 372, 92, 168, 124, 0.5523
    pen.moveTo((cx + rx, cy)); pen.curveTo((cx + rx, cy + ry * k), (cx + rx * k, cy + ry), (cx, cy + ry)); pen.curveTo((cx - rx * k, cy + ry), (cx - rx, cy + ry * k), (cx - rx, cy))
    pen.curveTo((cx - rx, cy - ry * k), (cx - rx * k, cy - ry), (cx, cy - ry)); pen.curveTo((cx + rx * k, cy - ry), (cx + rx, cy - ry * k), (cx + rx, cy)); pen.closePath()
    right = cx + rx
    poly((right - s, cy), (right, cy), (right, 800), (right - s, 800))
    pen.moveTo((right - s, 800)); pen.lineTo((right - s, 560)); pen.curveTo((right + 40, 540), (right + 140, 490), (right + 190, 350))
    pen.curveTo((right + 250, 590), (right + 30, 640), (right, 800)); pen.closePath()


def cut(face, chars):
    font = TTFont(face['from'])
    for t in font['cmap'].tables:
        for new, host in HOSTS.items():
            if host in t.cmap and t.isUnicode(): t.cmap[new] = t.cmap.pop(host)
    o = subset.Options()
    o.layout_features = ['kern']; o.hinting = False; o.desubroutinize = True; o.name_IDs = [0, 1, 2, 4, 5, 6, 13, 14]; o.notdef_outline = True; o.legacy_kern = False
    s = subset.Subsetter(o); s.populate(unicodes=[ord(c) for c in chars]); s.subset(font)
    glyphs = font.getGlyphSet(); cmap = font.getBestCmap(); hmtx = font['hmtx']; order = font.getGlyphOrder()
    dash, song, digits = cmap.get(0x2014), cmap.get(0x266A), {cmap[c] for c in range(0x30, 0x3A)}
    heavy = 1 if face['weight'] >= 700 else 0
    lean = Transform(1, 0, math.tan(math.radians(face['slant'])), 1, -math.tan(math.radians(face['slant'])) * MIDDLE, 0)
    made = {}
    for name in order:
        width, _ = hmtx[name]; move = Transform()
        if name in digits: move = Transform(1, 0, 0, 1, (DIGIT - width) / 2, 0); width = DIGIT
        pen = TTGlyphPen(None); out = TransformPen(Cu2QuPen(pen, 1, reverse_direction=True), lean.transform(move))
        if name == song: note(out, heavy)
        elif name == dash:
            b = BoundsPen(glyphs); glyphs[name].draw(b); _, low, _, high = b.bounds
            out.moveTo((-6, low)); out.lineTo((width + 6, low)); out.lineTo((width + 6, high)); out.lineTo((-6, high)); out.closePath()
        else: glyphs[name].draw(out)
        made[name] = pen.glyph(); hmtx.metrics[name] = (width, 0)
    del font['CFF ']
    font.sfntVersion = '\0\1\0\0'
    font['loca'] = newTable('loca'); glyf = font['glyf'] = newTable('glyf'); glyf.glyphOrder = order; glyf.glyphs = made
    for name, g in made.items(): g.recalcBounds(glyf); hmtx.metrics[name] = (hmtx.metrics[name][0], getattr(g, 'xMin', 0))
    most = font['maxp']; most.tableVersion = 0x00010000
    for k in ('maxTwilightPoints', 'maxStorage', 'maxFunctionDefs', 'maxInstructionDefs', 'maxStackElements', 'maxSizeOfInstructions', 'maxComponentElements', 'maxPoints', 'maxContours', 'maxCompositePoints', 'maxCompositeContours', 'maxComponentDepth'): setattr(most, k, 0)
    most.maxZones = 1
    font['post'].formatType = 3
    gasp = font['gasp'] = newTable('gasp'); gasp.version = 1; gasp.gaspRange = {0xFFFF: 0x000F}
    font['hhea'].ascent, font['hhea'].descent, font['hhea'].lineGap = *LINE, 0
    os2 = font['OS/2']; os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap, os2.usWinAscent, os2.usWinDescent = *LINE, 0, LINE[0], -LINE[1]
    os2.version = 4; os2.fsSelection |= 1 << 7
    os2.usWeightClass = face['weight']
    names = font['name']; said = names.getDebugName(0)
    for r in list(names.names):
        if r.nameID in (1, 2, 4, 6): names.removeNames(nameID=r.nameID)
    for i, v in {0: f'{said}. Subset and altered for this game under another name.', 1: face['family'], 2: 'Regular', 4: face['family'], 6: face['family'].replace(' ', '')}.items():
        names.removeNames(nameID=i); names.setName(v, i, 3, 1, 0x409)
    for t in ('vhea', 'vmtx', 'VORG', 'BASE', 'DSIG'):
        if t in font: del font[t]
    font['head'].modified = font['head'].created
    font.recalcTimestamp = False
    font.flavor = 'woff2'
    b = io.BytesIO(); font.save(b)
    return b.getvalue(), set(map(chr, font.getBestCmap()))


job = json.load(open(sys.argv[1], encoding='utf8'))
faces, text, reserve = job['faces'], job['text'], job['reserve']
# As many characters in reserve as the limit allows: new words then usually need no new fonts.
low, high, best = 0, len(reserve), None
size = lambda r: sum(len(d) for d, _ in r)
while True:
    n = high if best is None else (low + high + 1) // 2
    r = [cut(f, text + reserve[:n]) for f in faces]
    print(f'  {n} in reserve: {size(r) / 1024:.0f} KB', file=sys.stderr)
    if size(r) <= job['limit']: low, best = n, (n, r)
    else:
        high = n - 1
        best = best or (-1, None)
    if high - low <= 4: break
if best[1] is None or best[0] != low: best = (low, [cut(f, text + reserve[:low]) for f in faces])
n, r = best
if size(r) > job['limit']: sys.exit(f'{size(r) / 1024:.0f} KB is over the limit')
missing = sorted({c for c in text for _, have in r if c not in have})
if missing: sys.exit(f'not in the source fonts: {"".join(missing)}')
for f, (data, _) in zip(faces, r):
    with open(f['to'], 'wb') as h: h.write(data)
print(json.dumps({'sizes': [len(d) for d, _ in r], 'reserve': reserve[:n], 'have': ''.join(sorted(set.intersection(*[h for _, h in r])))}, ensure_ascii=False))
