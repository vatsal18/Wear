"""Turns photographs of garments into clean cut-outs for the app.

    python3 pipeline/photos.py <work folder> [names...]

The work folder holds src/<key>.jpg (the photograph), al2/<key>.png (its mask, from BiRefNet) and
up.onnx (Real-ESRGAN general x4 v3). Results go to public/photos and src/photos.json.
"""
import json, os, sys, time
import cv2, numpy as np, onnxruntime as ort

here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
work, only = sys.argv[1], sys.argv[2:]
pieces = json.load(open(f'{here}/photos.json'))
S = ort.SessionOptions(); S.intra_op_num_threads = int(os.environ.get('THREADS', 4))
net = ort.InferenceSession(f'{work}/up.onnx', S, providers=['CPUExecutionProvider']); inp = net.get_inputs()[0]
out_dir = f'{root}/public/photos'; os.makedirs(out_dir, exist_ok=True)


def bigger(rgb):
    """Four times the size with the weave kept, in tiles."""
    h, w = rgb.shape[:2]; T, P = 96, 16; out = np.zeros((h * 4, w * 4, 3), 'f4')
    pad = cv2.copyMakeBorder(rgb, P, P + T, P, P + T, cv2.BORDER_REFLECT_101)
    for y in range(0, h, T):
        for x in range(0, w, T):
            t = pad[y:y + T + 2 * P, x:x + T + 2 * P, ::-1].transpose(2, 0, 1)[None].astype('f4')
            r = net.run(None, {inp.name: t})[0][0].transpose(1, 2, 0)[..., ::-1][P * 4:-P * 4, P * 4:-P * 4]
            hh, ww = min(T, h - y) * 4, min(T, w - x) * 4; out[y * 4:y * 4 + hh, x * 4:x * 4 + ww] = r[:hh, :ww]
    return out.clip(0, 1)


def clean(a, n):
    """No loose specks, no slivers of the table at the edge, a soft one pixel rim."""
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))
    solid = (a > .5).astype('u1'); solid = cv2.morphologyEx(solid, cv2.MORPH_OPEN, k)
    c, lab, st, _ = cv2.connectedComponentsWithStats(solid)
    keep = np.isin(lab, [i for i in range(1, c) if st[i, 4] > (.12 if n > 3 else .01) * st[1:, 4].max()]).astype('u1')
    near = cv2.dilate(keep, np.ones((3, 3), 'u1')).astype('f4')
    return a * near


def whole(im, a):
    """Dark, shiny things on white: whatever is dark belongs to it, and so does every small gap inside."""
    a = np.maximum(a, ((.62 - im.max(2)) * 5).clip(0, 1)); gaps = (a < .5).astype('u1'); c, lab, st, _ = cv2.connectedComponentsWithStats(gaps, connectivity=4)
    fill = cv2.dilate(np.isin(lab, [i for i in range(1, c) if st[i, 4] < .004 * gaps.size]).astype('u1'), np.ones((5, 5), 'u1'))
    outside = np.isin(lab, [i for i in range(1, c) if st[i, 4] >= .004 * gaps.size])
    return np.where((fill > 0) & ~outside & (gaps > 0), 1, a).astype('f4')


