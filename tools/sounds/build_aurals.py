#!/usr/bin/env python3
"""
The cockpit's aural alerts and the terminal's PA chime, synthesised to files.

    python3 tools/sounds/build_aurals.py            # writes assets/sounds/aural/
    python3 tools/sounds/build_aurals.py --listen D  # and copies each clip to D for a person to press play

NOTHING IS PLAYED. Every clip is built from what the real device is (a solenoid
clacker, a motor with an eccentric weight, a reed in a tube, a struck chime
bar) with numpy, written as a WAV, and encoded to AAC in an .m4a with macOS's
own afconvert, the one format every iPad's Safari decodes. Then each one is
decoded back with ffmpeg and measured (length, RMS, peak, the strongest tone,
and for a loop the join), and the numbers go in report.json.

No recording and no voice is in any of these: they are original synthesis, so
they are the project's own (MIT, like the code). A real recording can replace
any slot later: same name in manifest.json, the game does not care.

Deterministic: one seeded generator, so a rebuild is byte-for-byte the same
audio (the AAC encoder may still differ by a byte or two between macOS versions).
"""
import json, os, shutil, subprocess, sys
import numpy as np

SR = 44100
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'sounds', 'aural')
FF = shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg'
rng = np.random.default_rng(83)


def t_of(sec):
    return np.arange(int(round(sec * SR))) / SR


def band(x, lo, hi):
    """Brick-ish band-pass by FFT with soft 1/3-octave skirts."""
    n = len(x)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    m = np.ones_like(f)
    if lo:
        m *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4)
    if hi:
        m *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(X * m, n)


def damped(f, dur, decay, phase=0.0):
    t = t_of(dur)
    return np.sin(2 * np.pi * f * t + phase) * np.exp(-t / decay)


def place(buf, snd, at):
    i = int(round(at * SR)) % len(buf)
    end = i + len(snd)
    if end <= len(buf):
        buf[i:end] += snd
    else:  # a loop: what runs off the end comes round to the start
        k = len(buf) - i
        buf[i:] += snd[:k]
        buf[: end - len(buf)] += snd[k:]


def norm_rms(x, db):
    r = np.sqrt(np.mean(x ** 2)) + 1e-12
    return x * (10 ** (db / 20) / r)


def fade(x, a=0.004, b=0.04):
    x = x.copy()
    ia, ib = int(a * SR), int(b * SR)
    if ia:
        x[:ia] *= np.linspace(0, 1, ia)
    if ib:
        x[-ib:] *= np.linspace(1, 0, ib) ** 2
    return x


def reed(f0, dur, bright=1.0, breath=0.04, vib=0.0, vib_hz=5.0):
    """A free reed: a pulse-like wave (strong odd and even harmonics, falling ~1/n),
    a little pitch wander and the air noise through it."""
    t = t_of(dur)
    inst = f0 * (1 + vib * np.sin(2 * np.pi * vib_hz * t))
    ph = 2 * np.pi * np.cumsum(inst) / SR
    y = np.zeros_like(t)
    for n in range(1, 14):
        if f0 * n > 9000:
            break
        y += np.sin(n * ph) * (1.0 / n ** (1.25 / bright)) * (1.0 if n < 4 else 0.8)
    air = band(rng.standard_normal(len(t)), f0 * 0.8, f0 * 4) * breath
    return y + air * (1 + 0.5 * np.sin(ph))


def chime(f0, dur, decay=0.45, parts=((1, 1), (2.0, 0.22), (2.76, 0.16), (5.4, 0.05)), strike=0.002):
    """A struck bar: a fundamental and the partials that make it a chime, each dying faster the higher it is."""
    t = t_of(dur)
    y = np.zeros_like(t)
    for mul, g in parts:
        y += g * np.sin(2 * np.pi * f0 * mul * t) * np.exp(-t / (decay / mul ** 0.6))
    a = int(strike * SR)
    y[:a] *= np.linspace(0, 1, a)
    return y


# --------------------------------------------------------------------------
# The clips. Each returns (samples, meta). A loop's samples are exactly one
# period long; write() adds a run-in and run-out taken from the loop itself.
# --------------------------------------------------------------------------

