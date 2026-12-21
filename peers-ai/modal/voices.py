"""Indian voices to choose from on Modal: Genie, 3 women and 3 men. Each one speaks English, Hindi and Gujarati.

The base is Kokoro's Hindi voices (free, not copies of real people). For English, the American sounds are changed to the ones
Indian speakers use (see SOUNDS), so the accent is Indian. Gujarati is IndicF5, which speaks in the style of a short sample made
with the same voice, so one agent sounds alike in all languages.
"""
import os
import wave

import veena

SAMPLE = "नमस्ते, मैं पीयर्स ग्लोबल से बोल रही हूँ। हम उद्यमियों को एक साथ जोड़ते हैं, ताकि वे मिलकर आगे बढ़ सकें।"
SAMPLE_M = SAMPLE.replace("रही", "रहा")
# id: (Kokoro voices and how much of each, pitch, sample text for Gujarati; None = the sample in voice/voices)
VOICES = {
    # These three speak English and Hindi with Veena (see veena.py); what is written here is only the spare voice, should Veena fail.
    **{v: ({"hf_alpha": 1}, 1, SAMPLE) for v in veena.SPEAKERS},
    "genie": ({"hf_alpha": 1}, 1, None),
    "priya": ({"hf_alpha": 1}, 1, None),
    "asha": ({"hf_beta": 1}, 1, SAMPLE),
    "nisha": ({"hf_beta": .7, "af_heart": .3}, 1.07, SAMPLE),
    "arjun": ({"hm_omega": 1}, 1, SAMPLE_M),
    "rohan": ({"hm_psi": 1}, 1, SAMPLE_M),
    "kabir": ({"hm_psi": .7, "am_onyx": .3}, 1, SAMPLE_M),
}
# Optional, per voice: speed, lively (how much the pitch moves, 1 = as the model made it), tone (dB at a frequency, how wide).
# Genie is set to the pace and clearness of a good phone agent.
TUNE = {"genie": {"speed": 1.09, "lively": 1, "tone": [(150, -3, .8), (2000, 5, .8)]}}
SAME = {"maya": "priya"}  # the name used before
# Gujarati is spoken by IndicF5, which reads only Gujarati letters well: names in English letters came out rushed or wrong.
# So these are spelled the way they are said, in Gujarati letters, before speaking (longest first).
GU_SAY = [("Peers Global Unity", "પીઅર્સ ગ્લોબલ યુનિટી"), ("peersglobal.com", "પીઅર્સ ગ્લોબલ ડોટ કોમ"), ("Peers Global", "પીઅર્સ ગ્લોબલ"),
          ("Play Store", "પ્લે સ્ટોર"), ("App Store", "એપ સ્ટોર"), ("Google", "ગૂગલ"), ("WhatsApp", "વોટ્સએપ"), ("Android", "એન્ડ્રોઇડ"),
          ("iPhone", "આઈફોન"), ("Unity", "યુનિટી"), ("Peers", "પીઅર્સ"), ("Peer", "પીઅર"), ("Genie", "જીની"), ("AI", "એ આઈ"),
          ("OTP", "ઓ ટી પી"), ("SMS", "એસ એમ એસ"), ("CEO", "સી ઈ ઓ"), ("COO", "સી ઓ ઓ"), ("Referral", "રેફરલ"), ("Collaboration", "કોલાબોરેશન"),
          ("Circles", "સર્કલ્સ"), ("Circle", "સર્કલ"), ("Asks", "આસ્ક"), ("Ask", "આસ્ક"), ("app", "એપ"), ("App", "એપ"), ("download", "ડાઉનલોડ"),
          ("free", "ફ્રી"), ("profile", "પ્રોફાઇલ"), ("business", "બિઝનેસ"), ("online", "ઓનલાઇન"), ("Doctor", "ડોક્ટર"), ("Dr.", "ડોક્ટર"),
          ("Pravin Parmar", "પ્રવીણ પરમાર"), ("Vishal Parmar", "વિશાલ પરમાર"), ("Ahmedabad", "અમદાવાદ"), ("Install", "ઇન્સ્ટોલ"), ("install", "ઇન્સ્ટોલ"),
          ("OK", "ઓકે"), ("ok", "ઓકે"), ("Okay", "ઓકે"), ("okay", "ઓકે")]
