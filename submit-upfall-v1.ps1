# Submit UPFALL LEGENDS v1 ke make.fun (make-minecraft-01)
# CARA PAKAI:
# 1. Simpan file ini di E:\ (mis. E:\submit-upfall-v1.ps1)
# 2. Pastikan jendela record sudah selesai (muncul tulisan "sealed")
# 3. Di PowerShell, jalankan:
#    powershell -ExecutionPolicy Bypass -File E:\submit-upfall-v1.ps1
# Script ini otomatis mengambil commit sha lengkap dan versi Freebuff,
# jadi tidak perlu copy-paste command panjang.

$ErrorActionPreference = 'Stop'

$commit = (git -C E:\upfall-isles rev-parse HEAD).Trim()
Write-Host "commit: $commit"

$fbRaw = (freebuff --version) | Out-String
if ($fbRaw -match '(\d+\.\d+\.\d+)') { $fbVersion = $Matches[1] } else { $fbVersion = $fbRaw.Trim() }
Write-Host "freebuff version: $fbVersion"

node E:\make-minecraft-01-kit\cli\makefun.mjs submit --competition make-minecraft-01 --recording 01a22398-67a4-75f2-990d-ee5f7d1ec935 --repo-url https://github.com/SAKATRA/upfall-isles --repo E:\upfall-isles --commit $commit --title "UPFALL LEGENDS" --keypair C:\Users\Administrator\.makefun\keypairs\https_make.fun.json --harness freebuff --harness-version $fbVersion --provider deepseek --model "DeepSeek V4.1 Flash" --effort Efficient --mcp none --instructions none
