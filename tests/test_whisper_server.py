import importlib.util
import json
import os
from pathlib import Path
import sys
import threading
import types
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from http.server import ThreadingHTTPServer


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "whisper_server.py"
spec = importlib.util.spec_from_file_location("whisper_server", SCRIPT)
server = importlib.util.module_from_spec(spec)
with patch.dict(os.environ, {}, clear=False):
    os.environ.pop("WORSHIP_WHISPER_DEVICE", None)
    spec.loader.exec_module(server)


class SpeechServerTests(unittest.TestCase):
    def test_default_device_is_cpu(self):
        self.assertEqual(server.DEVICE, "cpu")

    def test_auto_retries_cuda_failure_during_load(self):
        def create_model(device):
            if device == "auto":
                raise RuntimeError("CUDA driver unavailable")
            return "cpu model"

        with patch.object(server, "DEVICE", "auto"), patch.object(server, "active_device", "auto"), \
             patch.object(server, "model", None), patch.object(server, "model_error", ""), \
             patch.object(server, "create_model", side_effect=create_model):
            server.load_model()
            self.assertEqual(server.model, "cpu model")
            self.assertEqual(server.active_device, "cpu")
            self.assertEqual(server.model_error, "")

    def test_auto_retries_lazy_cuda_failure_on_cpu(self):
        devices = []

        class Model:
            def __init__(self, device):
                self.device = device

            def transcribe(self, *args, **kwargs):
                def segments():
                    if self.device == "auto":
                        raise RuntimeError("Library cublas64_12.dll is not found or cannot be loaded")
                    yield types.SimpleNamespace(text="John 3:16", no_speech_prob=0, compression_ratio=1, avg_logprob=-0.1)
                return segments(), None

        def create_model(name, device, **kwargs):
            devices.append(device)
            return Model(device)

        fake_whisper = types.SimpleNamespace(WhisperModel=create_model)
        with patch.object(server, "DEVICE", "auto"), patch.object(server, "active_device", "auto"), \
             patch.object(server, "model", Model("auto")), \
             patch.object(server, "decode_audio", return_value=[0] * 16000), \
             patch.dict(sys.modules, {"faster_whisper": fake_whisper}):
            http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            thread = threading.Thread(target=http.serve_forever, daemon=True)
            thread.start()
            try:
                body = (b'--test\r\nContent-Disposition: form-data; name="file"; filename="speech.wav"'
                        b'\r\n\r\nwave\r\n--test--\r\n')
                request = Request(f"http://127.0.0.1:{http.server_port}/v1/audio/transcriptions", data=body,
                                  headers={"Content-Type": "multipart/form-data; boundary=test"})
                try:
                    with urlopen(request, timeout=5) as response:
                        result = json.load(response)
                except HTTPError as error:
                    self.fail(f"HTTP {error.code}: {error.read().decode()}")
                self.assertEqual(result["text"], "John 3:16")
                self.assertEqual(devices, ["cpu"])
            finally:
                http.shutdown()
                http.server_close()
                thread.join()


if __name__ == "__main__":
    unittest.main()
