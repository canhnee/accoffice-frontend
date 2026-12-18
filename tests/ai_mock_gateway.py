"""Local, synthetic OpenAI-compatible Gateway used only by AI E2E runs."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import time

HOST = "127.0.0.1"
PORT = 18242
MODELS = ["mock-chat", "mock-ocr", "mock-embed"]
REQUESTS = []


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        # Deliberately suppress request and payload logs.
        pass

    def send_json(self, status, value):
        raw = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == "/v1/models":
            return self.send_json(200, {"data": [{"id": model, "object": "model"} for model in MODELS]})
        if self.path == "/__test__/requests":
            return self.send_json(200, {"requests": REQUESTS})
        return self.send_json(404, {"error": {"message": "not found"}})

    def do_POST(self):
        size = int(self.headers.get("Content-Length", "0"))
        request = json.loads(self.rfile.read(size) or b"{}")
        if self.path in ("/v1/chat/completions", "/v1/embeddings"):
            REQUESTS.append(request)
            del REQUESTS[:-100]
        if self.path == "/v1/embeddings":
            return self.send_json(200, {
                "data": [{"embedding": [0.25, 0.75]}],
                "model": "mock-embed",
                "usage": {"prompt_tokens": 2, "total_tokens": 2},
            })
        if self.path != "/v1/chat/completions":
            return self.send_json(404, {"error": {"message": "not found"}})

        model = request.get("model", "mock-chat")
        if not request.get("stream"):
            content = json.dumps({
                "mst": "0101234567",
                "companyName": "HELIX_E2E_COMPANY",
                "address": "Hà Nội",
                "representative": "Nguyễn An",
                "position": "Giám đốc",
                "idNumber": "012345678901",
                "issueDate": "01/01/2020",
                "issuePlace": "Cục CSQLHC",
            }, ensure_ascii=False)
            return self.send_json(200, {
                "id": "mock-completion",
                "object": "chat.completion",
                "model": model,
                "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 10, "completion_tokens": 12},
            })

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.end_headers()
        for text in ("HELIX_", "E2E_MOCK_", "OK"):
            event = {"id": "mock-chunk", "object": "chat.completion.chunk", "model": model,
                     "choices": [{"index": 0, "delta": {"content": text}, "finish_reason": None}]}
            try:
                self.wfile.write(("data: " + json.dumps(event, ensure_ascii=False) + "\n\n").encode("utf-8"))
                self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                return
            time.sleep(1.6 if "SLOW_REVOKE" in request["messages"][-1]["content"] else 0.35)
        usage = {"id": "mock-chunk", "object": "chat.completion.chunk", "model": model,
                 "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                 "usage": {"prompt_tokens": 10, "completion_tokens": 3}}
        try:
            self.wfile.write(("data: " + json.dumps(usage) + "\n\ndata: [DONE]\n\n").encode("utf-8"))
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass


if __name__ == "__main__":
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
