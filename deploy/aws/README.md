# AWS：用 CloudFormation 一鍵把字卡部署到 EC2

`wordcard-ec2.yaml` 是一份 CloudFormation 範本（Infrastructure as Code），會自動建立：

| 資源 | 說明 |
|---|---|
| EC2（Ubuntu 24.04，t3.micro） | 開機時用 UserData 自動跑 `deploy/linux/setup.sh`，和 vSphere VM 是同一套部署腳本 |
| Security Group | 只開 22 / 80 / 443，SSH 可限定自己的 IP |
| Elastic IP | 固定公有 IP，重開機不會變 |
| CloudWatch 警報 `wordcard-cpu-high` | CPU 連續 10 分鐘 > 80% 就通知 |
| CloudWatch 警報 `wordcard-system-check-failed` | AWS 主機故障時自動 recover 到健康的主機 |
| SNS Topic（選用） | 填了信箱就會寄警報信 |

## 部署步驟（AWS Console）

1. EC2 → Key Pairs → 建立金鑰對（例如 `wordcard-key`），下載 `.pem`。
2. CloudFormation → Create stack → Upload a template file → 選 `wordcard-ec2.yaml`。
3. 參數：`KeyName` 選剛剛的金鑰；`SSHAllowedCidr` 填 `你的IP/32`；`AlarmEmail` 可填自己的信箱。
4. 建立完成後看 **Outputs** 頁籤的 `WebsiteURL`，大約 3～5 分鐘後網站就會好。
5. 有填信箱的話，記得到信箱按 SNS 的 *Confirm subscription*。

## 用 AWS CLI 部署

```bash
aws cloudformation deploy \
  --stack-name wordcard \
  --template-file wordcard-ec2.yaml \
  --parameter-overrides KeyName=wordcard-key SSHAllowedCidr=1.2.3.4/32

aws cloudformation describe-stacks --stack-name wordcard \
  --query "Stacks[0].Outputs" --output table
```

## 驗證與監控（報告可截圖）

- CloudFormation → Events：看每個資源依序建立。
- EC2 → Instance → Monitoring：CPU、網路流量圖。
- CloudWatch → Alarms：兩個警報的狀態（OK / ALARM）。
- 測試警報：SSH 進去跑 `sudo apt install -y stress && stress --cpu 2 --timeout 900`，約 10 分鐘後 `wordcard-cpu-high` 變成 ALARM 並寄信。
- SSH 進去跑 `python3 /opt/wordcard/deploy/ops/log_report.py /var/log/nginx/wordcard_access.log` 看流量分析。

## 和地端（vSphere）的比較

| | vSphere 地端 | AWS 雲端 |
|---|---|---|
| 建機 | 手動建 VM / 範本複製 | CloudFormation 程式碼自動建立 |
| 防火牆 | Cisco ACL + ufw | Security Group + ufw |
| 監控 | vSphere Performance 圖 | CloudWatch 指標與警報 |
| 故障處理 | 快照還原、HA | auto recover、重建 stack |
| 費用 | 自有硬體 | t3.micro 免費方案內（超過按小時計費） |

## 用完記得刪除

```bash
aws cloudformation delete-stack --stack-name wordcard
```

刪除 stack 會一起刪掉 EC2、EIP 與警報，避免持續計費（沒綁在執行中 EC2 的 EIP 也會收費）。
