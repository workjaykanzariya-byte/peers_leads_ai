"""Better Gujarati hearing for Maya on Modal. Whisper nearly always calls spoken Gujarati "Hindi", so the words decide.

The PC version (voice/local_ai.py) is not changed; maya_ai.py swaps this in on Modal only.
"""
import re
import time

# Gujarati words as Whisper writes them in Hindi letters. None of these is a normal Hindi word, so one is enough.
GUJARATI = set("""छे छो छूं छूँ छुं छुँ चूं शुं शूं शूच अत्यारे माहिती मने तमे तमें तमने तमारो तमारी तमारे तमारुं मारू मारुं मारे अमे अमने अमारी अमारो
केटली केटला केटलुं केटलो केवी केवो केम क्यारे जोईए जोइए थाए थाय थशे थे नथी अने पण करजो करो छीए कहो आवजो पछी पच्छी जोडाई धंधो धन्धो धंदो हतो हती सारुं""".split()) - {"करो", "कहो"}
HINDI = set("है हैं हूँ हूं नहीं क्या मुझे मैं में कैसे कैसा का की के को से और कौन कितनी कितना रहे रहा रही चाहिए मेरा मेरी हो जी ठीक अच्छा बोलिए बोलिये कीजिए".split())
MEMORY = 60  # seconds: a short unclear sentence right after Gujarati is taken as Gujarati too
last_gu = 0.0


# Whisper writes these polite lines when it hears only noise or silence.
INVENTED = {"thank you", "thank you very much", "thanks for watching", "thank you for watching", "you", "bye", "धन्यवाद", "આભાર"}


def invented(s):
    t = re.sub(r"[^\w\s\u0900-\u0AFF]", "", s.text).strip().lower()
    return t in INVENTED and (s.no_speech_prob > 0.2 or s.avg_logprob < -0.6)


# The names of the languages, as Whisper writes them.
LANGUAGE = re.compile("english|hindi|gujarati|gujrati|इंग्लिश|इंगलिश|अंग्रेज़ी|अंग्रेजी|हिंदी|हिन्दी|हिंदि|गुजराती", re.I)


def words(t):
    return set(re.sub(r"[?,.!।]", " ", t).split())


def to_gujarati(t):
    return "".join(chr(ord(c) + 0x180) if 0x0900 <= ord(c) <= 0x097F and c != "।" else c for c in t)


def is_gujarati(text, remembered=False):
    w = words(text)
    if w & HINDI and len(w & HINDI) >= len(w & GUJARATI):
        return False
    return bool(w & GUJARATI) or "जो ये छे" in text or (remembered and bool(re.search(r"[\u0900-\u097F]", text)))


def make(local_ai):
    import numpy as np

    def write(x, lang):
        segs = [s for s in local_ai.whisper().transcribe(x, language=lang, beam_size=1, vad_filter=True, condition_on_previous_text=False)[0]
                if not (s.no_speech_prob > 0.6 and s.avg_logprob < -0.5) and not invented(s)]
        score = sum(s.avg_logprob for s in segs) / len(segs) if segs else -9
        return "".join(s.text for s in segs).strip(), score

    def stt(mulaw, hint=None):
        global last_gu
        x = local_ai.resample(local_ai.MU_DEC[np.frombuffer(mulaw, dtype=np.uint8)], 8000, 16000)
        lang = hint if hint in local_ai.LANGS else None
        if not lang:
            probs = dict(local_ai.whisper().detect_language(x)[2])
            lang = max(local_ai.LANGS, key=lambda l: probs.get(l, 0))
        if hint in ("hi", "gu") and len(x) < 6 * 16000:
            # The call is kept in one language, but a short "speak in Hindi / English / Gujarati" may come in another one.
            probs = dict(local_ai.whisper().detect_language(x)[2])
            said = max(local_ai.LANGS, key=lambda l: probs.get(l, 0))
            if said != hint:
                text, _ = write(x, said)
                if LANGUAGE.search(text):
                    last_gu = 0.0
                    return text, said
        text, score = write(x, lang)
        if lang == "hi" and not hint and is_gujarati(text, time.time() - last_gu < MEMORY):
            lang = "gu"
            again, s2 = write(x, "gu")  # usually better spelling; kept only when Whisper is sure of it
            text = again if s2 > max(-0.3, score - 0.1) and re.search(r"[\u0A80-\u0AFF]", again) else to_gujarati(text)
        elif lang == "gu":
            text = to_gujarati(text)
        if lang == "gu":
            last_gu = time.time()
        elif text:
            last_gu = 0.0
        return text, lang

    return stt
