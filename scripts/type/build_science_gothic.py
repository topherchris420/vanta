"""Subset Science Gothic for the home page and measure it.

Input:  the `latin-standard` file (weight and width axes) from the npm package
        @fontsource-variable/science-gothic (SIL OFL 1.1).
Output: styles/fonts/science-gothic-latin.woff2
        lib/typeMetrics.json, for every printable ASCII character at each width
        the page sets a title in: its advance, and the empty space on either
        side of its ink, all in em. A headline can then be sized to its string
        on the server, stem to stem.

    pip install fonttools brotli
    python scripts/type/build_science_gothic.py path/to/science-gothic-latin-standard-normal.woff2
"""
import io
import json
import sys
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[2]
WEIGHT = 700
# 200 x the string lengths 1, 3/4, 3/5, 1/2, 3/8, and their mean.
WIDTHS = [75, 100, 120, 129, 150, 200]
TEXT = "".join(map(chr, range(32, 127))) + "\u00a0©·×–—‘’“”…∿←↑→↓↗↘"

source = TTFont(sys.argv[1])
options = Options()
options.flavor = "woff2"
options.layout_features = ["kern", "liga", "calt", "tnum", "lnum", "mark", "mkmk", "ccmp", "locl"]
subsetter = Subsetter(options)
subsetter.populate(text=TEXT)
subsetter.subset(source)
source = instantiateVariableFont(source, {"wght": (300, 800)})
source.flavor = "woff2"
out = ROOT / "styles/fonts/science-gothic-latin.woff2"
source.save(out)

buffer = io.BytesIO()
source.flavor = None
source.save(buffer)
advances = {}
bearings = {}
for width in WIDTHS:
    buffer.seek(0)
    cut = instantiateVariableFont(TTFont(buffer), {"wght": WEIGHT, "wdth": width})
    cmap, hmtx, glyf, em = cut.getBestCmap(), cut["hmtx"], cut["glyf"], cut["head"].unitsPerEm
    bearings[width] = {}
    for code in range(33, 127):
        if code in cmap:
            advance, left = hmtx[cmap[code]]
            shape = glyf[cmap[code]]
            shape.recalcBounds(glyf)
            bearings[width][chr(code)] = [round(shape.xMin / em, 4), round((advance - shape.xMax) / em, 4)]
    advances[width] = {
        chr(code): round(hmtx[cmap[code]][0] / em, 4) for code in range(32, 127) if code in cmap
    }
(ROOT / "lib/typeMetrics.json").write_text(
    json.dumps({"family": "Science Gothic", "weight": WEIGHT, "advances": advances, "bearings": bearings}, separators=(",", ":")) + "\n"
)
missing = [c for c in TEXT if ord(c) not in source.getBestCmap()]
print(out, out.stat().st_size, "bytes; missing", missing, [(a.axisTag, a.minValue, a.maxValue) for a in source["fvar"].axes])
