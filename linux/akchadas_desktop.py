#!/usr/bin/env python3
"""
akchadas Native Linux Desktop App
- Native GTK3 + WebKit2 4.1 window (Wayland / Hyprland / X11)
- Persistent local storage in ~/.local/share/akchadas/
- Native Git CLI sync with secure GIT_ASKPASS token auth
- Direct Wi-Fi LAN HTTP Sync Server for instant Linux <-> Android syncing
"""

import argparse
import http.server
import json
import mimetypes
import os
import shutil
import socket
import socketserver
import stat
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

APP_NAME = "akchadas"
DATA_DIR = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "akchadas"
DATA_FILE = DATA_DIR / "data.json"
SYNC_SETTINGS_FILE = DATA_DIR / "sync-settings.json"
GIT_REPO_DIR = DATA_DIR / "git-repo"

SCRIPT_DIR = Path(__file__).resolve().parent
CANDIDATE_DIST_DIRS = [
    SCRIPT_DIR / "dist",
    SCRIPT_DIR.parent / "dist",
    DATA_DIR / "app" / "dist",
]
DIST_DIR = next((p for p in CANDIDATE_DIST_DIRS if (p / "index.html").exists()), SCRIPT_DIR.parent / "dist")
ICON_PATH = next(
    (
        p
        for p in [
            SCRIPT_DIR / "icon.png",
            SCRIPT_DIR.parent / "public" / "icon.png",
            DATA_DIR / "app" / "icon.png",
        ]
        if p.exists()
    ),
    None,
)

STATE_LOCK = threading.Lock()
PENDING_WIFI_DOCS: list[dict] = []


def ensure_data_dir():
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def read_json_file(path: Path):
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def write_json_file(path: Path, payload: dict, private: bool = False):
    ensure_data_dir()
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    if private:
        os.chmod(tmp, stat.S_IRUSR | stat.S_IWUSR)
    tmp.replace(path)


def detect_lan_ip() -> str:
    for target in (("10.255.255.255", 1), ("192.168.1.1", 80), ("8.8.8.8", 80)):
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.settimeout(0.5)
            s.connect(target)
            ip = s.getsockname()[0]
            s.close()
            if ip and not ip.startswith("127."):
                return ip
        except Exception:
            pass
    try:
        ip = socket.gethostbyname(socket.gethostname())
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    return "127.0.0.1"


