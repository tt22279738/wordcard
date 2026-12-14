# Linux：在 Ubuntu Server 自架字卡

| 檔案 | 用途 |
|---|---|
| `setup.sh` | 一鍵安裝：nginx、HTTPS 自簽憑證、ufw 防火牆、cron 排程 |
| `wordcard.conf` | nginx 站台設定（HTTP→HTTPS、gzip、安全性標頭、`/healthz`） |
| `update.sh` | 從 GitHub 拉新版，更新前自動備份，保留 7 份 |
| `healthcheck.sh` | 每 5 分鐘檢查網站，掛掉就重啟 nginx 並寫入 syslog |
| `verify.sh` | 部署後檢查 20 多項：檔案、nginx、HTTP/HTTPS、憑證、ufw、排程 |

## 安裝

```bash
sudo apt install -y git
git clone https://github.com/tt22279738/wordcard.git
cd wordcard/deploy/linux
sudo bash setup.sh wordcard.lab
```

在自己的電腦 hosts 檔加入一行（Windows：`C:\Windows\System32\drivers\etc\hosts`）：

```
192.168.20.10  wordcard.lab
```

開啟 `https://wordcard.lab`，自簽憑證會跳警告，按「進階 → 繼續前往」。

> **Firebase 設定**：建議到 Firebase Console → Authentication → Settings → 授權網域 加入 `wordcard.lab`。目前的 Email／密碼登入通常不受影響，但之後若加上 Google 登入等第三方登入，就一定要加。

## 部署後檢查

```bash
sudo wordcard-verify wordcard.lab     # setup.sh 會安裝這個指令
```

每一項都會顯示「通過」或「失敗」，最後統計結果，很適合截圖放進報告。

## 常用指令（報告可截圖）

```bash
systemctl status nginx                       # 服務狀態
sudo nginx -t                                # 檢查設定檔語法
sudo ufw status verbose                      # 防火牆規則
sudo ss -tlnp | grep nginx                   # 確認 80/443 在監聽
sudo tail -f /var/log/nginx/wordcard_access.log   # 即時看誰在用字卡
curl -k https://127.0.0.1/healthz            # 健康檢查
sudo /usr/local/bin/wordcard-update          # 手動更新
cat /etc/cron.d/wordcard                     # 排程
journalctl -t wordcard                       # 健康檢查的異常紀錄
```

## 用 Docker 跑（選用）

```bash
sudo apt install -y docker.io docker-compose-v2
cd wordcard/deploy/docker
sudo docker compose up -d --build
curl http://127.0.0.1:8080/healthz
```

容器只開 HTTP 8080；要 HTTPS 時讓主機的 nginx 用 `proxy_pass http://127.0.0.1:8080;` 轉過去。
