"""Compoe a arte final 1019x275 (PAX + complemento cursivo + subtitulo) a partir dos dois renders do gerador."""
import json, sys
import numpy as np
from PIL import Image

slug, comb_p, pax_p = sys.argv[1:4]
cfg = json.load(open("artifacts/padcom/src/lib/marca-categoria-config.json"))["padrao"]
B = "artifacts/padcom/src/assets/brand/"
sp, so, maxw = cfg["escalaPrefixo"], cfg["escalaComplemento"], cfg["larguraMaximaPx"]

comb = Image.open(comb_p).convert("RGBA")
pax_bb = Image.open(pax_p).convert("RGBA").getbbox()
wP = pax_bb[2] - pax_bb[0]
bb = comb.getbbox()
w = comb.crop(bb)
cut = wP + 2
a = np.array(w.getchannel("A")) > 40
# linha de base = parte de baixo do PAX (sem descendentes) dentro do recorte
base = int(np.nonzero(a[:, :wP].any(axis=1))[0].max()) + 1
gap0 = int(np.nonzero(a[:, cut:].any(axis=0))[0].min()) + (cut - wP)
P, O = w.crop((0, 0, cut, w.height)), w.crop((cut, 0, w.width, w.height))
f = 1.0
def esc(img, s): return img.resize((max(1, int(img.width * s)), max(1, int(img.height * s))), Image.LANCZOS)
Ps, Os = esc(P, sp), esc(O, so)
pbb, obb = Ps.getbbox(), Os.getbbox()
gap = int(gap0 * (sp + so) / 2)
totw = (pbb[2] - pbb[0]) + gap + (obb[2] - obb[0])
if totw > maxw:
    f = maxw / totw
    Ps, Os, gap = esc(Ps, f), esc(Os, f), int(gap * f)
    pbb, obb = Ps.getbbox(), Os.getbbox()
    totw = (pbb[2] - pbb[0]) + gap + (obb[2] - obb[0])
W, H = 1019, 275
x0 = (W - totw) // 2
bs, bo = int(base * sp * f), int(base * so * f)
asc = max(bs - pbb[1], bo - obb[1])
ybase = 195 // 2 + asc // 2 + 2
sub = Image.open(B + "paxmed-headline.png").convert("RGBA").crop((0, 200, W, H))
out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
out.alpha_composite(Ps, (x0 - pbb[0], ybase - bs))
out.alpha_composite(Os, (x0 + (pbb[2] - pbb[0]) + gap - obb[0], ybase - bo))
out.alpha_composite(sub, (0, 200))
out.save(B + f"marca-{slug}.png")
al = out.getchannel("A").point(lambda v: 255 if v > 128 else 0)
Image.merge("RGBA", [out.getchannel(i) for i in range(3)] + [al]).save(B + f"marca-{slug}-clean.png")
print(slug, "largura", totw, "reducao", round(f, 3))
