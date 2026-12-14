#!/usr/bin/env bash
# 部署後檢查：確認字卡伺服器每個環節都正常
# 用法：sudo bash verify.sh [網域名稱]
DOMAIN="${1:-wordcard.lab}"
WEB_ROOT="/var/www/wordcard"
CERT="/etc/ssl/wordcard/wordcard.crt"
PASS=0
FAIL=0

ok()   { echo "  [通過] $1"; PASS=$((PASS + 1)); }
bad()  { echo "  [失敗] $1"; FAIL=$((FAIL + 1)); }
check() { local desc="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$desc"; else bad "$desc"; fi; }

# 用 --resolve 讓 curl 不需要 hosts 檔就能以網域名稱連到本機
http_code() { curl -sk -o /dev/null -w '%{http_code}' --max-time 5 --resolve "$DOMAIN:80:127.0.0.1" --resolve "$DOMAIN:443:127.0.0.1" "$1"; }
expect_code() { local code; code="$(http_code "$2")"; if [[ "$code" == "$3" ]]; then ok "$1 (HTTP $code)"; else bad "$1 (預期 $3，實際 $code)"; fi; }

echo "== 1. 網站檔案"
for f in index.html app.js style.css manifest.json; do
  check "$WEB_ROOT/$f 存在" test -s "$WEB_ROOT/$f"
done

echo "== 2. nginx 服務"
check "nginx 設定語法正確 (nginx -t)" nginx -t
check "nginx 服務執行中" systemctl is-active --quiet nginx
check "nginx 開機自動啟動" systemctl is-enabled --quiet nginx
check "port 80 監聽中" bash -c "ss -tln | grep -q ':80 '"
check "port 443 監聽中" bash -c "ss -tln | grep -q ':443 '"

echo "== 3. HTTP / HTTPS"
expect_code "HTTP 轉 HTTPS" "http://$DOMAIN/" 301
expect_code "HTTPS 首頁" "https://$DOMAIN/" 200
expect_code "健康檢查 /healthz" "https://$DOMAIN/healthz" 200
expect_code "部署資料夾不可被讀取" "https://$DOMAIN/deploy/linux/setup.sh" 403
check "首頁內容是字卡" bash -c "curl -sk --resolve '$DOMAIN:443:127.0.0.1' https://$DOMAIN/ | grep -q '<title>字卡</title>'"
check "manifest MIME 是 application/manifest+json" bash -c "curl -skI --resolve '$DOMAIN:443:127.0.0.1' https://$DOMAIN/manifest.json | grep -qi 'content-type: application/manifest+json'"
check "有 X-Content-Type-Options 安全標頭" bash -c "curl -skI --resolve '$DOMAIN:443:127.0.0.1' https://$DOMAIN/ | grep -qi 'x-content-type-options: nosniff'"

echo "== 4. HTTPS 憑證"
check "憑證檔存在" test -s "$CERT"
check "憑證 30 天內不會過期" openssl x509 -in "$CERT" -noout -checkend 2592000
check "私鑰權限為 600" bash -c "[[ \$(stat -c %a /etc/ssl/wordcard/wordcard.key) == 600 ]]"

echo "== 5. 防火牆 (ufw)"
UFW="$(ufw status 2>/dev/null)"
if grep -q "Status: active" <<<"$UFW"; then ok "ufw 已啟用"; else bad "ufw 已啟用"; fi
if grep -Eq "OpenSSH|22/tcp" <<<"$UFW"; then ok "允許 SSH"; else bad "允許 SSH"; fi
if grep -Eq "Nginx Full|443" <<<"$UFW"; then ok "允許 HTTP/HTTPS"; else bad "允許 HTTP/HTTPS"; fi

echo "== 6. 排程與維運腳本"
check "cron 排程檔存在" test -s /etc/cron.d/wordcard
check "wordcard-update 已安裝" test -x /usr/local/bin/wordcard-update
check "wordcard-healthcheck 已安裝" test -x /usr/local/bin/wordcard-healthcheck

echo
echo "結果：通過 $PASS 項，失敗 $FAIL 項"
[[ $FAIL -eq 0 ]]
