"""Reproduce one Study X timing row from a local, unedited WAV file.

Usage: python scripts/autopoiesis/onsets.py recording.wav 25
Requires NumPy and SciPy. Writes only a list of [milliseconds, accent] pairs.
"""
import argparse
import json

import numpy as np
from scipy import fft, signal
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d


def measure(wav, start):
    rate, audio = wavfile.read(wav)
    if audio.dtype.kind == "i":
        scale = 2 ** (8 * audio.dtype.itemsize - 1)
    elif audio.dtype.kind == "f":
        scale = 1
    else:
        raise ValueError("Use signed PCM or float audio.")
    mono = audio.mean(axis=1, dtype=np.float32) if audio.ndim == 2 else audio.astype(np.float32)
    sample_rate, hop = 11025, 220
    y = signal.resample_poly(mono / scale, sample_rate, rate)
    frames = np.lib.stride_tricks.sliding_window_view(y, 2048)[::hop]
    spectra = abs(fft.rfft(frames * np.hanning(2048).astype("f"), axis=1))
    changes = np.diff(np.log1p(spectra * 2.5), axis=0)
    flux = gaussian_filter1d(np.maximum(changes, 0).mean(axis=1), 1.3)
    peaks, _ = signal.find_peaks(flux, distance=5, prominence=0.4 * np.percentile(flux, 85))
    # Estimate the centre of a frame, as in the original listening pass.
    offsets = np.rint((peaks * (hop / sample_rate) + 0.09 - start) * 1000).astype(int)
    hits = [(int(t), float(flux[p])) for t, p in zip(offsets, peaks) if 0 <= t < 4000]
    peak = max((v for _, v in hits), default=1)
    return [[t, round(100 * v / peak)] for t, v in hits]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav")
    parser.add_argument("start", type=float, help="start of the four-second excerpt, in seconds")
    options = parser.parse_args()
    print(json.dumps(measure(options.wav, options.start)))
