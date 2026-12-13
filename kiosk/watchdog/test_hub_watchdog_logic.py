"""Unit tests for the watchdog decision logic. Run: python3 -m unittest (in this folder)."""

import base64
import hashlib
import json
import os
import socket
import struct
import tempfile
import threading
import unittest

import hub_watchdog_logic as w


class TitleTests(unittest.TestCase):
    def test_error_titles(self):
        for t in ["500", "500 Internal Error", "Internal Error", "502 Bad Gateway", "Service Unavailable"]:
            self.assertTrue(w.is_hub_error_title(t), t)

    def test_normal_titles(self):
        for t in ["Home Hub", "Calendar", "", None, "Chores 500 stars"]:
            self.assertFalse(w.is_hub_error_title(t), t)


class DecideTests(unittest.TestCase):
    def test_healthy_page_resets_state(self):
        a, s = w.decide({"attempts": 3, "next_at": 999}, "Home Hub", True, 10)
        self.assertEqual((a, s), ("wait", {"attempts": 0, "next_at": 0}))

    def test_error_page_hub_down_waits_without_burning_backoff(self):
        a, s = w.decide({}, "500 Internal Error", False, 100)
        self.assertEqual((a, s), ("wait", {"attempts": 0, "next_at": 0}))

    def test_error_page_hub_up_reloads(self):
        a, s = w.decide({}, "500 Internal Error", True, 100)
        self.assertEqual((a, s), ("reload", {"attempts": 1, "next_at": 130}))

    def test_backoff_blocks_immediate_second_reload(self):
        _, s = w.decide({}, "500", True, 100)
        a, _ = w.decide(s, "500", True, 110)
        self.assertEqual(a, "wait")
        a, s2 = w.decide(s, "500", True, 130)
        self.assertEqual((a, s2["next_at"]), ("reload", 190))

    def test_backoff_is_capped(self):
        a, s = w.decide({"attempts": 20, "next_at": 0}, "500", True, 1000)
        self.assertEqual((a, s["next_at"]), ("reload", 1000 + w.MAX_DELAY))

    def test_recovery_clears_backoff(self):
        _, s = w.decide({}, "500", True, 100)
        _, s = w.decide(s, "Home Hub", True, 105)
        a, _ = w.decide(s, "500", True, 106)
        self.assertEqual(a, "reload")


class HungTests(unittest.TestCase):
    def test_answer_resets(self):
        a, s = w.decide_hung({"misses": 1, "reopened": True}, True)
        self.assertEqual((a, s), ("ok", {"misses": 0, "reopened": False}))

    def test_first_miss_waits(self):
        a, s = w.decide_hung({}, False)
        self.assertEqual((a, s), ("wait", {"misses": 1, "reopened": False}))

    def test_escalates_reopen_then_restart(self):
        s, actions = {}, []
        for _ in range(4):
            a, s = w.decide_hung(s, False)
            actions.append(a)
        self.assertEqual(actions, ["wait", "reopen", "wait", "restart"])
        self.assertEqual(s, {"misses": 0, "reopened": False})

    def test_answer_after_reopen_clears_escalation(self):
        _, s = w.decide_hung({"misses": 1}, False)  # reopen
        _, s = w.decide_hung(s, True)
        a, _ = w.decide_hung({**s, "misses": 1}, False)
        self.assertEqual(a, "reopen")

    def test_hub_page_picks_first_http_page(self):
        targets = [
            {"type": "browser_ui", "url": "chrome://omnibox-popup.top-chrome/"},
            {"type": "iframe", "url": "https://game.example.com/"},
            {"type": "page", "url": "chrome-error://chromewebdata/"},
            {"type": "page", "url": "https://hub.example.com/games", "id": "A"},
        ]
        self.assertEqual(w.hub_page(targets)["id"], "A")
        self.assertIsNone(w.hub_page([{"type": "page", "url": "chrome-error://x"}]))
        self.assertIsNone(w.hub_page(None))


