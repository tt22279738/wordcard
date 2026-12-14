# VMware vSphere：建立字卡伺服器 VM

在 vSphere（ESXi + vCenter，或單台 ESXi Host Client）上建立一台 Ubuntu Server VM 來跑字卡網站。

## VM 規格

| 項目 | 設定 |
|---|---|
| VM 名稱 | `wordcard-web01` |
| Guest OS | Ubuntu Linux (64-bit)，安裝 Ubuntu Server 24.04 LTS |
| vCPU / RAM | 1 vCPU / 2 GB（靜態網站很省資源） |
| 硬碟 | 20 GB，Thin Provision |
| 網卡 | VMXNET3，接 Port Group `PG-Servers-VLAN20` |
| IP | 192.168.20.10/24，閘道 192.168.20.1，DNS 192.168.20.20（與 Packet Tracer 規劃相同） |

## 步驟

1. **上傳 ISO**：Storage → Datastore → Datastore browser → 上傳 `ubuntu-24.04-live-server-amd64.iso` 到 `ISO/` 資料夾。
2. **建立網路**：Networking → 在 vSwitch0（或 Distributed Switch）新增 Port Group `PG-Servers-VLAN20`，VLAN ID 設 **20**。
3. **建立 VM**：Create / Register VM → 依上表設定 → CD/DVD 選 Datastore ISO 並勾 Connect at power on。
4. **安裝 Ubuntu**：開機、開 Console 安裝；網路設定靜態 IP；勾選 *Install OpenSSH server*。
5. **VMware Tools**：Ubuntu 使用 `open-vm-tools`（`setup.sh` 會自動安裝），裝好後 vSphere 上就能看到 VM 的 IP 與正常關機。
6. **快照 1**：部署前先拍快照 `01-clean-os`。
7. **部署字卡**：
   ```bash
   git clone https://github.com/tt22279738/wordcard.git
   cd wordcard/deploy/linux
   sudo bash setup.sh wordcard.lab
   ```
8. **快照 2**：測試成功後拍快照 `02-wordcard-ok`。之後更新壞掉就 *Revert to snapshot*。
9. （有 vCenter 時）**做成範本**：關機 → Clone to Template `tpl-wordcard`，之後 *New VM from Template* 就能快速再開一台（例如測試機 `wordcard-test`）。

## 可以展示的 vSphere 功能

- **快照與還原**：故意刪掉 `/var/www/wordcard/index.html`，網站壞掉 → Revert 到 `02-wordcard-ok` → 恢復。
- **資源監控**：Monitor → Performance 看 CPU、記憶體、網路流量；用多台電腦同時開字卡觀察變化。
- **範本複製**（vCenter）：從範本開第二台 VM，示範擴充。
- **vMotion / HA**（有叢集時才有）：VM 不關機移到另一台 Host，網站不中斷。

## 備份建議

快照不是備份，只適合短期還原點；做完測試請刪除舊快照，避免 delta 檔越長越大。網站資料本身在 Firebase，VM 內只需備份 `/etc/nginx` 和 `/var/www/wordcard`（`update.sh` 每次更新前會自動備份到 `/var/backups/wordcard`）。
