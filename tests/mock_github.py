#!/usr/bin/env python3
"""Finto server GitHub (API Contents) per provare la sincronizzazione senza toccare GitHub.
Uso: python3 tests/mock_github.py 8766   poi apri index.html?selftest=1&mock=http://localhost:8766"""
import sys, json, base64, hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
FILES = {}   # percorso -> {"content": base64, "sha": str}
TOKEN = "Bearer test-token"

class H(BaseHTTPRequestHandler):
    def _send(self, code, obj=None):
        self.send_response(code)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept, X-GitHub-Api-Version")
        self.send_header("Access-Control-Allow-Methods", "GET, PUT, DELETE, OPTIONS")
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        if obj is not None: self.wfile.write(json.dumps(obj).encode())
    def log_message(self, *a): pass
    def do_OPTIONS(self): self._send(204)
    def _path(self):
        p = self.path.split("?")[0]
        return p
    def do_GET(self):
        p = self._path()
        if p == "/_dump": return self._send(200, {k: base64.b64decode(v["content"]).decode() for k, v in FILES.items()})
        if self.headers.get("Authorization") != TOKEN: return self._send(401, {"message": "Bad credentials"})
        parts = p.strip("/").split("/")          # repos/owner/repo[/contents/...]
        if len(parts) == 3: return self._send(200, {"private": parts[2] != "pub", "name": parts[2]})
        sub = "/".join(parts[4:])
        if sub in FILES:
            f = FILES[sub]; return self._send(200, {"content": f["content"], "sha": f["sha"], "path": sub, "name": sub.split("/")[-1]})
        kids = [{"name": k.split("/")[-1], "path": k, "sha": v["sha"]} for k, v in FILES.items() if k.startswith(sub + "/")]
        return self._send(200, kids) if kids else self._send(404, {"message": "Not Found"})
    def do_PUT(self):
        if self.headers.get("Authorization") != TOKEN: return self._send(401, {"message": "Bad credentials"})
        sub = "/".join(self._path().strip("/").split("/")[4:])
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        cur = FILES.get(sub)
        if cur and not body.get("sha"): return self._send(422, {"message": "sha wasn't supplied"})
        if cur and body["sha"] != cur["sha"]: return self._send(409, {"message": "does not match"})
        sha = hashlib.sha1(body["content"].encode()).hexdigest()
        FILES[sub] = {"content": body["content"], "sha": sha}
        return self._send(200 if cur else 201, {"content": {"sha": sha, "path": sub}})
    def do_DELETE(self):
        sub = "/".join(self._path().strip("/").split("/")[4:])
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        if sub in FILES and FILES[sub]["sha"] == body.get("sha"): del FILES[sub]; return self._send(200, {})
        return self._send(409, {"message": "does not match"})

HTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8766), H).serve_forever()