GU_LETTERS = dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "એ બી સી ડી ઈ એફ જી એચ આઈ જે કે એલ એમ એન ઓ પી ક્યૂ આર એસ ટી યુ વી ડબલ્યુ એક્સ વાય ઝેડ".split()))
GU = {"steps": 8, "speed": 0.9, "ref": None}  # Gujarati: care per sentence (8 before), speaking speed, sample (None = the voice's own)
GU_TRY = {}  # for one test request only: other values to compare (set by /tts-live with "gu_try")


def gu_say(text):
    import re
    for a, b in GU_SAY:
        text = re.sub(rf"(?<![A-Za-z]){re.escape(a)}(?![A-Za-z])", b, text)
    text = re.sub(r"\b[A-Z]{2,5}\b", lambda m: " ".join(GU_LETTERS[c] for c in m.group(0)), text)  # other short capitals, letter by letter
    text = re.sub(r"[\"'“”‘’()\[\]*#_]", "", text)
    return re.sub(r"\s+", " ", text).strip()


FILES = sorted({f"voices/{v}.pt" for mix, _, _ in VOICES.values() for v in mix})
DIR = "/models/voice-samples/indian"

# American sound -> Indian sound, in this order. For example t and d with the tongue curled back, "th" as t/d, w like v, pure o and e.
SOUNDS = [("ɾ", "ʈ"), ("T", "ʈ"), ("ɜɹ", "əɹ"), ("A", "eː"), ("O", "oː"), ("θ", "tʰ"), ("ð", "#"), ("d", "ɖ"), ("#", "d"), ("t", "ʈ"), ("ʈʰ", "tʰ"),
          ("w", "ʋ"), ("v", "ʋ"), ("ɹ", "ɾ"), ("ʌ", "ə"), ("ˌ", ""), ("ᵊ", "ə"), ("ɑ", "ɔ"), ("pˈɪɾ", "pˈiɾ")]


