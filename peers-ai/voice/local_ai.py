# Peers AI local speech service: free, runs on this PC, no paid APIs.
#   POST /stt   body: 8 kHz mu-law audio of one sentence  -> {"text", "lang"}       (Whisper)
#   POST /tts   body: {"text", "lang"}                     -> 8 kHz mu-law audio     (IndicF5 for Indian languages, Kokoro for English)
#   GET  /health
# Start: .venv\Scripts\python local_ai.py   (port 8814, this PC only)
import glob, io, json, os, sys, threading, time, wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
# Whisper and the voice models share PyTorch's copy of the NVIDIA libraries (two copies crash).
os.environ['PATH'] = os.path.join(sys.prefix, 'Lib', 'site-packages', 'torch', 'lib') + os.pathsep + os.environ['PATH']
import torch  # noqa: E402,F401  (loads those libraries first)
os.environ.setdefault('HF_HUB_DISABLE_SYMLINKS_WARNING', '1')
import numpy as np

PORT = int(os.environ.get('LOCAL_AI_PORT', 8814))
LANGS = os.environ.get('LOCAL_AI_LANGS', 'en,hi,gu').split(',')  # languages callers may speak
gpu = threading.Lock()  # one voice at a time on the small graphics card
ears = threading.Lock()  # hearing has its own lock, so it never waits for a long voice reply

# ---- mu-law <-> float ----
_u = np.arange(256, dtype=np.int32) ^ 0xFF
_mag = (((_u & 0x0F) << 3) + 0x84) << ((_u >> 4) & 0x07)
MU_DEC = (np.where(_u & 0x80, 0x84 - _mag, _mag - 0x84) / 32768.0).astype(np.float32)

def mu_encode(x):
    x = np.clip(x, -1, 1) * 32635
    sign = np.where(x < 0, 0x80, 0)
    x = np.abs(x).astype(np.int32) + 0x84
    exp = np.clip(np.floor(np.log2(np.maximum(x, 1))).astype(np.int32) - 7, 0, 7)
    man = (x >> (exp + 3)) & 0x0F
    return (~(sign | (exp << 4) | man) & 0xFF).astype(np.uint8)

def resample(x, src, dst):
    if src == dst: return x.astype(np.float32)
    n = int(len(x) * dst / src)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)

# ---- hearing: Whisper ----
_whisper = None
def whisper():
    global _whisper
    if _whisper is None:
        from faster_whisper import WhisperModel
        dev = os.environ.get('LOCAL_AI_WHISPER_DEVICE', 'cuda')
        _whisper = WhisperModel(os.environ.get('LOCAL_AI_WHISPER', 'small'), device=dev, compute_type='int8' if dev == 'cpu' else 'int8_float16', cpu_threads=8)
    return _whisper

GU_WORDS = {'छे', 'चे', 'छो', 'थाए', 'ताए', 'क्यारे', 'केवी', 'रीते', 'मारे', 'मारुं', 'तमने', 'जो', 'बोलो', 'हतो', 'हती', 'शुं', 'शु', 'केम', 'तमे', 'तमारी', 'तमारे', 'हुं', 'मने', 'थाय', 'क्यारे', 'नथी', 'पण', 'अने', 'आप', 'करवुं', 'जोईए', 'सारुं', 'हा', 'ना', 'केटली', 'केटलुं', 'कोण'}

def stt(mulaw, hint=None):
    x = resample(MU_DEC[np.frombuffer(mulaw, dtype=np.uint8)], 8000, 16000)
    m = whisper()
    lang = hint if hint in LANGS else None
    if not lang:
        _, _, probs = m.detect_language(x)
        probs = dict(probs)
        lang = max(LANGS, key=lambda l: probs.get(l, 0))
    segs, _ = m.transcribe(x, language=lang, beam_size=1, vad_filter=True, condition_on_previous_text=False)
    text = ''.join(s.text for s in segs).strip()
    # Whisper often mistakes Gujarati for Hindi: common Gujarati words written in Hindi letters give it away.
    if lang == 'hi' and 'gu' in LANGS and len(GU_WORDS.intersection(text.replace('?', ' ').replace(',', ' ').replace('।', ' ').split())) + sum(text.count(e) for e in ('छे', ' चे', 'नी ', 'नो ', 'नु ', 'क्यारे')) >= 2:
        lang = 'gu'
    if lang == 'gu':  # Whisper often writes Gujarati in Devanagari letters: move them to Gujarati script
        text = ''.join(chr(ord(c) + 0x180) if 0x0900 <= ord(c) <= 0x097F else c for c in text)
    return text, lang

