"""Generates an original, license-free music bed for the pitch: a soft pad, a light plucked arpeggio and
a sub bass over a four-chord loop, with a simple reverb and fades. Settings: voice.json "music".
Usage: python music.py <seconds> <out.wav>   (the kokoro venv has numpy and soundfile)"""
import json, os, sys
import numpy as np, soundfile as sf

cfg = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "voice.json")))["music"]
SECONDS, OUT = float(sys.argv[1]), sys.argv[2]
SR = cfg["sampleRate"]
beat = 60 / cfg["bpm"]
chord_len = beat * cfg["beatsPerChord"]
n = int(SECONDS * SR)
t = np.arange(n) / SR
hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)
L, R = np.zeros(n), np.zeros(n)

def env(length, attack, release):
    e = np.ones(length)
    a, r = min(int(attack * SR), length), min(int(release * SR), length)  # a last chord can be cut short
    e[:a] = np.linspace(0, 1, a) if a else 1
    if r: e[-r:] *= np.linspace(1, 0, r)
    return e

k = 0
while k * chord_len < SECONDS:
    chord = cfg["chords"][k % len(cfg["chords"])]  # midi notes, lowest is the root
    s0 = int(k * chord_len * SR)
    length = min(int((chord_len + cfg["padRelease"]) * SR), n - s0)
    tt = np.arange(length) / SR
    # Pad: two slightly detuned sines per note plus a soft octave, overlapping into the next chord.
    pad = sum(np.sin(2 * np.pi * hz(m) * tt) + np.sin(2 * np.pi * hz(m) * 1.003 * tt) + 0.25 * np.sin(4 * np.pi * hz(m) * tt) for m in chord[1:])
    pad *= env(length, cfg["padAttack"], cfg["padRelease"]) * cfg["padGain"] / len(chord)
    L[s0:s0 + length] += pad; R[s0:s0 + length] += pad
    # Sub bass on the root.
    bass = np.sin(2 * np.pi * hz(chord[0] - 12) * tt) * env(length, 0.05, cfg["padRelease"]) * cfg["bassGain"]
    L[s0:s0 + length] += bass; R[s0:s0 + length] += bass
    # Arpeggio: eighth notes up the chord an octave higher, plucked (fast decay), panned left and right.
    step = beat / 2
    notes = [m + 12 for m in chord[1:]] + [chord[1] + 24]
    for i in range(int(round(chord_len / step))):
        p0 = s0 + int(i * step * SR)
        plen = min(int(cfg["pluckDecay"] * 4 * SR), n - p0)
        if plen <= 0: break
        pt = np.arange(plen) / SR
        f = hz(notes[i % len(notes)])
        pl = (np.sin(2 * np.pi * f * pt) + 0.3 * np.sin(4 * np.pi * f * pt)) * np.exp(-pt / cfg["pluckDecay"]) * cfg["pluckGain"]
        pl[: int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR))
        pan = 0.5 + 0.35 * (1 if i % 2 else -1)
        L[p0:p0 + plen] += pl * (1 - pan); R[p0:p0 + plen] += pl * pan
    k += 1

# Reverb: convolve with a decaying noise tail, mixed in.
rng = np.random.default_rng(7)
ir_len = int(cfg["reverbSeconds"] * SR)
ir = rng.standard_normal(ir_len) * np.exp(-np.arange(ir_len) / (ir_len / 5))
ir /= np.abs(ir).sum() / 8
def verb(x): return np.convolve(x, ir)[:n]
L = L + cfg["reverbMix"] * verb(L); R = R + cfg["reverbMix"] * verb(R)
fade = np.ones(n)
fi, fo = int(cfg["fadeIn"] * SR), int(cfg["fadeOut"] * SR)
fade[:fi] = np.linspace(0, 1, fi); fade[-fo:] = np.linspace(1, 0, fo)
out = np.stack([L * fade, R * fade], axis=1)
out /= np.abs(out).max() / 0.8
sf.write(OUT, out.astype(np.float32), SR)
print(f"music: {SECONDS:.1f}s at {cfg['bpm']} bpm")