def _fake_devtools(mode):
    """A one-connection WebSocket server. mode: answer | fragmented | silent | close | refuse."""
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(1)

    def frame(payload, fin=True, opcode=0x1):
        n = len(payload)
        head = bytes([(0x80 if fin else 0) | opcode])
        head += bytes([n]) if n < 126 else bytes([126]) + struct.pack(">H", n)
        return head + payload

    def serve():
        conn, _ = srv.accept()
        with conn:
            req = b""
            while b"\r\n\r\n" not in req:
                req += conn.recv(1024)
            if mode == "refuse":
                conn.sendall(b"HTTP/1.1 403 Forbidden\r\n\r\n")
                return
            key = [l.split(b": ")[1] for l in req.split(b"\r\n") if l.lower().startswith(b"sec-websocket-key")][0]
            accept = base64.b64encode(hashlib.sha1(key + b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest())
            conn.sendall(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                         b"Sec-WebSocket-Accept: " + accept + b"\r\n\r\n")
            b0, b1 = conn.recv(2)
            n = b1 & 0x7F
            if n == 126:
                n = struct.unpack(">H", conn.recv(2))[0]
            mask = conn.recv(4)
            body = b""
            while len(body) < n:
                body += conn.recv(n - len(body))
            msg = json.loads(bytes(c ^ mask[i % 4] for i, c in enumerate(body)))
            assert b1 & 0x80 and msg["method"] == "Runtime.evaluate"
            if mode == "silent":
                threading.Event().wait(3)
                return
            if mode == "close":
                conn.sendall(bytes([0x88, 0]))
                return
            event = json.dumps({"method": "Runtime.executionContextCreated", "params": {"pad": "x" * 300}}).encode()
            reply = json.dumps({"id": msg["id"], "result": {"result": {"type": "number", "value": 1}}}).encode()
            conn.sendall(frame(event) + bytes([0x89, 0]))  # an unrelated event (126-byte length) and a ping
            if mode == "fragmented":
                conn.sendall(frame(reply[:10], fin=False) + frame(reply[10:], opcode=0x0))
            else:
                conn.sendall(frame(reply))

    threading.Thread(target=serve, daemon=True).start()
    return f"ws://127.0.0.1:{srv.getsockname()[1]}/devtools/page/A", srv


class ProbeTests(unittest.TestCase):
    def check(self, mode, expected, timeout=2):
        url, srv = _fake_devtools(mode)
        try:
            self.assertEqual(w.probe(url, timeout=timeout), expected)
        finally:
            srv.close()

    def test_answering_page(self):
        self.check("answer", True)

    def test_fragmented_answer(self):
        self.check("fragmented", True)

    def test_silent_page_times_out(self):
        self.check("silent", False, timeout=0.5)

    def test_closed_socket(self):
        self.check("close", False)

    def test_refused_upgrade(self):
        self.check("refuse", False)

    def test_nothing_listening(self):
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
        s.close()
        self.assertFalse(w.probe(f"ws://127.0.0.1:{port}/devtools/page/A", timeout=1))

    def test_ws_frame_masks_and_sizes(self):
        for n in (5, 300, 70000):
            f = w.ws_frame(b"a" * n)
            self.assertEqual(f[0], 0x81)
            self.assertTrue(f[1] & 0x80)


class HungPassTests(unittest.TestCase):
    def test_reopen_names_the_page(self):
        import http.server

        targets = [{"type": "page", "url": "https://hub.example.com/", "id": "P1",
                    "webSocketDebuggerUrl": "ws://127.0.0.1:1/devtools/page/P1"}]

        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                body = json.dumps(targets).encode()
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *a):
                pass

        httpd = http.server.HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{httpd.server_address[1]}"
        with tempfile.TemporaryDirectory() as d:
            state = os.path.join(d, "hung")
            dead = lambda url: False
            try:
                self.assertEqual(w.hung_pass(state, base, dead), "wait")
                self.assertEqual(w.hung_pass(state, base, dead), "reopen P1")
                self.assertEqual(w.hung_pass(state, base, lambda url: True), "ok")
            finally:
                httpd.shutdown()

    def test_devtools_down_is_ok(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(w.hung_pass(os.path.join(d, "s"), "http://127.0.0.1:1", lambda u: False), "ok")


if __name__ == "__main__":
    unittest.main()