# ---- voice: IndicF5 (Indian languages), Kokoro (English) ----
VOICES = os.path.join(HERE, 'voices')  # <name>.wav + <name>.txt (what is said in the wav)
_f5 = None
def f5():
    global _f5
    if _f5 is None:
        import torch
        from safetensors.torch import load_file
        from f5_tts.model import DiT
        from f5_tts.infer.utils_infer import load_model, load_vocoder
        d = os.path.join(HERE, 'models', 'indicf5')
        cfg = dict(dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512, conv_layers=4)
        model = load_model(DiT, cfg, mel_spec_type='vocos', vocab_file=os.path.join(d, 'checkpoints', 'vocab.txt'))
        w = load_file(os.path.join(d, 'model.safetensors'))
        model.load_state_dict({k.split('ema_model._orig_mod.', 1)[1]: v for k, v in w.items() if k.startswith('ema_model._orig_mod.')}, strict=False)
        vocoder = load_vocoder(vocoder_name='vocos')
        vocoder.load_state_dict({k.split('vocoder._orig_mod.', 1)[1]: v for k, v in w.items() if k.startswith('vocoder._orig_mod.')}, strict=False)
        model.eval(); vocoder.eval()
        if os.environ.get('LOCAL_AI_F5_HALF', '0') == '1':  # half the memory, but garbles the voice on some cards: off by default
            model.transformer.to(torch.bfloat16)
        _f5 = (model, vocoder)
    return _f5

def voice_ref(name):
    for n in [name, 'default']:
        w = os.path.join(VOICES, f'{n}.wav')
        if n and os.path.exists(w):
            return w, open(w[:-4] + '.txt', encoding='utf-8').read().strip()
    raise RuntimeError('no voice sample in voice/voices (default.wav + default.txt)')

def voice_custom(name):  # a recorded voice (e.g. yours) other than the default sample
    return bool(name) and name != 'default' and os.path.exists(os.path.join(VOICES, f'{name}.wav'))

def tts_indic(text, voice):
    from f5_tts.infer.utils_infer import infer_process
    model, vocoder = f5()
    ref_wav, ref_text = voice_ref(voice)
    import torch
    with torch.autocast('cuda', dtype=torch.bfloat16):  # about 2x faster on small graphics cards
        wav, sr, _ = infer_process(ref_wav, ref_text, text, model, vocoder, mel_spec_type='vocos', speed=1.0, nfe_step=int(os.environ.get('LOCAL_AI_STEPS', 8)), show_info=lambda *a: None)
    return np.asarray(wav, dtype=np.float32), sr

_kokoro = {}
def tts_kokoro(text, code, voice):
    # Kokoro: small and fast. 'a' = English, 'h' = Hindi.
    if code not in _kokoro:
        from kokoro import KPipeline
        _kokoro[code] = KPipeline(lang_code=code, repo_id='hexgrad/Kokoro-82M')
    parts = [a for _, _, a in _kokoro[code](text, voice=voice)]
    return np.concatenate([np.asarray(p, dtype=np.float32) for p in parts]), 24000

def tts_english(text):
    return tts_kokoro(text, 'a', os.environ.get('LOCAL_AI_EN_VOICE', 'af_heart'))

def tts(text, lang, voice=None):
    indian = any(0x0900 <= ord(c) <= 0x0D7F for c in text)
    hindi = any(0x0900 <= ord(c) <= 0x097F for c in text) and not voice_custom(voice)
    if hindi and os.environ.get('LOCAL_AI_HINDI', 'kokoro') == 'kokoro':
        wav, sr = tts_kokoro(text, 'h', os.environ.get('LOCAL_AI_HI_VOICE', 'hf_alpha'))  # about 10x faster than IndicF5
    elif indian or (lang or '')[:2] in ('hi', 'gu', 'mr', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'or'):
        wav, sr = tts_indic(text, voice)
    else:
        wav, sr = tts_english(text)
    wav = wav / max(1e-3, float(np.max(np.abs(wav)))) * 0.8
    return mu_encode(resample(wav, sr, 8000)).tobytes()

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body, kind='application/json'):
        self.send_response(code); self.send_header('Content-Type', kind); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        if self.path.startswith('/health'):
            return self.send(200, json.dumps({'ok': True, 'langs': LANGS, 'voices': sorted(os.path.basename(f)[:-4] for f in glob.glob(VOICES + '/*.wav'))}).encode())
        self.send(404, b'{}')
    def do_POST(self):
        if self.client_address[0] not in ('127.0.0.1', '::1'): return self.send(403, b'{}')
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        q = dict(p.split('=', 1) for p in self.path.split('?', 1)[1].split('&') if '=' in p) if '?' in self.path else {}
        t = time.time()
        try:
            with (ears if self.path.startswith('/stt') else gpu):
                if self.path.startswith('/stt'):
                    text, lang = stt(body, q.get('lang'))
                    out = json.dumps({'text': text, 'lang': lang, 'ms': int((time.time() - t) * 1000)}, ensure_ascii=False).encode()
                    print(f'stt {lang} {time.time()-t:.1f}s: {text}', flush=True)
                    return self.send(200, out)
                if self.path.startswith('/tts'):
                    d = json.loads(body)
                    audio = tts(d['text'], d.get('lang'), d.get('voice'))
                    print(f'tts {time.time()-t:.1f}s for {len(audio)/8000:.1f}s audio: {d["text"][:60]}', flush=True)
                    return self.send(200, audio, 'application/octet-stream')
        except Exception as e:
            print('error:', e, flush=True)
            return self.send(500, json.dumps({'error': str(e)}).encode())
        self.send(404, b'{}')

if __name__ == '__main__':
    if '--warm' in sys.argv:
        whisper()
    print(f'Peers AI local speech on http://127.0.0.1:{PORT} (languages: {", ".join(LANGS)})', flush=True)
    ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
