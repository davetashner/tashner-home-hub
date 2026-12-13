#!/usr/bin/env python3
"""Decision logic for the kiosk watchdog (hub-qwf, hub-iwlh).

Hung page (hub-iwlh): a renderer that crashed or hangs keeps its tab and title, so DevTools still
lists a normal-looking page while the wall shows white. Each pass asks the page to evaluate `1`
over its DevTools WebSocket; when it does not answer in time, decide_hung() escalates: wait, then
reopen the hub in a fresh tab (a new renderer), then restart Chromium if that tab hangs too.

The watchdog lists Chromium's tabs over DevTools; each has a title. When the hub is mid-redeploy
Chromium can load the hub's own SvelteKit error page ("500 Internal Error"), which is a normal
page to Chromium, not a chrome-error:// page. This module decides whether to reload.

CLI (used by hub-kiosk-watchdog):
  hub_watchdog_logic.py decide STATE_FILE TITLE HEALTHY(0|1) [NOW]
prints "reload" or "wait".
  hub_watchdog_logic.py hung STATE_FILE DEVTOOLS_BASE
probes the hub page and prints "ok", "wait", "reopen PAGE_ID" or "restart".
Run tests: python3 -m unittest (in this folder).
"""

import base64
import json
import os
import re
import socket
import struct
import sys
import time
import urllib.request
from urllib.parse import urlparse

BASE_DELAY = 30  # seconds before the second reload attempt
MAX_DELAY = 600  # never wait longer than this between attempts
HUNG_LIMIT = 2  # failed probes in a row (one pass apart, ~35 s) before acting
PROBE_TIMEOUT = 10  # seconds the page gets to evaluate `1`

_ERROR_TITLE = re.compile(
    r"^\s*5\d\d\b|internal error|bad gateway|service unavailable|gateway time-?out",
    re.IGNORECASE,
)


def is_hub_error_title(title):
    """True when a tab title looks like a server error page (5xx), not the app."""
    return bool(title) and bool(_ERROR_TITLE.search(title))


def decide(state, title, healthy, now):
    """Return (action, new_state). action is "reload" or "wait".

    state: {"attempts": int, "next_at": float}. A healthy page resets it. While /healthz is
    down we wait without touching state, so an outage never burns the backoff. Once /healthz
    answers we reload, then back off exponentially (30 s, 60 s, ... capped at 10 min) in case
    the hub keeps serving errors while /healthz is fine.
    """
    state = state or {}
    if not is_hub_error_title(title):
        return "wait", {"attempts": 0, "next_at": 0}
    attempts = int(state.get("attempts", 0))
    next_at = float(state.get("next_at", 0))
    if not healthy or now < next_at:
        return "wait", {"attempts": attempts, "next_at": next_at}
    delay = min(BASE_DELAY * (2**attempts), MAX_DELAY)
    return "reload", {"attempts": attempts + 1, "next_at": now + delay}


def decide_hung(state, responsive):
    """Return (action, new_state). action is "ok", "wait", "reopen" or "restart".

    state: {"misses": int, "reopened": bool}. HUNG_LIMIT unanswered probes in a row reopen the hub
    in a fresh tab; if that tab also stops answering HUNG_LIMIT times before any answer, restart
    Chromium. One answer resets everything, so a slow moment never escalates.
    """
    state = state or {}
    if responsive:
        return "ok", {"misses": 0, "reopened": False}
    misses = int(state.get("misses", 0)) + 1
    reopened = bool(state.get("reopened", False))
    if misses < HUNG_LIMIT:
        return "wait", {"misses": misses, "reopened": reopened}
    if not reopened:
        return "reopen", {"misses": 0, "reopened": True}
    return "restart", {"misses": 0, "reopened": False}


def hub_page(targets):
    """The first http(s) page in a DevTools /json/list answer, or None."""
    for t in targets or []:
        if t.get("type") == "page" and str(t.get("url", "")).startswith(("http://", "https://")):
            return t
    return None


def _recv_exact(sock, n):
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("closed")
        buf += chunk
    return buf


