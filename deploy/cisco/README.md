# Cisco Packet Tracer：字卡網路拓樸

用 Packet Tracer 模擬「學校／公司內網使用字卡」的網路：使用者在 VLAN 10，字卡伺服器在 VLAN 20，透過路由器、DNS、ACL 存取，並經 NAT 連到網際網路上的 Firebase。

## 拓樸

```
                 [ ISP Router ] 203.0.113.1
                       |  (Firebase / Internet)
                  G0/1 | 203.0.113.2
                    [ R1 ] 2911
                  G0/0 | trunk (VLAN 10,20,99)
                  G0/1 |
                    [ SW1 ] 2960
     ┌───────────┬─────┴─────┬──────────────┐
  Fa0/1       Fa0/2       Fa0/3-10        Fa0/24
 VLAN 20     VLAN 20      VLAN 10         VLAN 99
[Web-WORDCARD] [DNS]   [PC / Laptop]    [Admin-PC]
```

## IP 規劃

| 裝置 | 介面 | VLAN | IP | 閘道 |
|---|---|---|---|---|
| R1 | G0/0.10 | 10 Clients | 192.168.10.1/24 | – |
| R1 | G0/0.20 | 20 Servers | 192.168.20.1/24 | – |
| R1 | G0/0.99 | 99 Management | 192.168.99.1/24 | – |
| R1 | G0/1 | – | 203.0.113.2/30 | 203.0.113.1 |
| SW1 | Vlan99 | 99 | 192.168.99.2/24 | 192.168.99.1 |
| Web-WORDCARD | Fa0 | 20 | 192.168.20.10/24 | 192.168.20.1 |
| DNS | Fa0 | 20 | 192.168.20.20/24 | 192.168.20.1 |
| PC / Laptop | Fa0 | 10 | DHCP（.11 起） | 192.168.10.1 |
| Admin-PC | Fa0 | 99 | 192.168.99.10/24 | 192.168.99.1 |

> 192.168.20.10 就是 vSphere 上那台 Ubuntu VM 在真實環境用的 IP，兩邊規劃一致。

## 建置步驟

1. 放置裝置：2911 Router ×2（R1、ISP）、2960 Switch ×1、Server ×2、PC ×2、Laptop ×1、Admin PC ×1。
2. 接線：R1 G0/0 ↔ SW1 G0/1；R1 G0/1 ↔ ISP G0/0；Web Fa0 ↔ SW1 Fa0/1；DNS ↔ Fa0/2；PC ↔ Fa0/3 起；Admin ↔ Fa0/24。
3. 貼上設定：R1 用 [R1.txt](R1.txt)、SW1 用 [SW1.txt](SW1.txt)。
4. ISP Router：`interface g0/0` → `ip address 203.0.113.1 255.255.255.252` → `no shutdown`。
5. **Web-WORDCARD 伺服器**：設定靜態 IP；Services → HTTP 開啟 HTTP 與 HTTPS，把 `index.html` 改成字卡首頁（可貼上簡化版的標題與說明，Packet Tracer 不會執行 JavaScript）。
6. **DNS 伺服器**：Services → DNS → On，新增 A 紀錄 `wordcard.lab → 192.168.20.10`。
7. PC 的 IP Configuration 選 DHCP，確認拿到 192.168.10.x 與 DNS 192.168.20.20。

## 驗證（截圖放進報告）

| 測試 | 位置 | 預期結果 |
|---|---|---|
| `ipconfig` | PC | 拿到 192.168.10.x、DNS 192.168.20.20 |
| Web Browser 開 `http://wordcard.lab` | PC | 看到字卡頁面（DNS + 路由成功） |
| `ping 192.168.20.10` | PC | **失敗**（ACL 只放行 HTTP/HTTPS） |
| `ssh -l admin 192.168.99.2` | Admin-PC | 可登入 SW1 |
| `show ip nat translations` | R1 | 看到內網位址被轉成 203.0.113.2 |
| `show access-lists` | R1 | 看到 permit/deny 的比對次數 |
| `show vlan brief`、`show interfaces trunk` | SW1 | VLAN 與 trunk 正確 |

## 和真實部署的對應

| Packet Tracer | 真實環境 |
|---|---|
| Web-WORDCARD Server | vSphere 上的 Ubuntu VM（nginx，見 `../linux`） |
| VLAN 20 | vSphere 的 Port Group `PG-Servers-VLAN20` |
| ACL TO-SERVERS | VM 內的 `ufw` 只開 22/80/443 |
| DNS A 紀錄 | 使用者電腦的 hosts 檔或內部 DNS |
| ISP / Internet | Firebase Auth 與 Firestore |
