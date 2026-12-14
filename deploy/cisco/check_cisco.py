#!/usr/bin/env python3
"""Cisco 設定檔靜態檢查（Packet Tracer 無法自動化，所以先檢查設定是否前後一致）。

用法：python3 deploy/cisco/check_cisco.py
檢查 R1.txt、SW1.txt 與 README 的 IP 規劃是否一致，例如：
  - R1 子介面的 VLAN 都有在 SW1 建立，且 trunk 有放行
  - 每個交換器 port 只被設定一次，access VLAN 都存在
  - ACL 有定義也有套用，放行的伺服器 IP 和 IP 規劃表相同
  - DHCP 發的閘道、DNS 和規劃表相同
"""
import ipaddress
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
R1 = (HERE / "R1.txt").read_text(encoding="utf-8")
SW1 = (HERE / "SW1.txt").read_text(encoding="utf-8")
README = (HERE / "README.md").read_text(encoding="utf-8")
VSPHERE = (HERE.parent / "vsphere" / "README.md").read_text(encoding="utf-8")

errors = []
passed = 0


def check(cond, msg):
    global passed
    if cond:
        passed += 1
        print(f"  [通過] {msg}")
    else:
        errors.append(msg)
        print(f"  [失敗] {msg}")


def blocks(config):
    """把設定切成 {'interface X': [子指令...]}。"""
    result, current = {}, None
    for raw in config.splitlines():
        line = raw.rstrip()
        if not line or line.lstrip().startswith("!"):
            continue
        if not line.startswith(" "):
            current = line.strip()
            result.setdefault(current, [])
        elif current and line.strip() != "exit":
            result[current].append(line.strip())
    return result


def expand_range(spec):
    """'FastEthernet0/3 - 10' -> ['FastEthernet0/3', ..., 'FastEthernet0/10']"""
    m = re.match(r"(\S+?)(\d+)/(\d+)\s*-\s*(\d+)", spec)
    if not m:
        return [spec]
    name, slot, start, end = m.group(1), m.group(2), int(m.group(3)), int(m.group(4))
    return [f"{name}{slot}/{i}" for i in range(start, end + 1)]


r1, sw = blocks(R1), blocks(SW1)

print("== R1 路由器")
subifs = {}
for head, cmds in r1.items():
    m = re.match(r"interface (GigabitEthernet0/0\.(\d+))", head)
    if not m:
        continue
    enc = next((c for c in cmds if c.startswith("encapsulation dot1Q")), "")
    ip = next((c for c in cmds if c.startswith("ip address")), "")
    vlan = int(enc.split()[-1]) if enc else None
    check(vlan == int(m.group(2)), f"{m.group(1)} 的 dot1Q VLAN 和子介面編號一致")
    if ip:
        _, _, addr, mask = ip.split()
        subifs[vlan] = ipaddress.ip_interface(f"{addr}/{mask}")
check(set(subifs) == {10, 20, 99}, f"R1 有 VLAN 10/20/99 三個子介面（實際：{sorted(subifs)}）")
check("no shutdown" in r1.get("interface GigabitEthernet0/0", []), "G0/0 實體介面有 no shutdown")

nat_inside = [h for h, c in r1.items() if "ip nat inside" in c]
nat_outside = [h for h, c in r1.items() if "ip nat outside" in c]
check(nat_inside and nat_outside, "NAT 有設定 inside 與 outside 介面")
check(re.search(r"^ip nat inside source list (\d+) interface \S+ overload", R1, re.M), "有 NAT overload (PAT)")

acl_name = "TO-SERVERS"
check(f"ip access-list extended {acl_name}" in r1, f"ACL {acl_name} 有定義")
applied = [h for h, c in r1.items() if f"ip access-group {acl_name} out" in c]
check(applied == ["interface GigabitEthernet0/0.20"], f"ACL {acl_name} 套用在伺服器 VLAN 20 子介面的 out 方向")
acl = r1.get(f"ip access-list extended {acl_name}", [])
check(acl and acl[-1] == "deny ip any any", "ACL 最後一行是 deny ip any any")