def ws_frame(payload):
    """A masked, final text frame (clients must mask)."""
    head = bytes([0x81])
    n = len(payload)
    if n < 126:
        head += bytes([0x80 | n])
    elif n < 1 << 16:
        head += bytes([0x80 | 126]) + struct.pack(">H", n)
    else:
        head += bytes([0x80 | 127]) + struct.pack(">Q", n)
    mask = os.urandom(4)
    return head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload))


def ws_read_message(sock):
    """Read one text message (joining fragments; control frames are skipped). None on close."""
    data = b""
    while True:
        b0, b1 = _recv_exact(sock, 2)
        opcode, n = b0 & 0x0F, b1 & 0x7F
        if n == 126:
            n = struct.unpack(">H", _recv_exact(sock, 2))[0]
        elif n == 127:
            n = struct.unpack(">Q", _recv_exact(sock, 8))[0]
        mask = _recv_exact(sock, 4) if b1 & 0x80 else None
        payload = _recv_exact(sock, n)
        if mask:
            payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        if opcode == 0x8:
            return None
        if opcode in (0x9, 0xA):
            continue
        data += payload
        if b0 & 0x80:
            return data.decode("utf-8", "replace")


def probe(ws_url, timeout=PROBE_TIMEOUT):
    """True when the page behind ws_url evaluates `1` within timeout seconds."""
    u = urlparse(ws_url)
    deadline = time.monotonic() + timeout
    try:
        with socket.create_connection((u.hostname, u.port or 80), timeout=timeout) as sock:
            key = base64.b64encode(os.urandom(16)).decode()
            sock.sendall(
                (
                    f"GET {u.path} HTTP/1.1\r\nHost: {u.hostname}:{u.port or 80}\r\n"
                    "Upgrade: websocket\r\nConnection: Upgrade\r\n"
                    f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
                ).encode()
            )
            head = b""
            while b"\r\n\r\n" not in head:
                chunk = sock.recv(1)
                if not chunk:
                    return False
                head += chunk
            if b" 101 " not in head.split(b"\r\n", 1)[0]:
                return False
            msg = {"id": 1, "method": "Runtime.evaluate", "params": {"expression": "1", "returnByValue": True}}
            sock.sendall(ws_frame(json.dumps(msg).encode()))
            while True:
                left = deadline - time.monotonic()
                if left <= 0:
                    return False
                sock.settimeout(left)
                text = ws_read_message(sock)
                if text is None:
                    return False
                reply = json.loads(text)
                if reply.get("id") == 1:
                    return reply.get("result", {}).get("result", {}).get("value") == 1
    except (OSError, ValueError):
        return False


def hung_pass(state_path, base, probe_fn=probe):
    """One liveness pass: returns the line the CLI prints."""
    try:
        with urllib.request.urlopen(base.rstrip("/") + "/json/list", timeout=5) as r:
            page = hub_page(json.load(r))
    except (OSError, ValueError):
        return "ok"  # DevTools itself is down: the bash side's restart counter handles that
    if not page or not page.get("webSocketDebuggerUrl"):
        return "ok"  # no hub page (error page, or another client attached): other checks own it
    action, state = decide_hung(_load(state_path), probe_fn(page["webSocketDebuggerUrl"]))
    _save(state_path, state)
    return f"reopen {page['id']}" if action == "reopen" else action


def _save(path, state):
    try:
        with open(path, "w") as f:
            json.dump(state, f)
    except OSError:
        pass


def _load(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def main(argv):
    if len(argv) == 4 and argv[1] == "hung":
        print(hung_pass(argv[2], argv[3]))
        return 0
    if len(argv) < 5 or argv[1] != "decide":
        print("usage: decide STATE_FILE TITLE HEALTHY [NOW]", file=sys.stderr)
        return 2
    path, title, healthy = argv[2], argv[3], argv[4] == "1"
    now = float(argv[5]) if len(argv) > 5 else time.time()
    action, state = decide(_load(path), title, healthy, now)
    _save(path, state)
    print(action)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
