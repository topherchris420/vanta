"""The sea around the ship at 22.5 knots, from first principles.

A ship moving steadily over deep water leaves Kelvin's wave pattern: in the
ship's frame the waves are stationary, so each plane wave travelling at angle
theta to the course must have phase speed U cos(theta), which on deep water
fixes its wavenumber at k(theta) = g / (U cos(theta))^2. Superposing those
plane waves over theta (Havelock's integral for a moving source, each wave
weighted by sec^3(theta) as for a thin hull, and damped at short wavelengths
by the hull's finite size) gives the transverse waves astern and the
divergent waves along the 19.47 degree wedge.

The hull is two such sources: a crest at the bow and a trough at the stern.
Astern of the screws, the churned water of the propeller wake; along the
bows, the foam of the breaking bow wave.

Writes, for lib/titanic/ship.js (the wake rectangle of the sea):
  public/titanic/sea/wake-normal.png  tangent-space normals (+u = +x, +v = +z)
  public/titanic/sea/wake-surface.png  red: albedo (sRGB), green: roughness
Rows are +z (v = row / height); the textures are loaded with flipY off.

    python3 scripts/bakeKelvinWake.py
"""
import os
import sys

import numpy as np
from PIL import Image

G = 9.81
KNOTS = 0.514444
U = 22.5 * KNOTS  # speed through the water at 11:40 p.m.
K0 = G / U**2  # transverse wavenumber (wavelength 2 pi / K0, about 86 m)

# The ship in the set's frame: bow toward -z, centreline x = 14 m.
CENTRE_X = 14.0
BOW_Z = -207.0
STERN_Z = 55.0
HALF_BEAM = 14.0

# The rectangle the texture covers, in metres.
X0, X1 = CENTRE_X - 320.0, CENTRE_X + 320.0
Z0, Z1 = -260.0, 1020.0
WIDTH, HEIGHT = 1024, 2048

# Hull smoothing length: waves much shorter than this are not made.
HULL_B = 4.5
# Steepest slope the pattern may reach (the bow's divergent waves).
MAX_SLOPE = 0.075
# Waves lose energy to viscosity and breaking over kilometres.
DECAY_M = 3000.0


def havelock(xi, eta, thetas):
    """Wave elevation (arbitrary scale) at distance xi astern of a source and
    eta to the side, summed over the plane waves the source makes."""
    dtheta = thetas[1] - thetas[0]
    out = np.zeros_like(xi)
    for theta in thetas:
        sec2 = 1.0 / np.cos(theta) ** 2
        k = K0 * sec2
        amplitude = sec2**1.5 * np.exp(-((k * HULL_B) ** 2) / 4.0)
        phase = k * (xi * np.cos(theta) + eta * np.sin(theta))
        out += amplitude * np.cos(phase)
    out *= dtheta
    # Only astern, switched on smoothly over the first ship's length of the
    # source (the near field is the hull's own business).
    onset = np.clip(xi / 40.0, 0.0, 1.0)
    onset = onset * onset * (3 - 2 * onset)
    return out * onset * np.exp(-np.maximum(xi, 0) / DECAY_M)


def noise(shape, scale, seed):
    rng = np.random.default_rng(seed)
    small = rng.random((max(2, shape[0] // scale), max(2, shape[1] // scale)))
    img = Image.fromarray((small * 255).astype(np.uint8)).resize((shape[1], shape[0]), Image.BICUBIC)
    return np.asarray(img, dtype=np.float64) / 255.0


def main(root):
    x = X0 + (np.arange(WIDTH) + 0.5) / WIDTH * (X1 - X0)
    z = Z0 + (np.arange(HEIGHT) + 0.5) / HEIGHT * (Z1 - Z0)
    xx, zz = np.meshgrid(x, z)
    eta = xx - CENTRE_X
    thetas = np.linspace(-1.25, 1.25, 721)
    height = np.zeros_like(xx)
    for z_source, strength in ((BOW_Z, 1.0), (STERN_Z, -0.75)):
        xi = zz - z_source
        height += strength * havelock(xi, eta, thetas)
        print(f"source at z={z_source}: done", file=sys.stderr)

    dx = (X1 - X0) / WIDTH
    dz = (Z1 - Z0) / HEIGHT
    gz, gx = np.gradient(height, dz, dx)
    # Inside the hull there is no sea to see; keep the scale from the water.
    outside = np.abs(eta) > HALF_BEAM + 2
    slope = np.hypot(gx, gz)
    scale = MAX_SLOPE / np.percentile(slope[outside], 99.9)
    gx *= scale
    gz *= scale
    print(f"peak elevation about {np.abs(height[outside]).max() * scale:.2f} m", file=sys.stderr)

    # Normals in tangent space: +u along +x, +v along +z, w up.
    n = np.stack([-gx, -gz, np.ones_like(gx)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    normal = np.round((n * 0.5 + 0.5) * 255).astype(np.uint8)

    # Foam. The propeller wake: a band astern of the stern a little wider
    # than the beam, spreading slowly and fading over a kilometre.
    xi_s = zz - STERN_Z
    wake_half = HALF_BEAM * 0.9 + 0.035 * np.maximum(xi_s, 0)
    churn = np.clip(1.0 - np.abs(eta) / wake_half, 0, 1) ** 0.7
    churn *= (xi_s > -4) * np.exp(-np.maximum(xi_s, 0) / 700.0)
    # The bow wave breaks along the hull's forward third.
    xi_b = zz - BOW_Z
    along = np.clip(1 - np.abs(xi_b - 25) / 80, 0, 1)
    off = np.abs(eta) - HALF_BEAM
    bow = along * np.exp(-np.maximum(off, 0) / 3.0) * (off > -1.5)
    streaks = noise(xx.shape, 6, 1912) * 0.6 + noise(xx.shape, 2, 1414) * 0.4
    foam = np.clip((churn * 1.25 + bow * 1.1) * (0.35 + 0.9 * streaks) - 0.25, 0, 1)

    water_albedo = 0.005
    foam_albedo = 0.55
    albedo = water_albedo + (foam_albedo - water_albedo) * foam
    srgb = np.where(albedo <= 0.0031308, albedo * 12.92, 1.055 * albedo ** (1 / 2.4) - 0.055)
    roughness = 0.02 + (0.85 - 0.02) * foam
    surface = np.zeros(xx.shape + (3,), dtype=np.uint8)
    surface[..., 0] = np.round(srgb * 255)
    surface[..., 1] = np.round(roughness * 255)
    surface[..., 2] = np.round(foam * 255)

    out = os.path.join(root, "public", "titanic", "sea")
    os.makedirs(out, exist_ok=True)
    Image.fromarray(normal).save(os.path.join(out, "wake-normal.png"), optimize=True)
    Image.fromarray(surface).save(os.path.join(out, "wake-surface.png"), optimize=True)


if __name__ == "__main__":
    main(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
