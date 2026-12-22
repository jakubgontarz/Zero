"""Generuje src/fonts/LatinModernMath-Italic.otf: z Latin Modern Math bierze kursywę matematyczną (Unicode 1D434…, 1D6E2…)
i przypisuje ją zwykłym literom łacińskim i greckim, żeby zmienne były kursywą „wzorową” bez pochylania pisma.
Użycie: python3 tools/gen-math-italic-font.py (wymaga fonttools)."""
from fontTools.ttLib import TTFont
from fontTools import subset

SRC = 'src/fonts/LatinModernMath.otf'
OUT = 'src/fonts/LatinModernMath-Italic.otf'
f = TTFont(SRC)
cmap = f.getBestCmap()
remap = {}
for i in range(26):
    remap[0x41 + i] = 0x1D434 + i
    remap[0x61 + i] = 0x1D44E + i
remap[0x68] = 0x210E  # h
for i in range(25):  # Α…Ω (bez 03A2)
    if 0x391 + i != 0x3A2:
        remap[0x391 + i] = 0x1D6E2 + i
for i in range(25):  # α…ω (z ς)
    remap[0x3B1 + i] = 0x1D6FC + i
remap = {k: v for k, v in remap.items() if v in cmap}
for t in f['cmap'].tables:
    if t.isUnicode():
        for k, v in remap.items():
            t.cmap[k] = cmap[v]
opts = subset.Options()
opts.layout_features = ['kern']
opts.drop_tables += ['MATH']
opts.name_IDs = ['*']
s = subset.Subsetter(opts)
s.populate(unicodes=list(remap))
s.subset(f)
f.save(OUT)
print('znaków:', len(remap))
