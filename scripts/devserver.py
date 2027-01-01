#!/usr/bin/env python3
"""Dev static server. Sends Cache-Control: no-store so edited ES modules are
never served stale from the browser cache (plain `python -m http.server`
sends no cache headers and old-mtime files get ~1 day heuristic freshness).

The common 3D map (repo kuson_bangkok, folder web/) is served at /common-map/
when it lies beside this repo, or where COMMON_MAP points."""
import http.server
import os
import sys

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MAP = os.path.abspath(os.environ.get("COMMON_MAP") or os.path.join("..", "kuson_bangkok", "web"))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        if path.startswith("/common-map/"):
            here, self.directory = self.directory, MAP
            try:
                return super().translate_path(path[len("/common-map"):])
            finally:
                self.directory = here
        return super().translate_path(path)

    def do_GET(self):
        if self.path.split("?")[0] == "/common-map.json" and os.path.isdir(MAP):
            body = b'{ "base": "./common-map/" }'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
http.server.ThreadingHTTPServer(("", port), NoCacheHandler).serve_forever()
