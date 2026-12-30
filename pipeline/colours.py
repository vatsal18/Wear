"""The colour a garment is remembered by, for the wall of clothes and for finding ones like it. Writes src/colours.json: [L, a, b]."""
import glob, json, os
import cv2, numpy as np
root = os.path.join(os.path.dirname(__file__), '..'); out = {}
for f in sorted(glob.glob(root + '/public/photos/s/*.webp')):
    i = cv2.imread(f, -1).astype(np.float32) / 255; px = i[i[..., 3] > .9][:, :3]
    lab = cv2.cvtColor(px[None], cv2.COLOR_BGR2LAB)[0]
    # the loud part of a print names it: black and white around it do not count for much
    c = np.hypot(lab[:, 1], lab[:, 2]); h = np.arctan2(lab[:, 2], lab[:, 1]); bins = np.histogram(h, 24, (-np.pi, np.pi), weights=np.clip(c - 8, 0, None))[0]
    bins = bins + np.roll(bins, 1) + np.roll(bins, -1); top = -np.pi + (bins.argmax() + .5) * np.pi / 12
    near = np.abs((h - top + np.pi) % (2 * np.pi) - np.pi) < np.pi / 6
    loud = near & (c > 14)
    out[os.path.basename(f)[:-5]] = [round(float(v), 1) for v in (lab[loud] if loud.mean() > .22 else lab).mean(0)]
json.dump(out, open(root + '/src/colours.json', 'w')); print(len(out))
