#!/usr/bin/env python3
"""Attacker-path security tests for ceo-bridge."""
import importlib.machinery
import importlib.util
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ACTION_BIN = ROOT / "bin" / "ceo-bridge-action"
STATUS_BIN = ROOT / "bin" / "ceo-bridge-status"

loader = importlib.machinery.SourceFileLoader("ceo_bridge_status", str(STATUS_BIN))
spec = importlib.util.spec_from_loader(loader.name, loader)
status_mod = importlib.util.module_from_spec(spec)
loader.exec_module(status_mod)


class CeoBridgeSecurityTests(unittest.TestCase):
    def test_app_action_rejects_shell_injection(self):
        for payload in ["code; id", "code $(whoami)", "code | cat /etc/passwd", "-flag"]:
            r = subprocess.run([str(ACTION_BIN), "app", payload], capture_output=True, text=True)
            self.assertNotEqual(r.returncode, 0, f"expected failure for app payload: {payload}")
            self.assertIn("Invalid app binary", r.stderr)

    def test_url_and_webapp_reject_file_scheme(self):
        for kind in ("url", "webapp"):
            for bad_url in ["file:///etc/passwd", "javascript:alert(1)", "/etc/passwd"]:
                r = subprocess.run([str(ACTION_BIN), kind, bad_url], capture_output=True, text=True)
                self.assertNotEqual(r.returncode, 0, f"expected failure for {kind} {bad_url}")
                self.assertIn("Refusing non-HTTP(S)", r.stderr)

    def test_flatpak_rejects_flag_injection(self):
        for bad_id in ["--filesystem=host", "--command=sh org.app", "org.app;id"]:
            r = subprocess.run([str(ACTION_BIN), "flatpak", bad_id], capture_output=True, text=True)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("Invalid Flatpak", r.stderr)

    def test_http_ok_rejects_non_http_schemes(self):
        self.assertFalse(status_mod.http_ok("file:///etc/passwd"))
        self.assertFalse(status_mod.http_ok("ftp://127.0.0.1/file"))
        self.assertFalse(status_mod.http_ok("http:///missing-host"))

    def test_netif_rejects_path_traversal(self):
        self.assertFalse(status_mod.evaluate_check({"type": "netif", "iface": "../../../../etc/passwd"}))
        self.assertFalse(status_mod.evaluate_check({"type": "netif", "iface": "../.."}))
        self.assertFalse(status_mod.evaluate_check({"type": "netif", "iface": "lo/../../etc/hosts"}))

    def test_systemd_rejects_leading_flag_injection(self):
        self.assertFalse(status_mod.evaluate_check({"type": "systemd", "unit": "--root=/tmp"}))
        self.assertFalse(status_mod.evaluate_check({"type": "systemd-user", "unit": "--host=evil"}))

    def test_web_index_has_zero_innerhtml_and_csp(self):
        html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", html)
        self.assertIn("Content-Security-Policy", html)


if __name__ == "__main__":
    unittest.main()
