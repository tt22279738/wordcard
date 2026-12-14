# 字卡 × Linux × vSphere × Cisco × AWS 專題

把字卡（PWA）從 GitHub Pages 搬到**自己架的伺服器**，並用 Packet Tracer 規劃整個內網：

```
 使用者電腦 (VLAN 10)
        │  DNS 查 wordcard.lab → 192.168.20.10
        ▼
 Cisco 路由器 / 交換器  ── ACL 只放行 HTTP/HTTPS ──┐
        │                                          │ NAT
        ▼                                          ▼
 vSphere ESXi                                網際網路
  └─ VM: Ubuntu Server (VLAN 20, 192.168.20.10)    └─ Firebase Auth / Firestore
       └─ nginx（HTTPS）提供 index.html / app.js
```

| 資料夾 | 技術 | 內容 |
|---|---|---|
| [`vsphere/`](vsphere/README.md) | VMware vSphere | 建 VM、Port Group VLAN 20、快照／範本、還原示範 |
| [`linux/`](linux/README.md) | Linux (Ubuntu) | nginx + HTTPS、ufw、cron 自動更新、健康檢查、Docker |
| [`cisco/`](cisco/README.md) | Cisco Packet Tracer | VLAN、Router-on-a-stick、DHCP、DNS、NAT、ACL、SSH |
| [`docker/`](docker/) | Docker（選用） | nginx:alpine 容器版 |
| [`aws/`](aws/README.md) | AWS | CloudFormation 建 EC2、Security Group、CloudWatch 警報與自動復原 |
| [`ops/`](ops/README.md) | Python / AIOps | 分析 nginx 存取紀錄，用 3-sigma 偵測流量暴增與可疑 IP |

這些不必全做，挑一兩個也能成立：

- **只用 Linux**：任何一台 Ubuntu（VirtualBox 也可以）跑 `setup.sh` 即可。
- **Linux + vSphere**：VM 放在 vSphere 上，加上快照還原示範。
- **加上 Cisco**：用 Packet Tracer 畫出這台伺服器在內網的位置，並示範 ACL 擋 ping、放行網頁。
- **地端 vs. 雲端**：同一份 `setup.sh` 同時部署到 vSphere 和 AWS，比較兩邊的防火牆、監控、故障處理。
- **加上維運**：用 `ops/log_report.py` 分析流量、找出攻擊 IP，再用 ufw 或 ACL 封鎖。

## 為什麼字卡可以這樣部署

字卡是純前端靜態網頁，資料存在 Firebase，所以伺服器只需要提供 4 個檔案（`index.html`、`app.js`、`style.css`、`manifest.json`），不需要資料庫。使用者的瀏覽器仍會直接連 Firebase，因此內網要能透過 NAT 上網。

## 自動檢測（GitHub Actions）

每次推送或開 PR，[`.github/workflows/deploy-checks.yml`](../.github/workflows/deploy-checks.yml) 會自動跑三組檢測，結果在 GitHub 的 **Actions** 頁籤：

| 檢測 | 內容 |
|---|---|
| 靜態檢查 | ShellCheck 檢查腳本、cfn-lint 檢查 AWS 範本、Python 單元測試、`cisco/check_cisco.py` 檢查 VLAN／ACL／IP 規劃是否一致 |
| Linux 實機部署 | 在 GitHub 的 Ubuntu 24.04 機器上真的跑 `setup.sh`，再用 `verify.sh` 逐項驗證 |
| Docker | 建置映像、啟動容器、等健康檢查通過，再用 curl 檢查每個檔案 |

本機也可以手動跑：

```bash
python3 deploy/cisco/check_cisco.py                  # Cisco 設定檢查
python3 -m unittest deploy/ops/test_log_report.py    # Python 測試
sudo wordcard-verify wordcard.lab                    # 在伺服器上檢查部署
```

Packet Tracer 本身無法自動化，`check_cisco.py` 只檢查設定檔前後一致；實際連線請依 [cisco/README.md](cisco/README.md) 的驗證表手動測試。

## 報告可以寫的重點

1. **架構**：為什麼伺服器放 VLAN 20、使用者放 VLAN 10（隔離、ACL 控管）。
2. **安全**：網路層 ACL + 主機層 ufw 雙重防火牆；HTTPS；交換器 port-security、SSH 取代 Telnet。
3. **自動化與檢測**：GitHub Actions 每次修改都自動部署到乾淨的 Ubuntu 並驗證（CI）。
4. **維運**：cron 自動更新與備份、健康檢查自動重啟、vSphere 快照還原、CloudWatch 警報、Python 流量異常偵測。
5. **示範影片／截圖**：見各資料夾 README 裡的「驗證」表格。
