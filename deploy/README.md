# 字卡 × Linux × vSphere × Cisco 專題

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

三份不必全做，挑一兩個也能成立：

- **只用 Linux**：任何一台 Ubuntu（VirtualBox 也可以）跑 `setup.sh` 即可。
- **Linux + vSphere**：VM 放在 vSphere 上，加上快照還原示範。
- **加上 Cisco**：用 Packet Tracer 畫出這台伺服器在內網的位置，並示範 ACL 擋 ping、放行網頁。

## 為什麼字卡可以這樣部署

字卡是純前端靜態網頁，資料存在 Firebase，所以伺服器只需要提供 4 個檔案（`index.html`、`app.js`、`style.css`、`manifest.json`），不需要資料庫。使用者的瀏覽器仍會直接連 Firebase，因此內網要能透過 NAT 上網。

## 報告可以寫的重點

1. **架構**：為什麼伺服器放 VLAN 20、使用者放 VLAN 10（隔離、ACL 控管）。
2. **安全**：網路層 ACL + 主機層 ufw 雙重防火牆；HTTPS；交換器 port-security、SSH 取代 Telnet。
3. **維運**：cron 自動更新與備份、健康檢查自動重啟、vSphere 快照還原。
4. **示範影片／截圖**：見各資料夾 README 裡的「驗證」表格。
