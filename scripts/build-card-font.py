"""Turns the two fonts used on link preview cards into src/generated/card-font.json.

Only needed if a font changes. The output is committed, so nothing else runs this.

    pip install fonttools brotli uharfbuzz
    python scripts/build-card-font.py public/fonts/instrument-sans.woff2 jetbrains-mono-latin-wght-normal.woff2
"""
import io, json, sys
import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

CHARACTERS = [chr(c) for c in [*range(0x20, 0x7F), *range(0xA1, 0x100)]] + list('–—‘’“”…')


def face(path, axes, kerning):
    font = instantiateVariableFont(TTFont(path), axes)
    names, glyphs = font.getBestCmap(), font.getGlyphSet()
    result = {'unitsPerEm': font['head'].unitsPerEm, 'glyphs': {}, 'kerning': {}}
    for character in CHARACTERS:
        if ord(character) in names:
            pen = SVGPathPen(glyphs, ntos=lambda n: str(round(n)))
            glyph = glyphs[names[ord(character)]]
            glyph.draw(pen)
            result['glyphs'][character] = [round(glyph.width), pen.getCommands()]
    if kerning:
        data = io.BytesIO()
        font.flavor = None
        font.save(data)
        shaper = hb.Font(hb.Face(data.getvalue()))
        ascii_only = [c for c in result['glyphs'] if c < '\x7f' or c in '–—‘’“”…']
        for left in ascii_only:
            for right in ascii_only:
                buffer = hb.Buffer()
                buffer.add_str(left + right)
                buffer.guess_segment_properties()
                hb.shape(shaper, buffer, {'liga': False})
                kern = sum(p.x_advance for p in buffer.glyph_positions) - result['glyphs'][left][0] - result['glyphs'][right][0]
                if abs(kern) > 2:
                    result['kerning'][left + right] = kern
    return result


sans, mono = sys.argv[1:]
fonts = {
    'display': face(sans, {'wght': 700, 'wdth': 75}, True),
    'text': face(sans, {'wght': 700, 'wdth': 100}, True),
    'mono': face(mono, {'wght': 400}, False),
}
# The wordmark is the only thing set in the text face.
fonts['text']['glyphs'] = {c: g for c, g in fonts['text']['glyphs'].items() if c in 'WTFaS'}
fonts['text']['kerning'] = {p: k for p, k in fonts['text']['kerning'].items() if set(p) <= set('WTFaS')}
with open('src/generated/card-font.json', 'w') as file:
    json.dump(fonts, file, ensure_ascii=False, separators=(',', ':'))