dhcp = r1.get("ip dhcp pool VLAN10", [])
gw = next((c.split()[-1] for c in dhcp if c.startswith("default-router")), None)
dns = next((c.split()[-1] for c in dhcp if c.startswith("dns-server")), None)
check(gw == str(subifs.get(10, "").ip if 10 in subifs else ""), "DHCP 預設閘道 = R1 VLAN 10 介面 IP")
check(R1.rstrip().endswith("write memory"), "R1 設定最後有 write memory")

print("== SW1 交換器")
vlans = {int(h.split()[1]) for h in sw if re.fullmatch(r"vlan \d+", h)}
check({10, 20, 99} <= vlans, f"SW1 建立了 VLAN 10/20/99（實際：{sorted(vlans)}）")
trunk = sw.get("interface GigabitEthernet0/1", [])
allowed = next((c.split()[-1] for c in trunk if "trunk allowed vlan" in c), "")
check("switchport mode trunk" in trunk, "G0/1 是 trunk")
check(set(map(int, allowed.split(","))) == set(subifs) if allowed else False,
      f"trunk 放行的 VLAN ({allowed}) 和 R1 子介面相同")

port_owner = {}
for head, cmds in sw.items():
    m = re.match(r"interface (?:range )?(FastEthernet.+)", head)
    if not m:
        continue
    for port in expand_range(m.group(1)):
        if port in port_owner:
            check(False, f"{port} 被重複設定")
        port_owner[port] = cmds
    acc = next((c for c in cmds if c.startswith("switchport access vlan")), None)
    if acc:
        check(int(acc.split()[-1]) in vlans, f"{m.group(1)} 的 access VLAN {acc.split()[-1]} 存在")
check(len(port_owner) == 24, f"FastEthernet0/1-24 全部都有設定（實際 {len(port_owner)} 個）")
unused = [p for p, c in port_owner.items() if "shutdown" in c]
check(all("switchport access vlan 999" in port_owner[p] for p in unused), "關閉的 port 都放到 unused VLAN 999")
check("transport input ssh" in sw.get("line vty 0 4", []), "VTY 只允許 SSH")
svi = next((c for c in sw.get("interface Vlan99", []) if c.startswith("ip address")), "")
if svi and 99 in subifs:
    _, _, addr, mask = svi.split()
    check(ipaddress.ip_interface(f"{addr}/{mask}").network == subifs[99].network, "SW1 管理 IP 和 R1 VLAN 99 同網段")
check(SW1.rstrip().endswith("write memory"), "SW1 設定最後有 write memory")

print("== 和 IP 規劃表 / vSphere 文件一致")
table = dict(re.findall(r"^\| (Web-WORDCARD|DNS) \| Fa0 \| 20 \| ([\d.]+)/24", README, re.M))
web, dns_ip = table.get("Web-WORDCARD"), table.get("DNS")
check(web and dns_ip, "README 的 IP 規劃表有 Web 與 DNS 伺服器")
if web and dns_ip:
    check(ipaddress.ip_address(web) in subifs[20].network, f"Web {web} 在 VLAN 20 網段內")
    check(f"host {web} eq www" in R1 and f"host {web} eq 443" in R1, f"ACL 放行 {web} 的 80/443")
    check(f"host {dns_ip} eq domain" in R1, f"ACL 放行 DNS {dns_ip}")
    check(dns == dns_ip, f"DHCP 發的 DNS ({dns}) = 規劃表的 DNS ({dns_ip})")
    check(f"IP | {web}/24" in VSPHERE, f"vSphere VM 的 IP 也是 {web}")
    check("VLAN ID 設 **20**" in VSPHERE, "vSphere Port Group 用 VLAN 20")

print()
print(f"結果：通過 {passed} 項，失敗 {len(errors)} 項")
sys.exit(1 if errors else 0)
