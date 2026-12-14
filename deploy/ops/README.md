# Python 維運：存取紀錄分析與異常偵測

`log_report.py` 讀取 nginx 的存取紀錄，產生流量報告，並用簡單的統計方法找出異常（AIOps 入門）：

- **每小時請求數**：用文字長條圖顯示使用尖峰。
- **流量暴增**：某小時請求數 > 平均 + 3 倍標準差（3-sigma 法則）就標示出來。
- **可疑 IP**：錯誤（4xx/5xx）比例 ≥ 50%，或一分鐘內請求 ≥ 60 次，常見於掃描或暴力攻擊。
- 有異常時程式回傳代碼 `2`，可以接 cron 或監控系統。

只用 Python 標準函式庫，Ubuntu 內建的 `python3` 就能跑。

```bash
sudo python3 log_report.py /var/log/nginx/wordcard_access.log
sudo python3 log_report.py /var/log/nginx/wordcard_access.log --json /tmp/report.json
```

範例輸出（節錄）：

```
=== 字卡存取紀錄報告 ===
總請求數：2380　不同 IP：31　錯誤率：3.4%　無法解析的行：1
...
[異常偵測] 平均 99.2/小時，標準差 188.8
  ⚠ 流量暴增：2026-12-14 21:00 共 1000 次（超過平均 + 3σ）
  ⚠ 可疑 IP 203.0.113.99：錯誤比例 100%（80/80）；單分鐘最多 80 次請求
```

## 加進每日排程

```bash
echo '30 7 * * * root python3 /opt/wordcard/deploy/ops/log_report.py /var/log/nginx/wordcard_access.log --json /var/log/wordcard-report.json > /var/log/wordcard-report.txt || logger -t wordcard "log_report 偵測到異常"' | sudo tee /etc/cron.d/wordcard-report
```

## 示範方式

1. 用 Packet Tracer 規劃的「外部 IP」概念，從另一台電腦大量請求不存在的頁面：
   `for i in $(seq 100); do curl -sk https://wordcard.lab/wp-login.php > /dev/null; done`
2. 再跑 `log_report.py`，該 IP 會被標成可疑。
3. 延伸：把可疑 IP 加進 `ufw deny from <IP>`，或在 Cisco ACL 裡封鎖。