def run_git(args: list[str], cwd: Path | None = None, username: str = "", token: str = "") -> tuple[int, str, str]:
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    askpass_path = None
    try:
        if token:
            fd, askpass_path = tempfile.mkstemp(prefix="akchadas_askpass_", suffix=".sh")
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write("#!/bin/sh\n")
                f.write('case "$1" in\n')
                f.write(f'  *Username*|*username*) echo "{username or "git"}" ;;\n')
                f.write(f'  *) echo "{token}" ;;\n')
                f.write("esac\n")
            os.chmod(askpass_path, 0o700)
            env["GIT_ASKPASS"] = askpass_path

        proc = subprocess.run(
            ["git", *args],
            cwd=str(cwd) if cwd else None,
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        return proc.returncode, proc.stdout.strip(), proc.stderr.strip()
    finally:
        if askpass_path and os.path.exists(askpass_path):
            try:
                os.unlink(askpass_path)
            except OSError:
                pass


def git_test(repo_url: str, username: str, token: str) -> dict:
    code, out, err = run_git(["ls-remote", "--heads", repo_url], username=username, token=token)
    if code != 0:
        return {"ok": False, "message": err or out or f"git ls-remote failed ({code})"}
    branches = [line.split("refs/heads/")[-1] for line in out.splitlines() if "refs/heads/" in line]
    if branches:
        return {"ok": True, "message": f"Connected. Branches: {', '.join(branches)}"}
    return {"ok": True, "message": "Connected (empty repository ready for initial push)"}


def ensure_git_workspace(repo_url: str, branch: str, username: str, token: str) -> tuple[bool, str]:
    ensure_data_dir()
    if GIT_REPO_DIR.exists():
        code, cur_url, _ = run_git(["remote", "get-url", "origin"], cwd=GIT_REPO_DIR)
        if code != 0 or cur_url.strip() != repo_url.strip():
            shutil.rmtree(GIT_REPO_DIR, ignore_errors=True)

    if not GIT_REPO_DIR.exists():
        GIT_REPO_DIR.mkdir(parents=True, exist_ok=True)
        code, out, err = run_git(
            ["clone", "--depth", "1", "-b", branch, repo_url, str(GIT_REPO_DIR)],
            username=username,
            token=token,
        )
        if code != 0:
            shutil.rmtree(GIT_REPO_DIR, ignore_errors=True)
            GIT_REPO_DIR.mkdir(parents=True, exist_ok=True)
            run_git(["init", "-b", branch], cwd=GIT_REPO_DIR)
            run_git(["remote", "add", "origin", repo_url], cwd=GIT_REPO_DIR)
            tcode, _, terr = run_git(["ls-remote", repo_url], username=username, token=token)
            if tcode != 0:
                return False, terr or err or "Could not access Git remote"
            return True, "empty"
        return True, "cloned"

    code, _, err = run_git(["fetch", "origin", branch], cwd=GIT_REPO_DIR, username=username, token=token)
    if code == 0:
        run_git(["checkout", "-B", branch, f"origin/{branch}"], cwd=GIT_REPO_DIR)
        return True, "fetched"
    tcode, _, terr = run_git(["ls-remote", repo_url], username=username, token=token)
    if tcode != 0:
        return False, terr or err or "Git fetch failed"
    return True, "empty"


def git_pull_file(repo_url: str, branch: str, username: str, token: str, file_path: str) -> dict:
    ok, status = ensure_git_workspace(repo_url, branch, username, token)
    if not ok:
        return {"ok": False, "message": status}
    target = GIT_REPO_DIR / file_path
    content = target.read_text(encoding="utf-8") if target.exists() else ""
    return {"ok": True, "content": content, "status": status}


def git_push_file(
    repo_url: str,
    branch: str,
    username: str,
    token: str,
    author_name: str,
    author_email: str,
    file_path: str,
    content: str,
    commit_message: str,
) -> dict:
    ok, status = ensure_git_workspace(repo_url, branch, username, token)
    if not ok:
        return {"ok": False, "message": status}

    run_git(["config", "user.name", author_name or "akchadas"], cwd=GIT_REPO_DIR)
    run_git(["config", "user.email", author_email or "akchadas@local"], cwd=GIT_REPO_DIR)

    target = GIT_REPO_DIR / file_path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")

    run_git(["add", file_path], cwd=GIT_REPO_DIR)
    _, st_out, _ = run_git(["status", "--porcelain"], cwd=GIT_REPO_DIR)
    if not st_out.strip() and status != "empty":
        return {"ok": True, "pushed": False, "message": "Already up to date with Git"}

    ccode, _, cerr = run_git(["commit", "-m", commit_message], cwd=GIT_REPO_DIR)
    if ccode != 0 and "nothing to commit" not in cerr.lower():
        return {"ok": False, "message": cerr or "Git commit failed"}

    pcode, pout, perr = run_git(["push", "-u", "origin", branch], cwd=GIT_REPO_DIR, username=username, token=token)
    if pcode != 0:
        return {"ok": False, "message": perr or pout or "Git push failed"}

    return {"ok": True, "pushed": True, "message": f"Synced & pushed to {branch}"}


class WifiSyncManager:
    def __init__(self):
        self.server: socketserver.TCPServer | None = None
        self.thread: threading.Thread | None = None
        self.port: int = 38421
        self.token: str = ""
        self.ip: str = ""

    def status(self) -> dict:
        running = self.server is not None
        ip = self.ip or detect_lan_ip()
        return {
            "running": running,
            "ip": ip if running else "",
            "port": self.port,
            "url": f"http://{ip}:{self.port}" if running else "",
            "token": self.token if running else "",
        }

    def start(self, port: int, token: str) -> dict:
        self.stop()
        self.port = int(port)
        self.token = token
        self.ip = detect_lan_ip()
        manager = self

        class WifiHandler(http.server.BaseHTTPRequestHandler):
            def log_message(self, format, *args):
                pass

            def _cors_headers(self):
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Akchadas-Token, X-FinPulse-Token")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

            def _send_json(self, code: int, data: dict):
                body = json.dumps(data, ensure_ascii=False).encode("utf-8")
                self.send_response(code)
                self._cors_headers()
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_OPTIONS(self):
                self.send_response(204)
                self._cors_headers()
                self.end_headers()

            def do_GET(self):
                if self.path == "/api/wifi/ping":
                    self._send_json(200, {"ok": True, "app": "akchadas-wifi"})
                    return
                self._send_json(404, {"ok": False, "message": "Not found"})

            def do_POST(self):
                if self.path != "/api/wifi/merge":
                    self._send_json(404, {"ok": False, "message": "Not found"})
                    return

                req_token = (
                    self.headers.get("X-Akchadas-Token", "") or self.headers.get("X-FinPulse-Token", "")
                ).strip()
                if manager.token and req_token != manager.token:
                    self._send_json(403, {"ok": False, "message": "Invalid Wi-Fi pairing token"})
                    return

                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length) if length > 0 else b"{}"
                try:
                    payload = json.loads(raw.decode("utf-8"))
                    incoming_doc = payload.get("document") or payload
                except Exception as exc:
                    self._send_json(400, {"ok": False, "message": f"Invalid JSON: {exc}"})
                    return

                with STATE_LOCK:
                    local_doc = read_json_file(DATA_FILE) or incoming_doc
                    if isinstance(incoming_doc, dict) and isinstance(incoming_doc.get("transactions"), list):
                        PENDING_WIFI_DOCS.append(incoming_doc)

                self._send_json(200, {"ok": True, "document": local_doc})

        class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
            allow_reuse_address = True
            daemon_threads = True

        self.server = ThreadedTCPServer(("0.0.0.0", self.port), WifiHandler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        return self.status()

    def stop(self):
        if self.server:
            try:
                self.server.shutdown()
                self.server.server_close()
            except Exception:
                pass
            self.server = None
            self.thread = None


WIFI_MANAGER = WifiSyncManager()


class LocalAppHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def _send_json(self, code: int, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        path = self.path.split("?", 1)[0]

        if path == "/api/health":
            self._send_json(200, {"ok": True, "app": "akchadas-linux", "lanIp": detect_lan_ip()})
            return

        if path == "/api/data":
            with STATE_LOCK:
                data = read_json_file(DATA_FILE)
            self._send_json(200, data or {})
            return

        if path == "/api/sync-settings":
            with STATE_LOCK:
                data = read_json_file(SYNC_SETTINGS_FILE)
            self._send_json(200, data or {})
            return

        if path == "/api/wifi/status":
            self._send_json(200, WIFI_MANAGER.status())
            return

        if path == "/api/wifi/poll":
            with STATE_LOCK:
                if PENDING_WIFI_DOCS:
                    doc = PENDING_WIFI_DOCS.pop(0)
                    self._send_json(200, {"hasPending": True, "document": doc})
                    return
            self._send_json(200, {"hasPending": False})
            return

        if path == "/api/rates":
            from urllib.parse import parse_qs, urlparse

            qs = parse_qs(urlparse(self.path).query)
            base = (qs.get("base", ["KGS"])[0] or "KGS").upper()
            try:
                req = urllib.request.Request(
                    f"https://open.er-api.com/v6/latest/{base}",
                    headers={"User-Agent": "akchadas/1.1"},
                )
                with urllib.request.urlopen(req, timeout=12) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                if isinstance(data.get("rates"), dict):
                    self._send_json(200, {"ok": True, "rates": data["rates"], "source": "open.er-api.com"})
                    return
            except Exception:
                pass
            try:
                low = base.lower()
                req2 = urllib.request.Request(
                    f"https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/{low}.json",
                    headers={"User-Agent": "akchadas/1.1"},
                )
                with urllib.request.urlopen(req2, timeout=12) as resp2:
                    data2 = json.loads(resp2.read().decode("utf-8"))
                raw_rates = data2.get(low)
                if isinstance(raw_rates, dict):
                    upper = {k.upper(): v for k, v in raw_rates.items() if isinstance(v, (int, float))}
                    self._send_json(200, {"ok": True, "rates": upper, "source": "currency-api"})
                    return
            except Exception as exc:
                self._send_json(502, {"ok": False, "message": f"Failed to fetch rates: {exc}"})
                return
            self._send_json(502, {"ok": False, "message": "No exchange rate provider responded"})
            return

        rel = path.lstrip("/") or "index.html"
        target = (DIST_DIR / rel).resolve()
        if not str(target).startswith(str(DIST_DIR.resolve())) or not target.exists() or target.is_dir():
            target = DIST_DIR / "index.html"

        if not target.exists():
            self.send_response(404)
            self.end_headers()
            self.wfile.write(b"Frontend not built. Run npm run build first.")
            return

        content = target.read_bytes()
        if target.name == "index.html":
            html = content.decode("utf-8")
            inject = "<script>window.__AKCHADAS_DESKTOP__=true;</script></head>"
            html = html.replace("</head>", inject, 1)
            content = html.encode("utf-8")

        ctype, _ = mimetypes.guess_type(str(target))
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json(400, {"ok": False, "message": f"Invalid JSON: {exc}"})
            return

        if path == "/api/data":
            with STATE_LOCK:
                write_json_file(DATA_FILE, body, private=False)
            self._send_json(200, {"ok": True})
            return

        if path == "/api/sync-settings":
            with STATE_LOCK:
                write_json_file(SYNC_SETTINGS_FILE, body, private=True)
            self._send_json(200, {"ok": True})
            return

        if path == "/api/git/test":
            res = git_test(body.get("repoUrl", ""), body.get("username", ""), body.get("token", ""))
            self._send_json(200, res)
            return

        if path == "/api/git/pull":
            res = git_pull_file(
                body.get("repoUrl", ""),
                body.get("branch", "main"),
                body.get("username", ""),
                body.get("token", ""),
                body.get("filePath", "akchadas-ledger.json"),
            )
            self._send_json(200 if res.get("ok") else 400, res)
            return

        if path == "/api/git/push":
            res = git_push_file(
                body.get("repoUrl", ""),
                body.get("branch", "main"),
                body.get("username", ""),
                body.get("token", ""),
                body.get("authorName", "akchadas"),
                body.get("authorEmail", "akchadas@local"),
                body.get("filePath", "akchadas-ledger.json"),
                body.get("content", ""),
                body.get("commitMessage", "akchadas sync"),
            )
            self._send_json(200 if res.get("ok") else 400, res)
            return

        if path == "/api/wifi/start":
            if isinstance(body.get("document"), dict):
                with STATE_LOCK:
                    write_json_file(DATA_FILE, body["document"])
            try:
                st = WIFI_MANAGER.start(body.get("port", 38421), body.get("token", ""))
                self._send_json(200, st)
            except Exception as exc:
                self._send_json(500, {"ok": False, "message": str(exc)})
            return

        if path == "/api/wifi/stop":
            WIFI_MANAGER.stop()
            self._send_json(200, WIFI_MANAGER.status())
            return

        if path == "/api/wifi/sync-peer":
            peer_url = str(body.get("peerUrl", "")).rstrip("/")
            peer_token = str(body.get("peerToken", ""))
            doc = body.get("document")
            device_id = body.get("deviceId", "linux")
            try:
                req = urllib.request.Request(
                    f"{peer_url}/api/wifi/merge",
                    data=json.dumps({"document": doc, "deviceId": device_id}).encode("utf-8"),
                    headers={
                        "Content-Type": "application/json",
                        "X-Akchadas-Token": peer_token,
                    },
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    resp_data = json.loads(resp.read().decode("utf-8"))
                self._send_json(200, {"ok": True, "document": resp_data.get("document") or resp_data})
            except urllib.error.HTTPError as he:
                msg = he.read().decode("utf-8", errors="replace")
                self._send_json(he.code, {"ok": False, "message": f"Peer HTTP {he.code}: {msg}"})
            except Exception as exc:
                self._send_json(502, {"ok": False, "message": f"Could not reach Wi-Fi peer: {exc}"})
            return

        self._send_json(404, {"ok": False, "message": "Unknown endpoint"})


def start_local_server() -> tuple[socketserver.TCPServer, int]:
    class ThreadedLocalServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
        allow_reuse_address = True
        daemon_threads = True

    srv = ThreadedLocalServer(("127.0.0.1", 0), LocalAppHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, port


def launch_gtk_window(url: str):
    import gi

    gi.require_version("Gtk", "3.0")
    gi.require_version("WebKit2", "4.1")
    from gi.repository import GLib, Gtk, WebKit2

    GLib.set_prgname("akchadas")
    GLib.set_application_name("akchadas")

    win = Gtk.Window(title="akchadas")
    win.set_default_size(1280, 820)
    win.set_position(Gtk.WindowPosition.CENTER)
    if ICON_PATH and ICON_PATH.exists():
        try:
            win.set_icon_from_file(str(ICON_PATH))
        except Exception:
            pass

    wk_dir = DATA_DIR / "webkit-profile"
    wk_dir.mkdir(parents=True, exist_ok=True)
    data_mgr = WebKit2.WebsiteDataManager(
        base_data_directory=str(wk_dir / "data"),
        base_cache_directory=str(wk_dir / "cache"),
    )
    context = WebKit2.WebContext.new_with_website_data_manager(data_mgr)
    webview = WebKit2.WebView.new_with_context(context)

    settings = webview.get_settings()
    settings.set_enable_developer_extras(True)
    settings.set_enable_media_stream(True)
    settings.set_enable_javascript(True)
    settings.set_enable_html5_local_storage(True)

    def on_permission_request(_wv, request):
        request.allow()
        return True

    webview.connect("permission-request", on_permission_request)
    webview.load_uri(url)

    win.add(webview)
    win.connect("destroy", Gtk.main_quit)
    win.show_all()
    Gtk.main()


def main():
    parser = argparse.ArgumentParser(description="akchadas Personal Budget Desktop App")
    parser.add_argument("--web", action="store_true", help="Open in default web browser instead of GTK window")
    parser.add_argument("--headless", action="store_true", help="Run local server only and print URL")
    args = parser.parse_args()

    ensure_data_dir()
    srv, port = start_local_server()
    url = f"http://127.0.0.1:{port}"

    try:
        if args.headless:
            print(f"akchadas running at {url}", flush=True)
            threading.Event().wait()
        elif args.web:
            import webbrowser

            print(f"Opening akchadas in browser: {url}", flush=True)
            webbrowser.open(url)
            threading.Event().wait()
        else:
            try:
                launch_gtk_window(url)
            except Exception as exc:
                print(f"GTK/WebKit unavailable ({exc}), falling back to browser: {url}", file=sys.stderr)
                import webbrowser

                webbrowser.open(url)
                threading.Event().wait()
    except KeyboardInterrupt:
        pass
    finally:
        WIFI_MANAGER.stop()
        srv.shutdown()


if __name__ == "__main__":
    main()
