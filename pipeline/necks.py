"""Where each top and bottom is held by a hanger: middle and half width of its neck or waistband, and how far down that is. Parts of the photograph's width and height. Writes src/necks.json."""
import json, os
import cv2, numpy as np
root = os.path.join(os.path.dirname(__file__), '..'); meta = json.load(open(root + '/src/photos.json')); out = {}
for m in meta:
    if meta[m]['kind'] not in ('top', 'bottom'): continue
    a = cv2.imread(f'{root}/public/photos/{m}.webp', -1)[..., 3] > 128; rows = np.where(a.sum(1) > a.shape[1] * .05)[0]; top = rows[0]
    y = top + int(a.shape[0] * (.035 if meta[m]['kind'] == 'bottom' else .02)); x = np.where(a[y])[0]
    out[m] = [round(float(v), 3) for v in ((x[0] + x[-1]) / 2 / a.shape[1], (x[-1] - x[0]) / 2 / a.shape[1], top / a.shape[0])]
json.dump(out, open(root + '/src/necks.json', 'w')); print(out)
