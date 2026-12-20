"""Compoe a marca de uma categoria a partir de uma ARTE OFICIAL ja pronta (fornecida pelo Dr. Caio), no mesmo molde 1019x275
das demais (arte + subtitulo), sem redesenhar a arte. Uso: python3 scripts/marca-categoria/compor-oficial.py <slug> <arquivo.png>
A altura das letras PAX acompanha a das outras categorias; a largura respeita larguraMaximaPx do registro unico."""
import json, sys
import numpy as np
from PIL import Image

slug, origem = sys.argv[1:3]
cfg = json.load(open("artifacts/padcom/src/lib/marca-categoria-config.json"))["padrao"]
B = "artifacts/padcom/src/assets/brand/"
W, H = 1019, 275
PAX_TOPO, PAX_ALTURA_ALVO = 41, 114  # medidos nas artes existentes (ex.: marca-odontologia.png)

src = Image.open(origem).convert("RGBA")
a = np.array(src.getchannel("A")) > 40
ys, xs = np.nonzero(a.any(axis=1))[0], np.nonzero(a.any(axis=0))[0]
src = src.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
a = np.array(src.getchannel("A")) > 40
pax_cols = a[:, : int(src.width * 0.30)]  # as letras PAX ocupam o inicio da arte
pax_h = int(np.nonzero(pax_cols.any(axis=1))[0].max() - np.nonzero(pax_cols.any(axis=1))[0].min())
f = PAX_ALTURA_ALVO / pax_h
if src.width * f > cfg["larguraMaximaPx"]:
    f = cfg["larguraMaximaPx"] / src.width
art = src.resize((int(src.width * f), int(src.height * f)), Image.LANCZOS)
sub = Image.open(B + "paxmed-headline.png").convert("RGBA").crop((0, 200, W, H))
out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
out.alpha_composite(art, ((W - art.width) // 2, PAX_TOPO))
out.alpha_composite(sub, (0, 200))
out.save(B + f"marca-{slug}.png")
al = out.getchannel("A").point(lambda v: 255 if v > 128 else 0)
Image.merge("RGBA", [out.getchannel(i) for i in range(3)] + [al]).save(B + f"marca-{slug}-clean.png")
print(slug, "escala", round(f, 3), "largura", art.width, "altura", art.height)
