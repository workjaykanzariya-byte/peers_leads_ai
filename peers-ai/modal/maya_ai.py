"""Maya on Modal (TEST): hearing (Whisper), thinking (Gemma 4) and voice (Kokoro, IndicF5) on one GPU near India.

Only Maya's key can use it (Modal checks the key before anything reaches this code). It starts on the
first request and stops after 5 quiet minutes, so the free credit is used only around calls.

  modal run prepare.py        (once)
  modal deploy maya_ai.py
"""
import http.client
import json
import pathlib
import subprocess
import sys
import threading
import time
import urllib.request

import modal

from common import BRAIN, MODEL, disk, image

app = modal.App("peers-ai-maya")


@app.server(image=image, gpu=["A10"], volumes={"/models": disk}, port=8000, cpu=4, memory=24576,
            compute_region=["ap", "eu"], routing_region="ap-south", min_containers=0, max_containers=1,
            scaledown_window=300, startup_timeout=1200, exit_grace_period=30)
class Maya:
    @modal.enter()
    def start(self):
        t = time.time()
        read_ahead()
        print(f"files read in {time.time() - t:.0f}s")
        text_only()
        self.p = subprocess.Popen(["ollama", "serve"])
        brain = threading.Thread(target=load_brain)
        brain.start()
        sys.path.insert(0, "/app")
        import local_ai
        import ears
        import veena
        import voices
        local_ai.stt = ears.make(local_ai)  # better Gujarati hearing, only here
        local_ai.tts = voices.make(local_ai)  # a choice of voices, only here
        brain.join()
        veena.warm()  # the brain and Veena first: they need the most room
        local_ai.stt(b"\xff" * 8000)
        for name in voices.VOICES:
            for text, lang in (("Hello.", "en"), ("नमस्ते।", "hi"), ("નમસ્તે, કેમ છો?", "gu")):
                local_ai.tts(text, lang, name)
        print(f"speech ready at {time.time() - t:.0f}s")
        print(subprocess.run("ollama ps; nvidia-smi --query-gpu=name,memory.used,memory.total --format=csv,noheader", shell=True, capture_output=True, text=True).stdout)
        if not self.brain_ok():
            raise RuntimeError("the brain did not load")
        from http.server import ThreadingHTTPServer
        self.web = ThreadingHTTPServer(("0.0.0.0", 8000), handler(local_ai))
        threading.Thread(target=self.web.serve_forever, daemon=True).start()
        disk.commit()  # keeps the GPU code built on the first start, so later starts skip that
        print(f"ready in {time.time() - t:.0f}s")

    def brain_ok(self):
        return bool(json.load(urllib.request.urlopen("http://127.0.0.1:11434/api/ps", timeout=10)).get("models"))

    @modal.exit()
    def stop(self):
        self.p.terminate()
        disk.commit()  # keep anything newly built during calls


def text_only():
    """The list of files for the brain, without the picture-reading part."""
    d = "/models/ollama/manifests/registry.ollama.ai/library/"
    m = json.loads(pathlib.Path(d + MODEL.replace(":", "/")).read_text())
    m["layers"] = [x for x in m["layers"] if "projector" not in x["mediaType"]]
    f = pathlib.Path(d + BRAIN + "/latest")
    f.parent.mkdir(exist_ok=True)
    f.write_text(json.dumps(m))


def read_ahead():
    """Read the 16 GB brain file and the graphics libraries with many readers at once.
    Left alone they trickle in from Modal's disk piece by piece, and wake-up takes minutes longer."""
    import glob
    import os
    from concurrent.futures import ThreadPoolExecutor
    step = 64 << 20
    files = sorted(glob.glob("/models/ollama/blobs/sha256-*"), key=os.path.getsize)[-2:]  # the brain and Veena
    files += [f for d in ("/usr/local/lib/ollama", "/usr/local/lib/python3.12/site-packages/torch/lib", "/usr/local/lib/python3.12/site-packages/nvidia")
              for f in glob.glob(d + "/**/*.so*", recursive=True) if os.path.isfile(f) and not os.path.islink(f)]

    def part(job):
        f, at = job
        fd, end = os.open(f, os.O_RDONLY), at + step
        while at < end:
            n = len(os.pread(fd, 8 << 20, at))
            if not n:
                break
            at += n
        os.close(fd)

    with ThreadPoolExecutor(24) as ex:
        list(ex.map(part, [(f, at) for f in files for at in range(0, os.path.getsize(f), step)]))