def clacker():
    """Boeing-style overspeed clacker: a solenoid hammer striking a metal frame,
    about 8 times a second while over Vmo/Mmo. Each stroke is the strike (a hard,
    broadband tick ringing at the frame's few modes) and the softer return."""
    rate, period = 8.0, 2.0
    buf = np.zeros(int(period * SR))
    for k in range(int(rate * period)):
        at = k / rate + rng.normal(0, 0.0015)
        hit = np.zeros(int(0.06 * SR))
        for f, d, g in ((1180, 0.010, 1.0), (2450, 0.007, 0.7), (3900, 0.005, 0.45), (640, 0.016, 0.5)):
            s = damped(f * (1 + rng.normal(0, 0.01)), 0.06, d, rng.uniform(0, 6.28)) * g
            hit += s
        tick = band(rng.standard_normal(int(0.004 * SR)), 1500, 9000) * np.linspace(1, 0, int(0.004 * SR)) ** 2
        hit[: len(tick)] += tick * 1.4
        back = np.zeros_like(hit)
        j = int(0.024 * SR)
        back[j:] = hit[: len(hit) - j] * 0.35
        place(buf, (hit + back) * (1 + rng.normal(0, 0.05)), at)
    return norm_rms(buf, -17), dict(loop=True, gain=0.9, what='overspeed clacker, 8 strokes/s')


def shaker():
    """Stick shaker: an electric motor spinning an eccentric weight on the control
    column, about 24 revolutions a second. The column shakes (a low thrum at the
    turning rate and its harmonics) and the linkage rattles once a turn."""
    rate, period = 24.0, 1.0
    t = t_of(period)
    thrum = sum(np.sin(2 * np.pi * rate * n * t + n) / n ** 0.9 for n in range(1, 9))
    buf = np.zeros(len(t))
    for k in range(int(rate * period)):
        r = band(rng.standard_normal(int(0.03 * SR)), 180, 1600) * np.exp(-t_of(0.03) / 0.007)
        place(buf, r * (0.8 + 0.4 * rng.random()), k / rate + rng.normal(0, 0.0008))
    motor = band(rng.standard_normal(len(t)), 300, 2400) * 0.08
    y = thrum * 0.5 + buf * 2.2 + motor
    return norm_rms(y, -16), dict(loop=True, gain=0.9, what='stick shaker, 24 Hz motor + column rattle')


def stall_horn():
    """A light aircraft's stall warner: a reed in a tube in the wing's leading edge,
    blown by the suction as the wing nears the stall. A single steady reedy wail
    with breath in it (a harmonica's reed, not a buzzer)."""
    period = 1.0
    y = reed(1050.0, period, bright=1.1, breath=0.06, vib=0.006, vib_hz=5.0)
    return norm_rms(y, -18), dict(loop=True, gain=0.85, what='reed stall horn, 1050 Hz')


def gear_horn():
    """A retractable light aircraft's gear-up warning: an electric horn, on and off
    about twice a second, while the throttle is back with the wheels up."""
    period = 1.0
    buf = np.zeros(int(period * SR))
    for k in range(2):
        tone = reed(392.0, 0.25, bright=1.6, breath=0.02)
        tone = band(tone, 250, 4000)
        place(buf, fade(tone, 0.006, 0.02), k * 0.5)
    return norm_rms(buf, -20), dict(loop=True, gain=0.8, what='gear-up warning horn, 2 Hz')


def crc():
    """Airbus master warning, the Continuous Repetitive Chime: a struck chime, about
    two and a half a second, for as long as a red warning is up."""
    period, n = 1.2, 3
    buf = np.zeros(int(period * SR))
    for k in range(n):
        place(buf, chime(1320, 0.4, decay=0.22), k * period / n)
    return norm_rms(buf, -19), dict(loop=True, gain=0.8, what='continuous repetitive chime')


def single_chime():
    """Airbus master caution, the Single Chime: one soft strike for an amber caution."""
    y = chime(1320, 1.1, decay=0.42)
    return norm_rms(fade(y, 0.002, 0.15), -22), dict(gain=0.8, what='single chime')


