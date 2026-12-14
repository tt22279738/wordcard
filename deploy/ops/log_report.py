#!/usr/bin/env python3
"""字卡 nginx 存取紀錄分析與異常偵測（AIOps 入門）。

用法：
    sudo python3 log_report.py /var/log/nginx/wordcard_access.log
    sudo python3 log_report.py /var/log/nginx/wordcard_access.log --json report.json

做的事：
  1. 解析 nginx combined 格式的存取紀錄
  2. 統計每小時請求數、HTTP 狀態碼、來源 IP、熱門路徑
  3. 用平均值 + 3 倍標準差（3-sigma）找出流量暴增的時段
  4. 找出 4xx/5xx 錯誤比例過高、或短時間大量請求的可疑 IP
只用 Python 標準函式庫，不需要 pip install。
"""
import argparse
import json
import re
import statistics
import sys
from collections import Counter
from datetime import datetime

LINE_RE = re.compile(
    r'(?P<ip>\S+) \S+ \S+ \[(?P<time>[^\]]+)\] '
    r'"(?P<method>\S+) (?P<path>\S+) [^"]*" (?P<status>\d{3}) (?P<size>\S+)'
)


def parse(path):
    entries, bad = [], 0
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            m = LINE_RE.match(line)
            if not m:
                bad += 1
                continue
            t = datetime.strptime(m["time"], "%d/%b/%Y:%H:%M:%S %z")
            entries.append({
                "ip": m["ip"],
                "time": t,
                "path": m["path"].split("?")[0],
                "status": int(m["status"]),
            })
    return entries, bad


def detect_spikes(per_hour, sigma=3.0):
    counts = list(per_hour.values())
    if len(counts) < 3:
        return [], 0.0, 0.0
    mean = statistics.mean(counts)
    stdev = statistics.pstdev(counts)
    limit = mean + sigma * stdev
    spikes = [(h, c) for h, c in per_hour.items() if stdev > 0 and c > limit]
    return spikes, mean, stdev


def suspicious_ips(entries, min_requests=20, error_ratio=0.5, burst_per_minute=60):
    total, errors = Counter(), Counter()
    per_minute = Counter()
    for e in entries:
        total[e["ip"]] += 1
        if e["status"] >= 400:
            errors[e["ip"]] += 1
        per_minute[(e["ip"], e["time"].strftime("%Y-%m-%d %H:%M"))] += 1

    peak_per_ip = Counter()
    for (ip, _), c in per_minute.items():
        peak_per_ip[ip] = max(peak_per_ip[ip], c)

    result = {}
    for ip, n in total.items():
        reasons = []
        if n >= min_requests and errors[ip] / n >= error_ratio:
            reasons.append(f"錯誤比例 {errors[ip] / n:.0%}（{errors[ip]}/{n}）")
        peak = peak_per_ip[ip]
        if peak >= burst_per_minute:
            reasons.append(f"單分鐘最多 {peak} 次請求")
        if reasons:
            result[ip] = reasons
    return result


def build_report(entries):
    per_hour = Counter(e["time"].strftime("%Y-%m-%d %H:00") for e in entries)
    per_hour = dict(sorted(per_hour.items()))
    status = Counter(e["status"] for e in entries)
    spikes, mean, stdev = detect_spikes(per_hour)
    errors = sum(c for s, c in status.items() if s >= 400)
    return {
        "total_requests": len(entries),
        "unique_ips": len({e["ip"] for e in entries}),
        "error_rate": round(errors / len(entries), 4) if entries else 0,
        "status_codes": dict(sorted(status.items())),
        "top_paths": Counter(e["path"] for e in entries).most_common(5),
        "top_ips": Counter(e["ip"] for e in entries).most_common(5),
        "requests_per_hour": per_hour,
        "hourly_mean": round(mean, 1),
        "hourly_stdev": round(stdev, 1),
        "traffic_spikes": spikes,
        "suspicious_ips": suspicious_ips(entries),
    }


def print_report(r, bad):
    print("=== 字卡存取紀錄報告 ===")
    print(f"總請求數：{r['total_requests']}　不同 IP：{r['unique_ips']}　"
          f"錯誤率：{r['error_rate']:.1%}　無法解析的行：{bad}")
    print("\n[狀態碼]")
    for s, c in r["status_codes"].items():
        print(f"  {s}: {c}")
    print("\n[熱門路徑]")
    for p, c in r["top_paths"]:
        print(f"  {c:6d}  {p}")
    print("\n[每小時請求數]")
    peak = max(r["requests_per_hour"].values(), default=1)
    for h, c in r["requests_per_hour"].items():
        print(f"  {h}  {c:6d}  {'#' * max(1, round(c / peak * 40))}")
    print(f"\n[異常偵測] 平均 {r['hourly_mean']}/小時，標準差 {r['hourly_stdev']}")
    if r["traffic_spikes"]:
        for h, c in r["traffic_spikes"]:
            print(f"  ⚠ 流量暴增：{h} 共 {c} 次（超過平均 + 3σ）")
    else:
        print("  沒有偵測到流量暴增")
    if r["suspicious_ips"]:
        for ip, reasons in r["suspicious_ips"].items():
            print(f"  ⚠ 可疑 IP {ip}：{'；'.join(reasons)}")
    else:
        print("  沒有可疑 IP")


def main():
    ap = argparse.ArgumentParser(description="分析字卡 nginx 存取紀錄")
    ap.add_argument("logfile")
    ap.add_argument("--json", metavar="FILE", help="另外輸出 JSON 報告")
    args = ap.parse_args()

    entries, bad = parse(args.logfile)
    if not entries:
        sys.exit("紀錄檔裡沒有可解析的資料")
    report = build_report(entries)
    print_report(report, bad)
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
        print(f"\nJSON 報告已存到 {args.json}")
    # 有異常時回傳 2，方便 cron 或監控系統判斷
    sys.exit(2 if report["traffic_spikes"] or report["suspicious_ips"] else 0)


if __name__ == "__main__":
    main()
