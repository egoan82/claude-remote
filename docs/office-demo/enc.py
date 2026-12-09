# Arma el GIF desde frames/ (de rec.mjs). Uso: python enc.py <fps> <salida.gif> [escala] [colores]
# Los colores de estado del tema oscuro quedan fijos en la paleta para que naranja y ámbar no se mezclen.
import json, sys
from PIL import Image
fps = int(sys.argv[1]); out = sys.argv[2]; scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1
fr = json.load(open('frames.json')); t0 = fr[0]['t']; end = fr[-1]['t']
imgs = []; j = 0; t = t0
while t <= end:
    while j + 1 < len(fr) and fr[j + 1]['t'] <= t: j += 1
    im = Image.open(fr[j]['f']).convert('RGB')
    if scale != 1: im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    imgs.append(im); t += 1 / fps
# paleta común para evitar parpadeo
picks = imgs[::max(1, len(imgs) // 16)]
sheet = Image.new('RGB', (picks[0].width, picks[0].height * len(picks)))
for i, im in enumerate(picks): sheet.paste(im, (0, i * im.height))
N = int(sys.argv[4]) if len(sys.argv) > 4 else 255
KEY = '0c0f13 12161b 242b33 e5eaf0 8a95a2 3fd1b5 f5b53d ff8a4c a98bff 4cc38a 7d7a76 ef5b4f 131820 1c222b 2b333e 1f2630 6fb3ff e8c39a c7a6ff 9ad48a ffffff 2b1a00 04211b'.split()
key = [int(h[i:i+2], 16) for h in KEY for i in (0, 2, 4)]
auto = sheet.quantize(colors=N - len(KEY), method=Image.Quantize.MEDIANCUT).getpalette()[:3 * (N - len(KEY))]
pal = Image.new('P', (1, 1)); flat = key + auto; pal.putpalette(flat + [0] * (768 - len(flat)))
q = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im in imgs]
q[0].save(out, save_all=True, append_images=q[1:], duration=int(1000 / fps), loop=0, optimize=True)
print(len(q), 'frames')