def bleed(rgb, a):
    """Rim pixels hold some of the background: give them the colour just inside instead."""
    ok = (a > .97).astype('u1'); ok = cv2.erode(ok, np.ones((3, 3), 'u1'))
    _, lab = cv2.distanceTransformWithLabels(1 - ok, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(ok); at = np.zeros(lab.max() + 1, 'i8'); at[lab[ys, xs]] = np.arange(len(ys))
    near = rgb[ys[at[lab]], xs[at[lab]]]
    near = cv2.GaussianBlur(near, (0, 0), 1.2)
    return np.where(ok[..., None] > 0, rgb, near)


def balance(im, a):
    """The table is a white board: what it measures as white is white."""
    bg = im[a < .02]; lum = bg.mean(1); return (im / np.median(bg[lum > np.percentile(lum, 45)], 0) * .9).clip(0, 1)


def grained(im):
    """Drawn sharper, with the photograph's own grain kept on top."""
    real = cv2.resize(im, None, fx=4, fy=4, interpolation=cv2.INTER_LANCZOS4); im = bigger(im)
    grain = real - cv2.GaussianBlur(real, (0, 0), 7); smooth = im - cv2.GaussianBlur(im, (0, 0), 7)
    return (im + (grain - smooth) * .45 + grain * .25).clip(0, 1)


def make(name, p):
    key = p['src']; im = cv2.imread(f'{work}/src/{key}.jpg').astype('f4') / 255; a = cv2.imread(f'{work}/al2/{key}.png', 0).astype('f4') / 255
    table = key[0] == 't'
    if table:
        im = im if p.get('white') else balance(im, a)
        im, a = np.rot90(im).copy(), np.rot90(a).copy()
    if p.get('dark'): a = whole(im, a)
    if p.get('shine'): a = np.minimum(a, ((p['shine'] - im.min(2)) * 8).clip(0, 1))      # the studio, seen past a dark frame
    if p.get('cut'): cv2.fillPoly(a, [(np.array(p['cut']) * a.shape[::-1]).astype(int)], 0)      # something of the studio's: an outline in fractions of the picture
    if p.get('tape'): a = np.minimum(a, cv2.dilate(cv2.morphologyEx((a > .5).astype('u1'), cv2.MORPH_OPEN, np.ones((p['tape'], 1), 'u1')), np.ones((3, 3), 'u1')).astype('f4'))
    a = clean(a, 7 if table else 3)
    if p.get('turn'):
        h, w = a.shape; d = int(np.hypot(h, w)); M = cv2.getRotationMatrix2D((w / 2, h / 2), p['turn'], 1); M[:, 2] += [(d - w) / 2, (d - h) / 2]
        im = cv2.warpAffine(im, M, (d, d), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE); a = cv2.warpAffine(a, M, (d, d), flags=cv2.INTER_LINEAR)
    ys, xs = np.nonzero(a > .3); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    im, a = im[y0:y1, x0:x1].clip(0, 1), a[y0:y1, x0:x1].clip(0, 1)
    if p.get('patch'):                                             # printing no one needs to read: an outline in fractions of the garment
        im = bleed(im, a); H, W = a.shape; f = 500 / W; low = (cv2.resize(im, None, fx=f, fy=f, interpolation=cv2.INTER_AREA) * 255).astype('u1'); hole = np.zeros(low.shape[:2], 'u1')
        cv2.fillPoly(hole, [(np.array(p['patch']) * [low.shape[1], low.shape[0]]).astype(int)], 255)
        soft = cv2.GaussianBlur(cv2.resize(cv2.dilate(hole, np.ones((5, 5), 'u1')), (W, H)).astype('f4') / 255, (0, 0), 2)[..., None]
        im = im * (1 - soft) + cv2.resize(cv2.inpaint(low, hole, 6, cv2.INPAINT_TELEA), (W, H), interpolation=cv2.INTER_CUBIC).astype('f4') / 255 * soft
        if p.get('weave'):                                         # and the weave, from a clean part of it: left, top and size
            x, y, n = p['weave']; x, y, n = int(x * W), int(y * H), int(n * W); t = (im - cv2.GaussianBlur(im, (0, 0), 5))[y:y + n, x:x + n]; t = np.hstack([t, t[:, ::-1]]); t = np.vstack([t, t[::-1]])
            im = im + np.tile(t, (H // n + 1, W // n + 1, 1))[:H, :W] * soft
    size = [(x1 - x0), (y1 - y0)]                                  # table pixels: every garment to one scale
    long = p.get('long', 1040)
    im = bleed(im, a)
    if table:
        im = grained(im)
        # the outline: rounded off, then drawn in by a thread
        a = cv2.GaussianBlur(cv2.resize(a, None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC), (0, 0), 5); a = ((a - .66) * 3.2 + .5).clip(0, 1)
    if p.get('even') or p.get('white') or p.get('black'):
        m = a[..., None] if a.shape == im.shape[:2] else None; lum = im.mean(2, keepdims=True); W = im.shape[1]
        if p.get('even'):                                          # a shadow that fell across it: every part as light as the whole
            q = lambda x: cv2.GaussianBlur(cv2.resize(x, None, fx=.1, fy=.1, interpolation=cv2.INTER_AREA), (0, 0), W * .1 * .016); near = cv2.resize(q(lum * m) / np.maximum(q(m), .02), (W, im.shape[0]), interpolation=cv2.INTER_CUBIC)[..., None]
            im = (im * (np.median(lum[m > .9]) / np.maximum(near, .05)) ** p['even']).clip(0, 1); lum = im.mean(2, keepdims=True); im = im + (lum * np.median((im / np.maximum(lum, .05))[m[..., 0] > .9], 0) - im) * p['even']; im = im.clip(0, 1)
        if p.get('white'):                                         # white cloth on a white board: light, but its folds still show
            lo, hi = np.percentile(lum[m > .9], (4, 97)); k = ((lum - lo) / (hi - lo)).clip(-.6, 1.2); tone = im / np.maximum(lum, .05); im = ((p['white'] + (.955 - p['white']) * k) * tone).clip(0, .985)
        if p.get('black'): im = im + (lum - im) * p['black']       # black that the lamp turned green
    if p.get('lift'): im = im ** (1 / (1 + p['lift']))             # opens the folds of dark cloth
    k = long / max(a.shape); w, h = round(a.shape[1] * k), round(a.shape[0] * k)
    im = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA); a = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
    if not table: a = ((a - .5) * 1.5 + .38).clip(0, 1)            # a hair inside the edge
    if p.get('pair'):
        # its other shoe, set a little behind
        dx, dy, s = round(w * .2), round(h * .1), .97; W, H = w + dx, h + dy
        bi = cv2.resize(im, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA) * .93; ba = cv2.resize(a, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
        C, A = np.zeros((H, W, 3), 'f4'), np.zeros((H, W), 'f4')
        C[:bi.shape[0], W - bi.shape[1]:] = bi; A[:ba.shape[0], W - ba.shape[1]:] = ba
        # the front shoe shades the one behind it
        sh = np.zeros((H, W), 'f4'); sh[dy:, :w] = a; sh = cv2.GaussianBlur(sh, (0, 0), w * .018) * .4
        C *= (1 - sh)[..., None]
        ar = a[..., None]; f = np.zeros((H, W, 1), 'f4'); f[dy:, :w] = ar; c = np.zeros((H, W, 3), 'f4'); c[dy:, :w] = im
        al = f[..., 0] + A * (1 - f[..., 0]); im = np.where(al[..., None] > 0, (c * f + C * (A[..., None] * (1 - f))) / np.maximum(al, 1e-4)[..., None], 0); a = al
        w, h = W, H
    pad = round(.045 * max(w, h))                                  # room for the shadow
    im = cv2.copyMakeBorder(im, pad, pad, pad, pad, cv2.BORDER_REPLICATE); a = cv2.copyMakeBorder(a, pad, pad, pad, pad, cv2.BORDER_CONSTANT)
    im = np.where(a[..., None] > 0, im, cv2.GaussianBlur(im, (0, 0), 14))      # never black beside the edge: it would creep in
    rgba = (np.dstack([im, a]) * 255 + .5).astype('u1')
    cv2.imwrite(f'{out_dir}/{name}.webp', rgba, [cv2.IMWRITE_WEBP_QUALITY, p.get('q', 80)])
    small = (rgba.shape[1], rgba.shape[0]); f = 340 / max(small); os.makedirs(f'{out_dir}/s', exist_ok=True)
    t = cv2.resize(im * a[..., None], (round(small[0] * f), round(small[1] * f)), interpolation=cv2.INTER_AREA); ta = cv2.resize(a, t.shape[1::-1], interpolation=cv2.INTER_AREA)
    tc = np.where(ta[..., None] > .02, t / np.maximum(ta, .02)[..., None], cv2.resize(im, t.shape[1::-1], interpolation=cv2.INTER_AREA)).clip(0, 1)
    cv2.imwrite(f'{out_dir}/s/{name}.webp', (np.dstack([tc, ta]) * 255 + .5).astype('u1'), [cv2.IMWRITE_WEBP_QUALITY, 72])
    unit = p['wide'] / w if 'wide' in p else size[0] / w           # real width, in table pixels
    m = {'kind': p['kind'], 'w': round(w * unit), 'h': round(h * unit), 'pad': round(pad / w, 4), 'padY': round(pad / h, 4)}
    return m


if __name__ == '__main__':
    path = f'{root}/src/photos.json'
    for name, p in pieces.items():
        if only and name not in only: continue
        if not os.path.exists(f'{work}/al2/{p["src"]}.png'): print('no mask', name); continue
        t = time.time(); m = make(name, p)
        os.makedirs(f'{work}/meta', exist_ok=True); json.dump(m, open(f'{work}/meta/{name}.json', 'w'))
        print(name, m, os.path.getsize(f'{out_dir}/{name}.webp') // 1024, 'KB', round(time.time() - t, 1), 's', flush=True)
    was = json.load(open(path)) if os.path.exists(path) else {}
    done = {n: json.load(open(f'{work}/meta/{n}.json')) if os.path.exists(f'{work}/meta/{n}.json') else was[n] for n in pieces if n in was or os.path.exists(f'{work}/meta/{n}.json')}
    open(path, 'w').write('{\n' + ',\n'.join(f' "{n}": {json.dumps(m)}' for n, m in done.items()) + '\n}\n')
