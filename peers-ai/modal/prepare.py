"""Once: saves all the models on Modal's disk. Uses no GPU.   modal run prepare.py"""
import os
import subprocess
import time

import modal

from common import MODEL, WHISPER, disk, image
from voices import FILES

app = modal.App("maya-prepare")


@app.function(image=image, volumes={"/models": disk}, timeout=3600, cpu=2, memory=8192)
def download():
    p = subprocess.Popen(["ollama", "serve"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(4)
    subprocess.run(["ollama", "pull", MODEL], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    p.terminate()
    p.wait()
    print("brain saved")
    from faster_whisper import download_model
    from huggingface_hub import hf_hub_download, snapshot_download
    download_model(WHISPER)
    snapshot_download("hexgrad/Kokoro-82M", allow_patterns=["*.json", "*.pth", *FILES])
    for f in ("config.yaml", "pytorch_model.bin"):
        hf_hub_download("charactr/vocos-mel-24khz", f)
    print("hearing and voices saved", os.listdir("/models"))
    disk.commit()

@app.function(image=image, volumes={"/models": disk}, timeout=900, cpu=4, memory=12288)
def check():
    """Speaks and listens once in each language without a GPU (slow): proves the software and files are right."""
    import sys
    os.environ["LOCAL_AI_WHISPER_DEVICE"] = "cpu"
    os.environ["LOCAL_AI_STEPS"] = "8"
    sys.path.insert(0, "/app")
    import local_ai
    for text, lang in (("Hello, I am Maya from Peers Global.", "en"), ("नमस्ते, मैं माया बोल रही हूँ।", "hi"), ("નમસ્તે, હું માયા બોલું છું.", "gu")):
        t = time.time()
        audio = local_ai.tts(text, lang)
        print(lang, f"voice ok, {len(audio) / 8000:.1f}s of sound in {time.time() - t:.0f}s, heard back as:", local_ai.stt(audio))


@app.function(image=image, volumes={"/models": disk}, timeout=600, cpu=2, memory=4096)
def more_voices():
    """Adds the voices listed in voices.py without downloading the brain again."""
    from huggingface_hub import snapshot_download
    print(snapshot_download("hexgrad/Kokoro-82M", allow_patterns=["*.json", "*.pth", *FILES]))
    disk.commit()


@app.local_entrypoint()
def main():
    download.remote()
