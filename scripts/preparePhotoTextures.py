"""Photographs of the deck's surfaces, made ready for lib/titanic/ship.js.

    python3 scripts/preparePhotoTextures.py <folder of images>

The folder holds any of deck, paint, steel, wood, cloth and curtain, each
as .png or .jpg (the Higgsfield generations for the boat deck). For each:

- Tile: along each axis whose two edges don't already meet, the last
  eighth of the image is cross-faded into the first and dropped, so it
  repeats without a visible edge and without ghosted copies of itself.
- Detail: grey luminance scaled to a mean of 0.9, which multiplies the
  set's palette colour exactly as the generated detail maps do (the palette
  keeps the colour; the photograph brings the plank, rivet and weave).
- Roughness: the material's own value (photometry.js) is scaled by this:
  near 1, a little lower on raised, worn high points.
- Normal: from the luminance's fine structure taken as relief, a few
  millimetres deep, in tangent space with +u along +x of the image and +v
  down its rows (the maps are loaded without a flip).
- Curtain: only an emission map (grey, 0.3 to 1).

Writes public/titanic/textures/<kind>-detail.jpg, -roughness.jpg,
-normal.png (or <kind>-emission.jpg) and manifest.json.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

KINDS = ["deck", "paint", "steel", "wood", "cloth", "curtain"]
# Longest side of each map: enough for a plank's grain at arm's length.
SIZE = 1024
# Relief per unit of high-passed luminance, in metres across a tile of the
# kind's size (lib/titanic/textures.js TILE_METRES).
TILE_METRES = {"deck": (1.404, 5.6), "paint": (1.83, 1.22), "steel": (1.83, 1.22), "wood": (0.6, 1.2), "cloth": (0.25, 0.25), "curtain": (0.9, 1.6)}
RELIEF = {"deck": 0.004, "paint": 0.003, "steel": 0.004, "wood": 0.001, "cloth": 0.0006}


def wrap_axis(rgb, axis):
    """Join the image's far edge to its near edge along one axis.

    Where the two edges already meet (the step across them is no larger
    than the image's own steps) the axis is left alone. Otherwise the last
    eighth is cross-faded into the first and dropped, so the tile repeats
    through a short blend of its own two edges rather than a cut.
    """
    a = np.moveaxis(rgb, axis, 0)
    n = a.shape[0]
    grey = a.mean(axis=-1)
    inner = np.abs(np.diff(grey, axis=0)).mean()
    step = np.abs(grey[0] - grey[-1]).mean()
    if step <= 1.3 * inner:
        return rgb
    band = max(8, n // 8)
    t = np.linspace(0, 1, band, endpoint=False)
    t = t * t * (3 - 2 * t)
    shape = (band,) + (1,) * (a.ndim - 1)
    head = a[n - band:] * (1 - t.reshape(shape)) + a[:band] * t.reshape(shape)
    joined = np.concatenate([head, a[band:n - band]], axis=0)
    return np.moveaxis(joined, 0, axis)


def seamless(rgb):
    return wrap_axis(wrap_axis(rgb, 0), 1)


def luminance(rgb):
    linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    return linear @ np.array([0.2126, 0.7152, 0.0722])


def blur(values, radius):
    """A Gaussian blur that wraps around, as the tile does."""
    h, w = values.shape
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    kernel = np.exp(-2 * (np.pi * radius) ** 2 * (fx * fx + fy * fy))
    return np.real(np.fft.ifft2(np.fft.fft2(values) * kernel))


def save_grey(values, path):
    srgb = np.where(values <= 0.0031308, values * 12.92, 1.055 * np.clip(values, 0, None) ** (1 / 2.4) - 0.055)
    Image.fromarray(np.round(np.clip(srgb, 0, 1) * 255).astype(np.uint8)).save(path, quality=90)


def save_linear(values, path):
    Image.fromarray(np.round(np.clip(values, 0, 1) * 255).astype(np.uint8)).save(path, quality=90)


def prepare(kind, path, out):
    image = Image.open(path).convert("RGB")
    scale = SIZE / max(image.size)
    if scale < 1:
        image = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
    rgb = seamless(np.asarray(image, dtype=np.float64) / 255.0)
    lum = luminance(rgb)
    h, w = lum.shape
    if kind == "curtain":
        emission = 0.3 + 0.7 * (lum - lum.min()) / max(lum.max() - lum.min(), 1e-6)
        save_linear(emission, os.path.join(out, f"{kind}-emission.jpg"))
        return {"emission": f"{kind}-emission.jpg"}
    # Detail: grey, mean 0.9, the slow changes kept (stains, tone between
    # planks) but held within reason.
    detail = np.clip(lum / lum.mean() * 0.9, 0.35, 1.0)
    save_grey(detail, os.path.join(out, f"{kind}-detail.jpg"))
    # Fine structure: what is left after a blur of about a centimetre.
    metres = TILE_METRES[kind]
    px_per_m = w / metres[0]
    fine = lum - blur(lum, max(1.0, 0.01 * px_per_m))
    fine /= max(np.percentile(np.abs(fine), 99), 1e-6)
    rough = np.clip(1.0 - 0.12 * np.maximum(fine, 0) + 0.04 * np.minimum(fine, 0), 0.6, 1.0)
    save_linear(rough, os.path.join(out, f"{kind}-roughness.jpg"))
    height = blur(fine, 1.0) * RELIEF[kind]
    dy, dx = np.gradient(height, metres[1] / h, metres[0] / w)
    normal = np.stack([-dx, -dy, np.ones_like(dx)], axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    Image.fromarray(np.round((normal * 0.5 + 0.5) * 255).astype(np.uint8)).save(os.path.join(out, f"{kind}-normal.png"), optimize=True)
    return {"detail": f"{kind}-detail.jpg", "roughness": f"{kind}-roughness.jpg", "normal": f"{kind}-normal.png"}


def main(source):
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out = os.path.join(root, "public", "titanic", "textures")
    os.makedirs(out, exist_ok=True)
    kinds = {}
    for kind in KINDS:
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            path = os.path.join(source, kind + ext)
            if os.path.exists(path):
                kinds[kind] = prepare(kind, path, out)
                print(f"{kind}: {path}", file=sys.stderr)
                break
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump({"kinds": kinds}, f, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