def cavalry():
    """Airbus autopilot disconnect, the "cavalry charge": a short rising bugle call in
    an electronic square tone, sounded twice (about 1.5 s)."""
    notes = [(784, 0.11), (1047, 0.11), (1319, 0.11), (1568, 0.30)]
    one = []
    for f, d in notes:
        t = t_of(d)
        sq = sum(np.sin(2 * np.pi * f * n * t) / n for n in (1, 3, 5, 7))
        one.append(fade(sq, 0.004, 0.02))
    call = np.concatenate(one)
    gap = np.zeros(int(0.06 * SR))
    y = np.concatenate([call, gap, call])
    y = band(y, 300, 6000)
    return norm_rms(fade(y, 0.002, 0.06), -20), dict(gain=0.8, what='cavalry charge (A/P disconnect)')


def wailer():
    """Boeing autopilot disconnect, the wailer: a tone sweeping up and down a few
    times a second for about two seconds."""
    dur = 2.0
    t = t_of(dur)
    f = 950 + 200 * np.sin(2 * np.pi * 3.0 * t)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) + 0.3 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph)
    return norm_rms(fade(y, 0.01, 0.15), -21), dict(gain=0.8, what='A/P disconnect wailer')


def fire_bell():
    """The engine fire bell: an electric bell's hammer striking a gong about 16 times
    a second, so the strokes run together into one ringing (about 1 s)."""
    dur = 1.0
    buf = np.zeros(int((dur + 0.4) * SR))
    for k in range(int(dur * 16)):
        g = chime(1040, 0.4, decay=0.35, parts=((1, 1), (2.76, 0.5), (5.4, 0.25), (8.93, 0.1)), strike=0.0008)
        place(buf, g * (0.85 + 0.3 * rng.random()), k / 16)
    return norm_rms(fade(buf, 0.002, 0.25), -20), dict(gain=0.75, what='engine fire bell')


def rotor_horn():
    """A helicopter's low rotor RPM horn: a steady electric horn while the rotor is
    below about 95 % (the R44's and the Bell 206/407's kind)."""
    period = 1.0
    y = band(reed(600.0, period, bright=1.5, breath=0.015), 300, 5000)
    return norm_rms(y, -19), dict(loop=True, gain=0.8, what='low rotor RPM horn, 600 Hz steady')


def fighter_tone():
    """A fast jet's overspeed tone: a high beep pulsed five times a second in the headset."""
    period = 1.0
    buf = np.zeros(int(period * SR))
    for k in range(5):
        t = t_of(0.1)
        b = np.sin(2 * np.pi * 1600 * t) + 0.2 * np.sin(2 * np.pi * 3200 * t)
        place(buf, fade(b, 0.004, 0.012), k * 0.2)
    return norm_rms(buf, -21), dict(loop=True, gain=0.75, what='overspeed tone, 1600 Hz pulsed 5/s')


def pa_chime():
    """A terminal's PA chime before an announcement: three soft ascending notes on a
    vibraphone-like bar. There are no words after it: the game has no announcer."""
    buf = np.zeros(int(2.6 * SR))
    for k, f in enumerate((784.0, 987.8, 1174.7)):
        n = chime(f, 1.8, decay=0.9, parts=((1, 1), (4.0, 0.12), (10.0, 0.03)))
        t = t_of(1.8)
        n *= 1 + 0.12 * np.sin(2 * np.pi * 5.5 * t)  # the vibraphone's motor
        place(buf, n, k * 0.42)
    return norm_rms(fade(buf, 0.002, 0.4), -23), dict(gain=0.7, what='terminal PA chime, three notes, no words')


CLIPS = {
    'clacker': clacker,
    'shaker': shaker,
    'stall-horn': stall_horn,
    'gear-horn': gear_horn,
    'crc': crc,
    'single-chime': single_chime,
    'cavalry': cavalry,
    'wailer': wailer,
    'fire-bell': fire_bell,
    'rotor-horn': rotor_horn,
    'fighter-tone': fighter_tone,
    'pa-chime': pa_chime,
}

