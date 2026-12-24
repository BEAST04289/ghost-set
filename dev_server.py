"""Run the whole app on your computer:  python dev_server.py  then open http://localhost:8000"""
import functools
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).parent
sys.path.insert(0, str(ROOT / "api"))
import coach  # noqa: E402


class Local(SimpleHTTPRequestHandler):
    send_json = coach.handler.send_json

    def do_GET(self):
        if self.path.startswith("/api/coach"):
            return coach.handler.do_GET(self)
        super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/coach"):
            return coach.handler.do_POST(self)
        self.send_error(404)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    print(f"Ghost Set on http://localhost:{port}")
    ThreadingHTTPServer(("", port), functools.partial(Local, directory=str(ROOT / "public"))).serve_forever()