def load_brain():
    for _ in range(120):
        try:
            urllib.request.urlopen("http://127.0.0.1:11434/api/version", timeout=2).read()
            break
        except Exception:
            time.sleep(0.5)
    # The GPU builds code the first time it meets each kind of work, which can take 10 to 60 seconds, and that must
    # not happen to a caller. So practise: full answers every time, and once per GPU type many question lengths.
    script = "You are Maya, a polite phone assistant for a community of entrepreneurs. Keep answers short. " * 85
    for said in ("Hello, what is this about?", "यह क्या है? थोड़ा विस्तार से बताइए।", "આ શું છે? થોડું વિગતે કહો."):
        ask(script, said, 60)
    gpu = subprocess.run(["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"], capture_output=True, text=True).stdout.strip().replace(" ", "-")
    done = pathlib.Path(f"/models/gpu-build/practised-{gpu}")
    if not done.exists():
        for n in list(range(1, 41)) + list(range(44, 200, 6)) + [256, 320, 400, 512, 700]:
            ask(script, f"{n} " + "word " * n, 3)
        done.parent.mkdir(exist_ok=True)
        done.write_text("ok")


def ask(script, said, most):
    body = {"model": BRAIN, "messages": [{"role": "system", "content": script}, {"role": "user", "content": said}],
            "reasoning_effort": "none", "temperature": 0.2, "max_tokens": most}
    t = time.time()
    urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:11434/v1/chat/completions", json.dumps(body).encode(),
                           {"Content-Type": "application/json"}), timeout=800).read()
    if time.time() - t > 2:
        print(f"slow practice answer {time.time() - t:.1f}s ({len(said)} letters)")


def handler(local_ai):
    class H(local_ai.H):  # same /stt, /tts and /health as on the PC, plus the brain under /v1
        protocol_version = "HTTP/1.1"

        def do_POST(self):
            if self.path.startswith("/tts-live"):  # the same, but sent while it is being made
                import veena
                d = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
                import voices
                voices.GU_TRY.clear()
                voices.GU_TRY.update({k: v for k, v in (d.get("gu_try") or {}).items() if k in voices.GU})  # tests only
                parts = None
                try:
                    if d.get("voice") in veena.SPEAKERS and not any(0x0980 <= ord(c) <= 0x0D7F for c in d["text"]):
                        parts = veena.stream(d["text"], d["voice"])
                        first = next(parts)
                except Exception as e:
                    print("Veena failed, using the spare voice:", e, flush=True)
                    parts = None
                try:
                    if parts is None:
                        with local_ai.gpu:
                            return self.send(200, local_ai.tts(d["text"], d.get("lang"), d.get("voice"), rate=16000), "application/octet-stream")
                except Exception as e:
                    print("voice error:", e, flush=True)
                    return self.send(500, json.dumps({"error": str(e)}).encode())
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                try:
                    while first is not None:
                        self.wfile.write(b"%x\r\n" % len(first) + first + b"\r\n")
                        self.wfile.flush()
                        first = next(parts, None)
                    self.wfile.write(b"0\r\n\r\n")
                except Exception as e:  # the caller interrupted her, or the line closed
                    print("voice stopped:", e, flush=True)
                    parts.close()
                    self.close_connection = True
                return
            if self.path.startswith("/tts-hd"):  # her voice in HD, 16-bit sound at 16 kHz
                d = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
                try:
                    with local_ai.gpu:
                        audio = local_ai.tts(d["text"], d.get("lang"), d.get("voice"), rate=16000)
                    return self.send(200, audio, "application/octet-stream")
                except Exception as e:
                    print("voice error:", e, flush=True)
                    return self.send(500, json.dumps({"error": str(e)}).encode())
            if not self.path.startswith("/v1/chat/completions"):
                self.client_address = ("127.0.0.1", 0)  # Modal has already checked the key
                return super().do_POST()
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            body = json.dumps({**json.loads(body), "model": BRAIN}).encode()
            c = http.client.HTTPConnection("127.0.0.1", 11434, timeout=90)
            try:
                c.request("POST", "/v1/chat/completions", body, {"Content-Type": "application/json"})
                r = c.getresponse()
                self.send(r.status, r.read())
            except Exception as e:
                self.send(502, json.dumps({"error": str(e)}).encode())
            finally:
                c.close()

    return H