# --------------------------------------------------------------------------


def write(name, y, meta):
    pre, post = 0.25, 0.35
    if meta.get('loop'):
        body = y
        y = np.concatenate([body[-int(pre * SR):], body, body[: int(post * SR)]])
        meta['start'] = pre
        meta['end'] = round(pre + len(body) / SR, 6)
    pk = np.abs(y).max()
    if pk > 0.89:
        y = y * 0.89 / pk
    wav = os.path.join(OUT, name + '.wav')
    out = os.path.join(OUT, name + '.m4a')
    subprocess.run([FF, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', wav],
                   input=y.astype(np.float32).tobytes(), check=True)
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '64000', '-c', '1', wav, out], check=True)
    os.remove(wav)
    return out


def decode(path):
    a = [FF, '-v', 'error', '-nostdin', '-i', path, '-vn', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(a, capture_output=True, check=True).stdout, dtype=np.float32).copy()


def measure(y):
    r = np.sqrt(np.mean(y ** 2)) + 1e-12
    P = np.abs(np.fft.rfft(y * np.hanning(len(y)))) ** 2
    f = np.fft.rfftfreq(len(y), 1 / SR)
    return dict(seconds=round(len(y) / SR, 3), rms_db=round(float(20 * np.log10(r)), 1),
                peak_db=round(float(20 * np.log10(np.abs(y).max() + 1e-12)), 1),
                strongest_hz=int(f[np.argmax(P[1:]) + 1]), centroid_hz=int((P * f).sum() / P.sum()))


def main():
    os.makedirs(OUT, exist_ok=True)
    listen = None
    if '--listen' in sys.argv:
        listen = sys.argv[sys.argv.index('--listen') + 1]
        os.makedirs(listen, exist_ok=True)
    slots, report = {}, {}
    for name, fn in CLIPS.items():
        y, meta = fn()
        out = write(name, y, meta)
        d = decode(out)
        m = measure(d)
        if meta.get('loop'):
            # Periodic across the join: the run-out after `end` must be the same audio as
            # what follows `start` (whatever the decoder's own start delay), so a looping
            # player hears no seam. Relative error of 0.2 s either side, in dB below the signal.
            a, b, w = int(meta['start'] * SR), int(meta['end'] * SR), int(0.2 * SR)
            err = np.sqrt(np.mean((d[a:a + w] - d[b:b + w]) ** 2)) + 1e-12
            ref = np.sqrt(np.mean(d[a:a + w] ** 2)) + 1e-12
            m['seam_db'] = round(float(20 * np.log10(err / ref)), 1)
        m['bytes'] = os.path.getsize(out)
        report[name] = m
        slot = {'file': name + '.m4a', 'gain': meta['gain'], 'bus': 'alerts', 'what': meta['what']}
        if meta.get('loop'):
            slot.update(loop=True, start=meta['start'], end=meta['end'])
        slots[name] = slot
        if listen:
            shutil.copy(out, os.path.join(listen, name + '.m4a'))
        print(f"{name:13s} {m['seconds']:5.2f}s rms {m['rms_db']:6.1f} peak {m['peak_db']:5.1f} "
              f"tone {m['strongest_hz']:5d} Hz {m['bytes']:6d} B" + (f"  seam {m['seam_db']} dB" if 'seam_db' in m else ''))
    man = {
        'note': 'Cockpit aural alerts and the PA chime: original synthesis by tools/sounds/build_aurals.py. '
                'Voice slots (voice.*) are empty until the owner-approved callout voice clips exist; '
                'see src/features/aural.js VOICE_LINES for the list.',
        'slots': slots,
    }
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump(man, f, indent=1)
        f.write('\n')
    with open(os.path.join(os.path.dirname(__file__), 'aurals-report.json'), 'w') as f:
        json.dump(report, f, indent=1)
        f.write('\n')
    total = sum(r['bytes'] for r in report.values())
    print(f'{len(report)} clips, {total} B')


if __name__ == '__main__':
    main()
