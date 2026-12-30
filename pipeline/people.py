"""The people: a clean cut-out of each at two sizes. Reads <folder>/<photo number>.png, writes public/people and src/people.json.

    python3 pipeline/people.py <folder of cut-outs>
"""
import json, os, sys
import cv2, numpy as np
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); src = sys.argv[1]
# photo number, middle of the face across and down, how much of the picture a bubble shows, and whether the picture ends with the person
WHO = {'riva': (20698191, .50, .13, .16, 0), 'kabir': (41379141, .35, .26, .30, 0), 'isa': (14372068, .45, .12, .15, 0), 'neo': (19357725, .67, .075, .11, 0), 'oona': (5558228, .56, .24, .36, 0),
       'rex': (34432091, .66, .19, .27, 0), 'dax': (16604298, .59, .12, .21, 0), 'blaze': (15859792, .49, .15, .28, 1), 'ollie': (30717897, .40, .24, .36, 0)}
out = {}; os.makedirs(f'{root}/public/people/s', exist_ok=True)
for n, (k, fx, fy, r, whole) in WHO.items():
    i = cv2.imread(f'{src}/{k}.png', -1).astype('f4') / 255; h, w = i.shape[:2]; rgb, a = i[..., :3], i[..., 3:]
    # clear glass on every side but the one where the photograph stops, so the edge is never a hard line
    p = 6; q = p if whole else 0; rgb = cv2.copyMakeBorder(rgb, p, q, p, p, cv2.BORDER_REPLICATE); a = cv2.copyMakeBorder(a, p, q, p, p, cv2.BORDER_CONSTANT)[..., None]
    H, W = a.shape[:2]
    for d, t, quality in (('', 1500, 82), ('s/', 300, 70)):
        f = min(1, t / H, (1150 if t > 300 else 300) / W); s = (round(W * f), round(H * f))
        A = cv2.resize(a, s, interpolation=cv2.INTER_AREA)[..., None]; C = cv2.resize(rgb * a, s, interpolation=cv2.INTER_AREA) / np.maximum(A, .004)
        far = cv2.GaussianBlur(cv2.resize(rgb, s, interpolation=cv2.INTER_AREA), (0, 0), 5); C = np.where(A > .02, C, far)
        path = f'{root}/public/people/{d}{n}.webp'; cv2.imwrite(path, (np.dstack([C, A]).clip(0, 1) * 255 + .5).astype('u1'), [cv2.IMWRITE_WEBP_QUALITY, quality]); print(path.split('/')[-1], s, os.path.getsize(path) // 1024, 'KB')
    # the face alone, for a bubble
    c, m, j = round(h * r * 1.25), round(w * fx), round(h * fy); big = np.zeros((2 * c, 2 * c, 4), 'f4'); y0, x0 = j - c, m - c
    ys, xs = slice(max(0, y0), min(h, y0 + 2 * c)), slice(max(0, x0), min(w, x0 + 2 * c)); big[ys.start - y0:ys.stop - y0, xs.start - x0:xs.stop - x0] = np.dstack([i[..., :3] * i[..., 3:], i[..., 3:]])[ys, xs]
    b = cv2.resize(big, (460, 460), interpolation=cv2.INTER_AREA); C = np.where(b[..., 3:] > .01, b[..., :3] / np.maximum(b[..., 3:], .01), .9)
    os.makedirs(f'{root}/public/people/f', exist_ok=True); cv2.imwrite(f'{root}/public/people/f/{n}.webp', (np.dstack([C, b[..., 3:]]).clip(0, 1) * 255 + .5).astype('u1'), [cv2.IMWRITE_WEBP_QUALITY, 78])
    out[n] = {'w': W, 'h': H, 'face': [fx, fy, r], 'whole': bool(whole)}
json.dump(out, open(f'{root}/src/people.json', 'w'), indent=1)
