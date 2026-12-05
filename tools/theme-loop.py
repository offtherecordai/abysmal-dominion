#!/usr/bin/env python3
"""
Build the music file the game plays (public/audio/theme.mp3) from the one-minute master WAV.

    python3 tools/theme-loop.py assets/audio/Abysmal_Dominion_Theme_Music.wav

The master is about a minute long, starts at full level and fades out at the end. This arranges it into a piece of
just under four minutes made of four movements, each cross-faded (equal power, 6 s) into the next:

    A  the theme as recorded
    B  the theme a perfect fourth lower and a third slower (deeper, wider)
    C  the theme with its own reverse laid underneath (swells instead of attacks)
    D  the opening half an octave down at half speed (a low drone that leads back to A)

Nothing new is composed: every second is the master, re-pitched, reversed or layered. The file is not faded at
either end; src/platform/audio.ts cross-fades its last XFADE seconds into its first when it loops.
Encoded as variable-bitrate MP3 (LAME quality 6): measured against the uncompressed arrangement it is as close as
128 kbps constant bitrate and about 15% smaller. Lower settings start to dull the shimmer above 12 kHz.
Needs numpy and ffmpeg (libmp3lame).
"""
import subprocess, sys, tempfile, wave
import numpy as np

XFADE_S = 6.0          # between movements, and (in the player) between the end and the start
BODY_S = 56.5          # the master before its own fade-out

w = wave.open(sys.argv[1]); sr, ch = w.getframerate(), w.getnchannels()
x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').reshape(-1, ch).astype(np.float64)
M = x[:int(BODY_S * sr)]

def speed(a, ratio):
    """Play `a` at `ratio` of its speed (tape-style: pitch drops with it)."""
    n = int(len(a) / ratio); pos = np.arange(n) * ratio
    return np.stack([np.interp(pos, np.arange(len(a)), a[:, c]) for c in range(a.shape[1])], axis=1)

A = M
B = speed(M, 2 ** (-5 / 12))
C = (M + 0.5 * M[::-1]) * 0.8
D = speed(M[:int(32 * sr)], 0.5)

X = int(XFADE_S * sr); t = np.linspace(0, np.pi / 2, X)[:, None]
out = A.copy()
for nxt in (B, C, D):
    out[-X:] = out[-X:] * np.cos(t) + nxt[:X] * np.sin(t)
    out = np.concatenate([out, nxt[X:]])
out = np.clip(out, -32767, 32767).astype('<i2')
with tempfile.NamedTemporaryFile(suffix='.wav') as tmp:
    o = wave.open(tmp.name, 'wb'); o.setnchannels(ch); o.setsampwidth(2); o.setframerate(sr); o.writeframes(out.tobytes()); o.close()
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', tmp.name, '-c:a', 'libmp3lame', '-q:a', '6', 'public/audio/theme.mp3'], check=True)
print(f'{len(out) / sr:.1f}s file; loops every {len(out) / sr - XFADE_S:.1f}s (THEME_XFADE = {XFADE_S} in src/platform/audio.ts)')
