#!/usr/bin/env python3
"""Private, loopback-only Whisper transcription endpoint for WorshipPresenter."""
import io
import json
import math
import os
import re
import threading
import wave
from email import policy
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL_NAME = os.environ.get("WORSHIP_WHISPER_MODEL", "base")
DEVICE = os.environ.get("WORSHIP_WHISPER_DEVICE", "auto")
COMPUTE_TYPE = os.environ.get("WORSHIP_WHISPER_COMPUTE", "int8")
PORT = int(os.environ.get("WORSHIP_SPEECH_PORT", "8787"))
MAX_AUDIO = 2 * 1024 * 1024
model = None
model_error = ""
model_lock = threading.Lock()


def load_model():
    global model, model_error
    try:
        from faster_whisper import WhisperModel
        model = WhisperModel(MODEL_NAME, device=DEVICE, compute_type=COMPUTE_TYPE, download_root=os.environ.get("WORSHIP_WHISPER_CACHE") or None)
    except Exception as exc:
        model_error = str(exc)
        print(f"Whisper could not start: {model_error}", flush=True)


def multipart(body, content_type):
    match = re.search(r'boundary=(?:"([^"]+)"|([^; ]+))', content_type or "")
    if not match:
        raise ValueError("Expected multipart/form-data with a boundary.")
    message = BytesParser(policy=policy.default).parsebytes(
        b"Content-Type: " + content_type.encode() + b"\r\nMIME-Version: 1.0\r\n\r\n" + body
    )
    if not message.is_multipart():
        raise ValueError("Invalid multipart body.")
    values = {}
    for part in message.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if name:
            values[name] = (part.get_filename(), part.get_payload(decode=True))
    return values


def decode_audio(data):
    import numpy as np
    with wave.open(io.BytesIO(data), "rb") as audio:
        if audio.getnchannels() != 1 or audio.getsampwidth() != 2 or audio.getframerate() != 16000:
            raise ValueError("Audio must be mono 16-bit PCM at 16 kHz.")
        if audio.getnframes() > 16000 * 15:
            raise ValueError("Audio window is too long.")
        raw = audio.readframes(audio.getnframes())
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


class Handler(BaseHTTPRequestHandler):
    server_version = "WorshipPresenterSpeech/1"

    def log_message(self, format, *args):
        return

    def respond(self, status, data):
        encoded = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if self.path != "/health":
            return self.respond(404, {"error": "Not found"})
        if model is not None:
            return self.respond(200, {"status": "ready", "model": MODEL_NAME})
        if model_error:
            return self.respond(503, {"status": "error", "model": MODEL_NAME, "message": model_error})
        return self.respond(503, {"status": "loading", "model": MODEL_NAME, "message": "Loading Whisper model. The first run may download it."})

    def do_POST(self):
        if self.path != "/v1/audio/transcriptions":
            return self.respond(404, {"error": "Not found"})
        if model is None:
            return self.respond(503, {"error": model_error or "Whisper is still loading."})
        length = int(self.headers.get("Content-Length", "0"))
        if length < 1 or length > MAX_AUDIO:
            return self.respond(413, {"error": "Audio payload is too large or empty."})
        try:
            fields = multipart(self.rfile.read(length), self.headers.get("Content-Type", ""))
            if "file" not in fields:
                raise ValueError("Missing audio file.")
            language = fields.get("language", (None, b"en"))[1].decode("utf-8", "replace").strip() or "en"
            if not re.fullmatch(r"[a-z]{2,3}(?:-[A-Za-z]{2,4})?", language):
                raise ValueError("Invalid speech language.")
            audio = decode_audio(fields["file"][1])
            if len(audio) < 16000:
                return self.respond(200, {"text": "", "confidence": 0})
            with model_lock:
                segments, _ = model.transcribe(audio, language=language.split("-")[0], beam_size=1, vad_filter=True, vad_parameters={"min_silence_duration_ms": 350}, condition_on_previous_text=False)
                filtered = [segment for segment in segments if (segment.no_speech_prob or 0) < 0.65 and (segment.compression_ratio or 0) < 2.4]
            text = " ".join(segment.text.strip() for segment in filtered).strip()
            confidence = sum(math.exp(segment.avg_logprob) for segment in filtered) / len(filtered) if filtered else 0
            self.respond(200, {"text": text, "confidence": max(0, min(1, confidence)), "language": language})
        except (ValueError, wave.Error) as exc:
            self.respond(400, {"error": str(exc)})
        except Exception as exc:
            self.respond(500, {"error": str(exc)})


if __name__ == "__main__":
    threading.Thread(target=load_model, daemon=True).start()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"WorshipPresenter private speech engine listening on 127.0.0.1:{PORT}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