def make(local_ai):
    """Same as local_ai.tts, plus the choice of voice."""
    import re
    import threading
    import numpy as np
    now = threading.local()  # how lively the voice being made in this thread is
    old_ref, old = local_ai.voice_ref, local_ai.tts
    packs, english = {}, []

    def kokoro(text, lang, name):
        mix, pitch, _ = VOICES[name]
        if "h" not in local_ai._kokoro:
            local_ai.tts_kokoro("नमस्ते", "h", "hf_alpha")
        hindi = local_ai._kokoro["h"]
        guide = hindi.model.predictor
        if not hasattr(guide, "plain"):
            guide.plain = guide.F0Ntrain

            def livelier(*a, **k):
                f0, loud = guide.plain(*a, **k)
                by, on = getattr(now, "lively", 1), f0 > 60  # only where there is a voiced sound
                if by != 1 and on.any():
                    middle = f0[on].log().mean()
                    f0 = f0.clone()
                    f0[on] = (middle + (f0[on].log() - middle) * by).exp().clamp(90, 420)
                return f0, loud
            guide.F0Ntrain = livelier
        tune = TUNE.get(name, {})
        now.lively = tune.get("lively", 1)
        if name not in packs:
            packs[name] = sum(hindi.load_voice(v) * part for v, part in mix.items())
        speed = tune.get("speed", 1) / pitch
        if lang == "h":
            parts = [r.audio for r in hindi(text, voice=packs[name], speed=speed)]
        else:
            if not english:
                from kokoro import KPipeline
                english.append(KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M", model=hindi.model))
            parts = []
            for piece in re.findall(r".{1,220}(?:\s|$)|\S{1,220}", text.strip()) or [text]:  # Kokoro takes about 500 sounds at once
                _, words = english[0].g2p(piece)
                sounds = "".join((w.phonemes or "") + w.whitespace for w in words)
                for a, b in SOUNDS:
                    sounds = sounds.replace(a, b)
                parts += [r.audio for r in english[0].generate_from_tokens(sounds, voice=packs[name], speed=speed)]
        return np.concatenate([np.asarray(p, dtype=np.float32) for p in parts if p is not None]), int(24000 * pitch)

    def ref(name):
        name = SAME.get(name, name)
        mine = f"{DIR}/{name}-f.wav"  # chosen samples in her own woman's voice (the first ones were made before the voice fix and came out male)
        if os.path.exists(mine) and os.path.exists(mine[:-4] + ".txt"):
            return mine, open(mine[:-4] + ".txt", encoding="utf-8").read().strip()
        if VOICES.get(name, (0, 0, None))[2]:
            w = f"{DIR}/{name}.wav"
            if not os.path.exists(w):
                os.makedirs(DIR, exist_ok=True)
                if name in veena.SPEAKERS:
                    x, sr = np.frombuffer(b"".join(veena.stream(SAMPLE, name)), "<i2").astype(np.float32) / 32768, 16000
                else:
                    x, sr = kokoro(VOICES[name][2], "h", name)
                with wave.open(w, "wb") as f:
                    f.setnchannels(1), f.setsampwidth(2), f.setframerate(sr)
                    f.writeframes((np.clip(x / max(1e-3, np.abs(x).max()) * 0.8, -1, 1) * 32767).astype("<i2").tobytes())
            return w, VOICES[name][2]
        return old_ref(None if name in VOICES else name)

    local_ai.voice_ref = ref

    def gujarati_voice(text, voice):
        import torch
        from f5_tts.infer.utils_infer import infer_process
        o = {**GU, **GU_TRY}
        model, vocoder = local_ai.f5()
        w, said = (f"{DIR}/{o['ref']}.wav", open(f"{DIR}/{o['ref']}.txt", encoding="utf-8").read().strip()) if o["ref"] else ref(voice)
        with torch.autocast("cuda", dtype=torch.bfloat16):
            wav, sr, _ = infer_process(w, said, text, model, vocoder, mel_spec_type="vocos", speed=float(o["speed"]), nfe_step=int(o["steps"]), show_info=lambda *a: None)
        return np.asarray(wav, dtype=np.float32), sr
    f5 = local_ai.f5

    def f5_small():
        """Half the memory for IndicF5. Only the layers that already calculate in half precision are stored that way, so it sounds the same."""
        import torch
        fresh = local_ai._f5 is None
        pair = f5()
        if fresh:
            for m in pair[0].transformer.modules():
                if isinstance(m, torch.nn.Linear):
                    m.to(torch.bfloat16)
            torch.cuda.empty_cache()
        return pair

    local_ai.f5 = f5_small

    def clean(wav, sr, rate, tone=()):
        """To the wanted rate with a proper filter (without one, the high sounds fold back as hiss), at an even loudness."""
        import torch
        import torchaudio.functional as F
        x = F.highpass_biquad(torch.from_numpy(np.ascontiguousarray(wav, dtype=np.float32)), sr, 80.0)
        x = F.treble_biquad(x, sr, 3.0, 3000.0)  # a little clearer on a phone
        for hz, db, wide in tone:
            x = F.equalizer_biquad(x, sr, float(hz), float(db), wide)
        x = F.resample(x, sr, rate, lowpass_filter_width=32, rolloff=0.95).numpy()
        n = rate // 50  # loudness of the spoken parts only, in 20 ms steps
        level = np.sqrt((x[:len(x) // n * n].reshape(-1, n) ** 2).mean(1) + 1e-12) if len(x) >= n else np.array([1.0])
        x = x * 0.2 / max(1e-4, float(np.sqrt((level[level > level.max() * 0.1] ** 2).mean())))
        over = np.abs(x) > 0.6  # round off only the highest peaks
        x[over] = np.sign(x[over]) * (0.6 + 0.35 * np.tanh((np.abs(x[over]) - 0.6) / 0.35))
        return x

    def tts(text, lang, voice=None, rate=8000):
        """rate 8000: mu-law, as before. rate 16000: HD, 16-bit sound."""
        voice = SAME.get(voice, voice)
        if voice not in VOICES:
            if rate == 8000:
                return old(text, lang, voice)
            voice = "priya"
        hindi = any(0x0900 <= ord(c) <= 0x097F for c in text)
        gujarati = not hindi and any(0x0980 <= ord(c) <= 0x0D7F for c in text)
        if voice in veena.SPEAKERS and not gujarati and rate == 16000:
            try:
                return b"".join(veena.stream(text, voice))
            except Exception as e:
                print("Veena failed, using the spare voice:", e, flush=True)
        if hindi or not any(0x0980 <= ord(c) <= 0x0D7F for c in text):
            wav, sr = kokoro(text, "h" if hindi else "a", voice)
        else:
            wav, sr = gujarati_voice(gu_say(text), voice)
        x = clean(wav, sr, rate, TUNE.get(voice, {}).get("tone", ()))
        return local_ai.mu_encode(x).tobytes() if rate == 8000 else (x * 32767).astype("<i2").tobytes()

    return tts
