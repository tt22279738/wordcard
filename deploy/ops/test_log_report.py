"""log_report.py 的單元測試：python3 -m unittest deploy/ops/test_log_report.py"""
import os
import random
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(__file__))
import log_report  # noqa: E402

SCRIPT = os.path.join(os.path.dirname(__file__), "log_report.py")
BASE = datetime(2026, 12, 14)


def line(ip, t, path="/", status=200):
    return f'{ip} - - [{t:%d/%b/%Y:%H:%M:%S} +0800] "GET {path} HTTP/1.1" {status} 512 "-" "Mozilla"\n'


def normal_traffic(rng, spike_hour=None):
    out = []
    for h in range(24):
        n = 1000 if h == spike_hour else rng.randint(40, 70)
        for _ in range(n):
            t = BASE + timedelta(hours=h, seconds=rng.randint(0, 3599))
            out.append(line(f"192.168.10.{rng.randint(11, 40)}", t, rng.choice(["/", "/app.js"])))
    return out


class LogReportTest(unittest.TestCase):
    def write(self, lines):
        f = tempfile.NamedTemporaryFile("w", suffix=".log", delete=False, encoding="utf-8")
        f.writelines(lines)
        f.close()
        self.addCleanup(os.unlink, f.name)
        return f.name

    def test_parse_skips_bad_lines(self):
        path = self.write([line("1.2.3.4", BASE), "garbage\n", line("1.2.3.4", BASE, status=404)])
        entries, bad = log_report.parse(path)
        self.assertEqual(len(entries), 2)
        self.assertEqual(bad, 1)
        self.assertEqual(entries[1]["status"], 404)

    def test_normal_traffic_has_no_anomaly(self):
        path = self.write(normal_traffic(random.Random(1)))
        report = log_report.build_report(log_report.parse(path)[0])
        self.assertEqual(report["traffic_spikes"], [])
        self.assertEqual(report["suspicious_ips"], {})
        self.assertEqual(report["error_rate"], 0)

    def test_detects_traffic_spike(self):
        path = self.write(normal_traffic(random.Random(1), spike_hour=21))
        report = log_report.build_report(log_report.parse(path)[0])
        self.assertEqual([h for h, _ in report["traffic_spikes"]], ["2026-12-14 21:00"])

    def test_detects_scanner_ip(self):
        lines = normal_traffic(random.Random(2))
        for i in range(80):
            lines.append(line("203.0.113.99", BASE + timedelta(hours=3, seconds=i // 2), "/wp-login.php", 404))
        report = log_report.build_report(log_report.parse(self.write(lines))[0])
        self.assertIn("203.0.113.99", report["suspicious_ips"])
        self.assertEqual(len(report["suspicious_ips"]), 1)

    def test_cli_exit_codes(self):
        clean = self.write(normal_traffic(random.Random(3)))
        spiky = self.write(normal_traffic(random.Random(3), spike_hour=5))
        run = lambda p: subprocess.run([sys.executable, SCRIPT, p], capture_output=True).returncode
        self.assertEqual(run(clean), 0)
        self.assertEqual(run(spiky), 2)


if __name__ == "__main__":
    unittest.main()
