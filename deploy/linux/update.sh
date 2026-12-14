#!/usr/bin/env bash
# 從 GitHub 拉最新版字卡並更新網站（cron 每天執行，也可手動執行）
set -euo pipefail

SRC_DIR="/opt/wordcard"
WEB_ROOT="/var/www/wordcard"
BACKUP_DIR="/var/backups/wordcard"

echo "[$(date '+%F %T')] 開始更新"
before="$(git -C "$SRC_DIR" rev-parse HEAD)"
git -C "$SRC_DIR" pull --ff-only
after="$(git -C "$SRC_DIR" rev-parse HEAD)"

if [[ "$before" == "$after" ]]; then
  echo "沒有新版本 ($after)"
  exit 0
fi

# 先備份目前版本，出問題可以還原
mkdir -p "$BACKUP_DIR"
tar -czf "$BACKUP_DIR/wordcard-$(date +%Y%m%d-%H%M%S).tar.gz" -C "$WEB_ROOT" .
# 只保留最近 7 份備份
# shellcheck disable=SC2012 # 檔名由本腳本產生，不含特殊字元
ls -1t "$BACKUP_DIR"/wordcard-*.tar.gz | tail -n +8 | xargs -r rm -f

cp "$SRC_DIR"/{index.html,app.js,style.css,manifest.json} "$WEB_ROOT"/
chown -R www-data:www-data "$WEB_ROOT"
echo "已更新到 $after"
