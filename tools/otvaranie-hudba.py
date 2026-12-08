"""Lengthen the ceremonial opening's music by repeating whole phrases, so it covers the ceremony.

The chosen Eleven Music track (variant 2, 260 s) is shorter than the ceremony (`node tools/otvaranie-audio.mjs length`).
Instead of slowing it down, the track jumps back at bar-aligned points where the music sounds the same, with a one-bar
equal-power crossfade, so a passage plays twice and the finale stays at the end.

  python tools/otvaranie-hudba.py analyse <track.mp3> [--gain <s>]
      tempo, bar length and the smoothest bar-aligned jumps (novelty percentile at the junction: low = the junction
      looks like an ordinary moment of the track; loudness step in dB); with --gain, pairs of jumps that add about
      <s> seconds
  python tools/otvaranie-hudba.py extend <src.mp3> <out.wav> --bar <s> --jump <from>:<to> [--jump ...] [--tempo <f>]
      at <from> s (the track's own time) jump back to <to> s, jumps in playback order; --tempo applies ffmpeg atempo
      (f < 1 slows down and lengthens; keep it within 0.97–1.03)

Then `node tools/otvaranie-audio.mjs build --music <out.wav>` normalises it into the manifest. Needs numpy, scipy and
ffmpeg (FFMPEG, imageio-ffmpeg or PATH).
"""
import argparse
import os
import shutil
import subprocess
import sys

import numpy as np
from scipy.signal import stft
from scipy.ndimage import uniform_filter1d


def ffmpeg():
    if os.environ.get('FFMPEG'):
        return os.environ['FFMPEG']
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        pass
    path = shutil.which('ffmpeg')
    if not path:
        sys.exit('ffmpeg not found: set FFMPEG, or pip install imageio-ffmpeg')
    return path


