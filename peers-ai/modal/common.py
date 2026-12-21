"""Shared by prepare.py and maya_ai.py: the software and the disk for Maya on Modal."""
import pathlib

import modal

MODEL = "gemma4:26b-a4b-it-qat"
BRAIN = "genie-brain"  # the same brain without its picture-reading part, which a phone agent never uses (saves 1.3 GB)
WHISPER = "large-v3-turbo"  # much better ears than the 'small' one on the PC
disk = modal.Volume.from_name("maya-models", create_if_missing=True)
VOICE = pathlib.Path(__file__).parent.parent / "voice"

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("curl", "zstd", "pciutils", "git", "ffmpeg", "espeak-ng", "libsndfile1")
    .run_commands("curl -fsSL https://ollama.com/install.sh | sh")
    .pip_install("torch==2.6.0", "torchaudio==2.6.0", "numpy==1.26.4", "setuptools==78.1.0")
    .pip_install("faster-whisper==1.2.1", "kokoro==0.9.4", "misaki[en]==0.9.4", "transformers==5.24.1", "x-transformers==2.31.20",
                 "datasets==2.21.0", "pandas==3.0.6", "pyarrow==17.0.0",
                 "git+https://github.com/ai4bharat/IndicF5.git@13f7c4d627cc10111aea8fe9c0039462cacacdc7",
                 "https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl")
    .pip_install("snac==1.2.1")
    .env({"HF_HOME": "/models/hf", "OLLAMA_MODELS": "/models/ollama", "OLLAMA_HOST": "127.0.0.1:11434", "OLLAMA_KEEP_ALIVE": "-1",
          "OLLAMA_CONTEXT_LENGTH": "24576", "OLLAMA_NUM_PARALLEL": "1", "OLLAMA_FLASH_ATTENTION": "1",
          "LOCAL_AI_WHISPER": WHISPER, "LOCAL_AI_STEPS": "8", "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True", "PYTHONIOENCODING": "utf-8",
          "CUDA_CACHE_PATH": "/models/gpu-build", "CUDA_CACHE_MAXSIZE": "4294967296"})
    .run_commands("mkdir -p /app && ln -s /models/speech /app/models")
    .add_local_python_source("common", "ears", "voices", "veena")
    .add_local_file(VOICE / "local_ai.py", "/app/local_ai.py")  # the same speech code as on the PC
    .add_local_dir(VOICE / "voices", "/app/voices")
) if modal.is_local() else modal.Image.debian_slim()
