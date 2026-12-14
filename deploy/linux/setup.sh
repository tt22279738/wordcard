#!/usr/bin/env bash
# 字卡一鍵部署腳本（Ubuntu Server 22.04 / 24.04）
# 用法：sudo bash setup.sh [網域名稱]
# 例如：sudo bash setup.sh wordcard.lab
set -euo pipefail

DOMAIN="${1:-wordcard.lab}"
REPO_URL="${REPO_URL:-https://github.com/tt22279738/wordcard.git}"
# 設定 WORDCARD_SRC 時直接用該資料夾的檔案（CI 測試用），不從 GitHub 下載
SRC_DIR="${WORDCARD_SRC:-/opt/wordcard}"
WEB_ROOT="/var/www/wordcard"
SSL_DIR="/etc/ssl/wordcard"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if [[ $EUID -ne 0 ]]; then
  echo "請用 sudo 執行：sudo bash $0" >&2
  exit 1
fi

echo "==> 1. 更新套件並安裝 nginx、git、ufw、open-vm-tools"
apt-get update
apt-get install -y nginx git ufw openssl open-vm-tools

echo "==> 2. 下載字卡程式到 $SRC_DIR"
if [[ -n "${WORDCARD_SRC:-}" ]]; then
  echo "使用本機檔案：$WORDCARD_SRC"
elif [[ -d "$SRC_DIR/.git" ]]; then
  git -C "$SRC_DIR" pull --ff-only
else
  git clone --depth 1 "$REPO_URL" "$SRC_DIR"
fi

echo "==> 3. 複製網站檔案到 $WEB_ROOT"
mkdir -p "$WEB_ROOT"
cp "$SRC_DIR"/{index.html,app.js,style.css,manifest.json} "$WEB_ROOT"/
chown -R www-data:www-data "$WEB_ROOT"
chmod -R 755 "$WEB_ROOT"

echo "==> 4. 產生自簽 HTTPS 憑證（有效 365 天）"
mkdir -p "$SSL_DIR"
if [[ ! -f "$SSL_DIR/wordcard.crt" ]]; then
  openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
    -keyout "$SSL_DIR/wordcard.key" -out "$SSL_DIR/wordcard.crt" \
    -subj "/C=TW/O=Wordcard Lab/CN=$DOMAIN" \
    -addext "subjectAltName=DNS:$DOMAIN"
  chmod 600 "$SSL_DIR/wordcard.key"
fi

echo "==> 5. 設定 nginx 站台"
sed "s/wordcard\.lab/$DOMAIN/g" "$SCRIPT_DIR/wordcard.conf" > /etc/nginx/sites-available/wordcard.conf
ln -sf /etc/nginx/sites-available/wordcard.conf /etc/nginx/sites-enabled/wordcard.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx
systemctl reload nginx

echo "==> 6. 防火牆：只開 SSH、HTTP、HTTPS"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
ufw status verbose

echo "==> 7. 安裝自動更新與健康檢查排程"
install -m 755 "$SCRIPT_DIR/update.sh" /usr/local/bin/wordcard-update
install -m 755 "$SCRIPT_DIR/healthcheck.sh" /usr/local/bin/wordcard-healthcheck
install -m 755 "$SCRIPT_DIR/verify.sh" /usr/local/bin/wordcard-verify
cat > /etc/cron.d/wordcard <<CRON
# 每天凌晨 3 點從 GitHub 拉最新版
0 3 * * * root /usr/local/bin/wordcard-update >> /var/log/wordcard-update.log 2>&1
# 每 5 分鐘檢查網站是否正常
*/5 * * * * root /usr/local/bin/wordcard-healthcheck >> /var/log/wordcard-health.log 2>&1
CRON

IP="$(hostname -I | awk '{print $1}')"
echo
echo "完成！請在電腦的 hosts 檔加入：$IP  $DOMAIN"
echo "然後用瀏覽器開啟 https://$DOMAIN （自簽憑證需按「繼續前往」）"
echo "可隨時執行 sudo wordcard-verify $DOMAIN 檢查部署狀態"
echo "建議到 Firebase Console → Authentication → Settings → 授權網域 加入 $DOMAIN"