def decode(path, sr, channels):
    raw = subprocess.run([ffmpeg(), '-v', 'error', '-i', path, '-ac', str(channels), '-ar', str(sr), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    return x.reshape(-1, channels) if channels > 1 else x


# ------------------------------------------------------------------------------------------------------------ analyse
SR_A, N_FFT, HOP = 22050, 2048, 512


def beat_track(onset, period, tightness=100.0):
    """Dynamic-programming beat tracker (Ellis 2007): beats near `period` frames apart on strong onsets."""
    n = len(onset)
    cum = onset.copy()
    back = np.full(n, -1)
    window = np.arange(int(round(-2 * period)), int(round(-period / 2)) + 1)
    txcost = -tightness * np.log(-window / period) ** 2
    for i in range(n):
        idx = i + window
        ok = idx >= 0
        if not ok.any():
            continue
        cand = cum[idx[ok]] + txcost[ok]
        k = int(np.argmax(cand))
        cum[i] = onset[i] + cand[k]
        back[i] = idx[ok][k]
    tail = int(max(1, round(period)))
    beats = [n - tail + int(np.argmax(cum[-tail:]))]
    while back[beats[-1]] >= 0:
        beats.append(back[beats[-1]])
    return np.array(beats[::-1])


def features(path):
    x = decode(path, SR_A, 1)
    f, _, Z = stft(x, fs=SR_A, nperseg=N_FFT, noverlap=N_FFT - HOP, boundary=None, padded=False)
    S = np.abs(Z)
    fr = SR_A / HOP
    times = np.arange(S.shape[1]) / fr + (N_FFT / 2) / SR_A
    onset = np.concatenate([[0], np.maximum(0, np.diff(np.log1p(100 * S), axis=1)).sum(axis=0)])
    onset = np.maximum(onset - uniform_filter1d(onset, size=int(fr * 3)), 0)
    onset /= onset.std() + 1e-9
    oc = onset - onset.mean()
    ac = np.correlate(oc, oc, mode='full')[len(oc) - 1:]
    lags = np.arange(len(ac))
    bpm = np.where(lags > 0, 60 * fr / np.maximum(lags, 1), 0)
    prior = np.exp(-0.5 * (np.log2(np.maximum(bpm, 1) / 110) / 0.9) ** 2)
    lag = int(np.argmax(np.where((bpm >= 50) & (bpm <= 200), ac * prior, -np.inf)))
    beats = beat_track(onset, lag)
    bt = times[beats]
    # beats per bar: the onset periodicity at the beat level (3, 4, 6 or 8 beats)
    ob = onset[beats] - onset[beats].mean()
    acb = {l: float(np.dot(ob[:-l], ob[l:]) / (len(ob) - l)) for l in range(1, 33)}
    per_bar = max((3, 4, 6, 8), key=lambda m: np.mean([acb[k * m] for k in range(1, 33 // m + 1) if k * m <= 32]))
    sel = (f > 55) & (f < 5000)
    pc = np.round(69 + 12 * np.log2(f[sel] / 440)).astype(int) % 12
    P = S[sel] ** 2
    chroma = np.array([P[pc == k].sum(axis=0) for k in range(12)])
    edges = np.geomspace(60, 9000, 21)
    bands = np.array([np.log1p(1000 * (S[(f >= edges[k]) & (f < edges[k + 1])] ** 2).sum(axis=0)) for k in range(20)])
    C, T, loud = [], [], []
    for a, b in zip(beats[:-1], beats[1:]):
        c = chroma[:, a:b].mean(axis=1)
        C.append(c / (np.linalg.norm(c) + 1e-9))
        T.append(bands[:, a:b].mean(axis=1))
        loud.append(float(10 * np.log10((S[:, a:b] ** 2).sum(axis=0).mean() + 1e-12)))
    T = np.array(T)
    T = (T - T.mean(axis=0)) / (T.std(axis=0) + 1e-9)
    T = T / (np.linalg.norm(T, axis=1, keepdims=True) + 1e-9)
    F = np.hstack([np.sqrt(0.6) * np.array(C), np.sqrt(0.4) * T])
    return {'duration': len(x) / SR_A, 'tempo': 60 * fr / lag, 'beats': bt, 'per_bar': per_bar, 'F': F,
            'loud': np.array(loud)}


def analyse(args):
    a = features(args.track)
    bt, F, loud, per_bar, dur = a['beats'], a['F'], a['loud'], a['per_bar'], a['duration']
    B = len(F)
    period = float(np.median(np.diff(bt)))
    K = 12
    g = np.outer(np.hanning(2 * K), np.hanning(2 * K))
    sign = np.ones((2 * K, 2 * K))
    sign[:K, K:] = -1
    sign[K:, :K] = -1
    ker = g * sign

    def novelty(seq):
        return float(np.sum((seq @ seq.T) * ker))

    natural = np.array([novelty(F[i - K:i + K]) for i in range(K, B - K)])
    cands = []
    for lagb in range(per_bar * int(25 / (per_bar * period)), int(130 / period), per_bar):
        for it in range(K, B - lagb - K):
            jf = it + lagb
            if bt[jf] > 0.80 * dur:  # keep the finale whole
                continue
            pct = float(np.mean(natural < novelty(np.vstack([F[jf - K:jf], F[it:it + K]]))) * 100)
            step = abs(loud[jf - 1] - loud[it])
            cands.append((pct + 3 * step, pct, step, float(bt[jf]), float(bt[it])))
    cands.sort()
    best = []
    for c in cands:
        if all(abs(c[3] - b[3]) > 18 * period or abs(c[4] - b[4]) > 18 * period for b in best):
            best.append(c)
        if len(best) >= 30:
            break
    print(f"{args.track}: {dur:.2f} s, {a['tempo']:.1f} beats/min, {per_bar} beats per bar = --bar {per_bar * period:.3f}")
    print('smoothest bar-aligned jumps (from -> to, gain, junction novelty percentile, loudness step):')
    for _, pct, step, frm, to in best:
        print(f'  {frm:7.2f} -> {to:7.2f}  +{frm - to:6.2f} s  novelty {pct:5.1f}  step {step:.1f} dB')
    if args.gain:
        pairs = []
        for i, a1 in enumerate(best):
            for a2 in best[i + 1:]:
                first, second = sorted([a1, a2], key=lambda c: c[3])
                if second[3] < first[4] + 3:  # the second jump must come after the first one's landing
                    continue
                gain = (first[3] - first[4]) + (second[3] - second[4])
                if abs(gain - args.gain) <= 4:
                    pairs.append((first[0] + second[0], gain, first, second))
        pairs.sort()
        print(f'pairs adding about {args.gain:.0f} s:')
        for score, gain, p, q in pairs[:10]:
            print(f'  --jump {p[3]:.2f}:{p[4]:.2f} --jump {q[3]:.2f}:{q[4]:.2f}  (+{gain:.2f} s, score {score:.1f})')


# ------------------------------------------------------------------------------------------------------------- extend
SR = 44100


def onset_env(mono, hop=128, n_fft=1024):
    _, _, Z = stft(mono, fs=SR, nperseg=n_fft, noverlap=n_fft - hop, boundary=None, padded=False)
    return np.concatenate([[0], np.maximum(0, np.diff(np.log1p(100 * np.abs(Z)), axis=1)).sum(axis=0)]), hop


def refine(mono, frm, to, span=2.0, search=0.04):
    """Shift `to` by up to ±search s so that the onsets after it line up with those after `frm` (if they correlate)."""
    a = mono[int((frm - span) * SR):int((frm + span) * SR)]
    env_a, hop = onset_env(a)
    best, best_d = -np.inf, 0.0
    for d in np.arange(-search, search + 1e-9, hop / SR):
        b = mono[int((to + d - span) * SR):int((to + d - span) * SR) + len(a)]
        if len(b) < len(a):
            continue
        env_b, _ = onset_env(b)
        n = min(len(env_a), len(env_b))
        x, y = env_a[:n] - env_a[:n].mean(), env_b[:n] - env_b[:n].mean()
        c = float(np.dot(x, y) / (np.linalg.norm(x) * np.linalg.norm(y) + 1e-9))
        if c > best:
            best, best_d = c, float(d)
    return (to + best_d, best) if best >= 0.3 else (to, best)


def extend(args):
    x = decode(args.src, SR, 2)
    mono = x.mean(axis=1)
    n = int(round(args.bar * SR))
    th = np.linspace(0, np.pi / 2, n)[:, None]
    fade_out, fade_in = np.cos(th), np.sin(th)
    parts, cur = [], 0
    for spec in args.jump:
        frm, to = (float(v) for v in spec.split(':'))
        to, corr = refine(mono, frm, to)
        print(f'jump at {frm:.3f} s back to {to:.3f} s (onset correlation {corr:.2f}): +{frm - to:.2f} s')
        f0, t0 = int(round((frm - args.bar / 2) * SR)), int(round((to - args.bar / 2) * SR))
        if f0 <= cur:
            sys.exit(f'jump {spec}: it comes before the previous landing')
        parts += [x[cur:f0], x[f0:f0 + n] * fade_out + x[t0:t0 + n] * fade_in]
        cur = t0 + n
    parts.append(x[cur:])
    y = np.concatenate(parts)
    peak = np.abs(y).max()
    if peak > 0.999:
        y *= 0.999 / peak
    filt = ['-af', f'atempo={args.tempo}'] if args.tempo else []
    subprocess.run([ffmpeg(), '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', *filt,
                    '-c:a', 'pcm_s16le', args.out], input=y.astype(np.float32).tobytes(), check=True)
    total = len(y) / SR / (args.tempo or 1)
    print(f'{len(x) / SR:.2f} s -> {total:.2f} s: {args.out}')


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    sub = p.add_subparsers(dest='cmd', required=True)
    a = sub.add_parser('analyse')
    a.add_argument('track')
    a.add_argument('--gain', type=float)
    e = sub.add_parser('extend')
    e.add_argument('src')
    e.add_argument('out')
    e.add_argument('--bar', type=float, required=True)
    e.add_argument('--jump', action='append', required=True)
    e.add_argument('--tempo', type=float)
    args = p.parse_args()
    analyse(args) if args.cmd == 'analyse' else extend(args)


if __name__ == '__main__':
    main()
