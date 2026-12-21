"""Cut the site's two JetBrains Mono files from the official release.

The full variable font is about 110 KB per style, and even its latin subset
spends more than half its bytes on coding ligatures the site does not set. This
keeps only what the pages draw:

  - weights 400 to 800, the range the stylesheets use
  - latin, punctuation, arrows, and the box-drawing and tick marks that
    directory trees and terminal output are made of
  - no ligatures, so `--flag` and `->` stay the characters that were typed
  - the round 6 and 9 (the font's cv18 alternates) as the default digits, which
    keeps them apart from 0 in the small dates

Run it only to change that selection; the output is committed.

  python3 -m venv .tmp/fonts && .tmp/fonts/bin/pip install 'fonttools[woff]'
  .tmp/fonts/bin/python apps/web/scripts/build-fonts.py <fonts/variable dir of the release>

Release used: https://github.com/JetBrains/JetBrainsMono/releases/tag/v2.304
"""

import sys
import tempfile
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "fonts"
STYLES = {
    "JetBrainsMono[wght].ttf": "jetbrains-mono.woff2",
    "JetBrainsMono-Italic[wght].ttf": "jetbrains-mono-italic.woff2",
}
WEIGHTS = (400, 800)
ALTERNATES = "cv18"
# Keep in step with `unicode-range` in src/styles/fonts.css.
UNICODES = (
    "20-7E,A0-FF,131,152-153,2C6,2DA,2DC,2010-2015,2018-201E,2020-2022,2026,2030,"
    "2032-2033,2039-203A,20AC,2122,2190-2193,2196-2199,2212,2260,2264-2265,2500,2502,"
    "250C,2510,2514,2518,251C,2524,252C,2534,253C,2713,2717"
)


def use_alternates(font, tag):
    """Point the character map at a feature's alternates, making them the default."""
    gsub = font["GSUB"].table
    swaps = {}
    for record in gsub.FeatureList.FeatureRecord:
        if record.FeatureTag != tag:
            continue
        for index in record.Feature.LookupListIndex:
            for table in gsub.LookupList.Lookup[index].SubTable:
                swaps.update(getattr(table, "ExtSubTable", table).mapping)
    if not swaps:
        raise SystemExit(f"{tag} not found in this release")
    for table in font["cmap"].tables:
        for code, name in table.cmap.items():
            table.cmap[code] = swaps.get(name, name)


def build(source, target):
    font = instantiateVariableFont(TTFont(source), {"wght": WEIGHTS})
    use_alternates(font, ALTERNATES)
    # The subsetter wants a font it read itself, not one edited in memory.
    with tempfile.NamedTemporaryFile(suffix=".ttf") as cut:
        font.save(cut.name)
        font = TTFont(cut.name, lazy=False)
        options = subset.Options()
        options.layout_features = ["ccmp", "locl"]
        options.hinting = False
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=subset.parse_unicodes(UNICODES))
        subsetter.subset(font)
        font.flavor = "woff2"
        font.save(target)
    print(f"{target.name}: {target.stat().st_size:,} bytes, {len(font.getGlyphOrder())} glyphs")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, output in STYLES.items():
        build(Path(sys.argv[1]) / name, OUT / output)
