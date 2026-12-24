"""저장해 둔 응답으로 GenRank API를 흉내 낸다. 사용: python3 mock_api.py <응답 폴더> <포트> [429|503|stale|empty]"""
import http.server
import json
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

folder, port, mode = Path(sys.argv[1]), int(sys.argv[2]), (sys.argv[3:] or [""])[0]


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):
        u = urlparse(self.path)
        week = parse_qs(u.query).get("week", [""])[0]
        if mode in ("429", "503"):
            self.send_response(int(mode)); self.send_header("Retry-After", "0"); self.end_headers(); return
        f = next(folder.glob("runs_*" if u.path.endswith("/runs") else f"questions_{u.path.split('/')[-2]}_*week={week}_*"))
        d = json.loads(f.read_text())
        if mode == "empty" and week: d["responses"] = []
        self.send_response(200)
        if mode == "stale": self.send_header("X-GenRank-Stale", "1")
        self.end_headers(); self.wfile.write(json.dumps(d).encode())


http.server.ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
