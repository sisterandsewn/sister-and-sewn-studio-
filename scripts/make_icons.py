# Run: python3 scripts/make_icons.py public <folder for previews>. Needs fonttools, brotli, cairosvg and Cormorant Garamond (variable roman, italic 500) and Jost 400 TTFs in /tmp/fonts.
# Builds the Studio monogram as plain SVG paths (no font needed to view it), then renders the PNG icons.
import sys, cairosvg
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

ESP, CREAM, GOLD = '#2A211C', '#FAF4E8', '#B89A6A'
roman = instancer.instantiateVariableFont(TTFont('/tmp/fonts/CG.ttf'), {'wght': 500})
italic = TTFont('/tmp/fonts/CormorantGaramond-italic-500.ttf')
jost = TTFont('/tmp/fonts/Jost-normal-400.ttf')

def glyph(font, ch):
    return font.getBestCmap()[ord(ch)]

def run(parts, size, cx, baseline, gap=0.0):
    """parts: list of (font, char, fill, scale, dy). Returns svg <path>s centred on cx."""
    items, x = [], 0.0
    for font, ch, fill, sc, dy in parts:
        upm = font['head'].unitsPerEm
        s = size * sc / upm
        g = glyph(font, ch)
        gs = font.getGlyphSet()
        bp = BoundsPen(gs); gs[g].draw(bp)
        items.append((font, g, fill, s, dy, x))
        x += font['hmtx'][g][0] * s + gap * size
    width = x - gap * size
    out = []
    for font, g, fill, s, dy, gx in items:
        gs = font.getGlyphSet()
        pen = SVGPathPen(gs)
        tp = TransformPen(pen, (s, 0, 0, -s, cx - width / 2 + gx, baseline + dy))
        gs[g].draw(tp)
        out.append(f'<path fill="{fill}" d="{pen.getCommands()}"/>')
    return '\n'.join(out)

def spaced(font, text, size, cx, baseline, track, fill):
    upm = font['head'].unitsPerEm; s = size / upm; gs = font.getGlyphSet()
    adv = [font['hmtx'][glyph(font, c)][0] * s if c != ' ' else size * .3 for c in text]
    width = sum(adv) + track * size * (len(text) - 1)
    x, out = cx - width / 2, []
    for c, a in zip(text, adv):
        if c != ' ':
            pen = SVGPathPen(gs); gs[glyph(font, c)].draw(TransformPen(pen, (s, 0, 0, -s, x, baseline)))
            out.append(f'<path fill="{fill}" d="{pen.getCommands()}"/>')
        x += a + track * size
    return '\n'.join(out), width

def mono(scale=1.0, cy=0):
    size = 232 * scale
    return run([(roman, 'S', CREAM, 1, 0), (italic, '&', GOLD, .74, -4 * scale), (roman, 'S', CREAM, 1, 0)], size, 256, 300 * scale + (256 - 256 * scale) + cy, gap=.015)

def icon(maskable=False):
    if maskable:
        body = mono(.74, -6)
        rule = f'<rect x="231" y="{256+64}" width="50" height="2" fill="{GOLD}"/>'
        frame = ''
    else:
        body = mono(1, -4)
        rule = f'<rect x="222" y="350" width="68" height="2.5" fill="{GOLD}"/>'
        frame = f'<rect x="34" y="34" width="444" height="444" fill="none" stroke="{GOLD}" stroke-width="2.5" opacity=".85"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="{ESP}"/>{frame}{body}{rule}</svg>'

def wordmark(bg, name_fill, line_fill, w=1200, h=420):
    cx = w / 2
    name, nw = spaced(roman, 'SISTER & SEWN', 92, cx, 205, .26, name_fill)
    studio, sw = spaced(jost, 'STUDIO', 30, cx, 290, .42, line_fill)
    rules = f'<rect x="{cx - sw/2 - 90}" y="279" width="64" height="2" fill="{line_fill}" opacity=".75"/><rect x="{cx + sw/2 + 26}" y="279" width="64" height="2" fill="{line_fill}" opacity=".75"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><rect width="{w}" height="{h}" fill="{bg}"/>{name}{studio}{rules}</svg>'

pub, out = sys.argv[1], sys.argv[2]
svg = icon(); msvg = icon(True)
open(f'{pub}/icon.svg', 'w').write(svg)
for n, s in [('apple-touch-icon.png', 180), ('icon-192.png', 192), ('icon-512.png', 512)]:
    cairosvg.svg2png(bytestring=svg.encode(), write_to=f'{pub}/{n}', output_width=s, output_height=s)
cairosvg.svg2png(bytestring=msvg.encode(), write_to=f'{pub}/icon-maskable-512.png', output_width=512, output_height=512)
cairosvg.svg2png(bytestring=svg.encode(), write_to=f'{out}/studio-app-icon.png', output_width=1024, output_height=1024)
cairosvg.svg2png(bytestring=wordmark(ESP, CREAM, GOLD).encode(), write_to=f'{out}/studio-wordmark-espresso.png')
cairosvg.svg2png(bytestring=wordmark('#F6F0E5', ESP, '#7A5F38').encode(), write_to=f'{out}/studio-wordmark-linen.png')
print('done')
