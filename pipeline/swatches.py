"""The largest square of plain cloth in each top and bottom, for letters cut from it. Writes public/photos/c/."""
import glob, json, os
import cv2, numpy as np
root = os.path.join(os.path.dirname(__file__), '..'); os.makedirs(root + '/public/photos/c', exist_ok=True)
meta = json.load(open(root + '/src/photos.json')); lab = json.load(open(root + '/src/colours.json')); cut = []
for m in meta:
    # letters have to be read on white
    if meta[m]['kind'] not in ('top', 'bottom') or lab[m][0] > 80: continue
    i = cv2.imread(f'{root}/public/photos/{m}.webp', -1); a = np.pad((i[..., 3] > 250).astype(np.uint8), 1)
    d = cv2.distanceTransform(a, cv2.DIST_C, 3); y, x = np.unravel_index(d.argmax(), d.shape); r = int(d[y, x]) - 2; y -= 1; x -= 1
    if (cv2.cvtColor(i[y - r:y + r, x - r:x + r, :3], cv2.COLOR_BGR2LAB)[..., 0] > 205).mean() > .14: continue
    cv2.imwrite(f'{root}/public/photos/c/{m}.webp', cv2.resize(i[y - r:y + r, x - r:x + r, :3], (256, 256), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 72]); cut.append(m)
json.dump(cut, open(root + '/src/swatches.json', 'w')); print(len(cut))
