#!/usr/bin/env bash
# 檢查字卡網站是否正常；異常時自動重啟 nginx 並寫入系統日誌
URL="${1:-https://127.0.0.1/healthz}"

code="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 5 "$URL" || echo 000)"
if [[ "$code" == "200" ]]; then
  echo "[$(date '+%F %T')] OK"
else
  echo "[$(date '+%F %T')] 異常 (HTTP $code)，重啟 nginx"
  logger -t wordcard "healthcheck failed (HTTP $code), restarting nginx"
  systemctl restart nginx
fi
