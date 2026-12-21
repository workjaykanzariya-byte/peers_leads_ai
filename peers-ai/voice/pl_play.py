# Plays the agent's voice into the virtual cable for Phone Link calls.
# stdin: raw 8 kHz mu-law audio (the same bytes the phone stream carries), or with "hd" as argument: 16 kHz, 16-bit sound.
# The audio goes ONLY to the device whose name contains DEVICE (default "CABLE Input"),
# never to the PC speakers. Phone Link takes "CABLE Output" as its microphone, so the person on the call hears it.
import sys, threading, os
import numpy as np
import sounddevice as sd

DEVICE = os.environ.get('PL_OUT', 'CABLE Input')
RATE = 48000
UP = RATE // 8000
HD = 'hd' in sys.argv[1:]

def find_device():
    for i, d in enumerate(sd.query_devices()):
        api = sd.query_hostapis(d['hostapi'])['name']
        if 'WASAPI' in api and DEVICE.lower() in d['name'].lower() and d['max_output_channels'] > 0:
            return i, d['max_output_channels']
    for i, d in enumerate(sd.query_devices()):
        if DEVICE.lower() in d['name'].lower() and d['max_output_channels'] > 0:
            return i, d['max_output_channels']
    raise SystemExit(f'output device not found: {DEVICE}')

# mu-law decode table
u = np.arange(256, dtype=np.int32) ^ 0xFF
sign, exp, man = u & 0x80, (u >> 4) & 0x07, u & 0x0F
mag = ((man << 3) + 0x84) << exp
TABLE = (np.where(sign != 0, 0x84 - mag, mag - 0x84) / 32768.0).astype(np.float32)

buf = np.zeros(0, dtype=np.float32)
lock = threading.Lock()

def hd_reader():
    # 16 kHz -> 48 kHz with a smooth filter, so no extra sounds are added.
    global buf
    inp = sys.stdin.buffer
    k = np.arange(-72, 73)
    fir = (np.sinc(k / 3 * 0.96) * 0.96 * np.kaiser(len(k), 7)).astype(np.float32)
    past, odd = np.zeros(len(fir) - 1, dtype=np.float32), b''
    while True:
        chunk = inp.read1(6400)
        if not chunk:
            os._exit(0)
        chunk = odd + chunk
        odd = chunk[len(chunk) // 2 * 2:]
        pcm = np.frombuffer(chunk[:len(chunk) // 2 * 2], dtype='<i2').astype(np.float32) / 32768
        wide = np.zeros(len(pcm) * 3, dtype=np.float32)
        wide[::3] = pcm
        wide = np.concatenate([past, wide])
        past = wide[len(wide) - len(fir) + 1:]
        up = np.convolve(wide, fir, 'valid').astype(np.float32)
        with lock:
            buf = np.concatenate([buf, up])

def reader():
    global buf
    inp = sys.stdin.buffer
    while True:
        chunk = inp.read1(1600) if hasattr(inp, 'read1') else inp.read(160)
        if not chunk:
            os._exit(0)
        pcm = TABLE[np.frombuffer(chunk, dtype=np.uint8)]
        # 8 kHz -> 48 kHz, linear interpolation
        x = np.arange(len(pcm) * UP) / UP
        up = np.interp(x, np.arange(len(pcm)), pcm).astype(np.float32)
        with lock:
            buf = np.concatenate([buf, up])

def callback(out, frames, _t, _s):
    global buf
    with lock:
        n = min(frames, len(buf))
        out[:n, :] = buf[:n, None]
        out[n:, :] = 0
        buf = buf[n:]

dev, ch = find_device()
threading.Thread(target=hd_reader if HD else reader, daemon=True).start()
with sd.OutputStream(device=dev, samplerate=RATE, channels=min(ch, 2), dtype='float32', callback=callback, blocksize=960):
    print(f'playing into {sd.query_devices(dev)["name"]}', flush=True)
    threading.Event().wait()
