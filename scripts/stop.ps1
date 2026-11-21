# Fecha o serviço do Code Room desta pasta que atende a porta principal (não mexe em nenhum outro processo node,
# nem nos serviços temporários dos roteiros de interface).
# Se houver tarefa rodando, não fecha sem perguntar: pelo atalho aparece uma pergunta; com -Seguro (uso em scripts) recusa com código 3; -Forcar fecha mesmo assim.
param([switch]$Seguro, [switch]$Forcar)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$serverFile = (Join-Path $projectRoot 'server\main.mjs').ToLowerInvariant()
$dataDir = if ($env:CODE_ROOM_DATA) { $env:CODE_ROOM_DATA } else { Join-Path $projectRoot '.data' }
$mainPort = 4780; $portFile = Join-Path $dataDir 'port.txt'; if (Test-Path -LiteralPath $portFile) { $v = (Get-Content -LiteralPath $portFile -Raw).Trim(); if ($v -match '^\d+$') { $mainPort = [int]$v } }
# Só o serviço que atende a porta principal desta pasta. Os serviços temporários dos roteiros de interface rodam o mesmo
# main.mjs (com outra pasta de dados e porta livre) e antes eram derrubados junto, quebrando a bateria no meio.
$owners = @(Get-NetTCPConnection -State Listen -LocalPort $mainPort -ErrorAction SilentlyContinue | ForEach-Object { $_.OwningProcess })
$found = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLowerInvariant().Contains($serverFile) -and $owners -contains $_.ProcessId })
if ($found.Count -eq 0) { Write-Host "O Code Room não está rodando na porta $mainPort."; if ($env:CODE_ROOM_NO_PAUSE -ne '1') { Start-Sleep -Seconds 2 }; exit 0 }
function Get-TarefasAtivas {
  try {
    $keyFile = Join-Path $dataDir 'access.key'; if (-not (Test-Path -LiteralPath $keyFile)) { return 0 }
    $port = $mainPort
    $key = (Get-Content -LiteralPath $keyFile -Raw).Trim()
    $st = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/state" -Headers @{ 'X-Code-Room-Key' = $key } -TimeoutSec 4
    return @($st.runs | Where-Object { $_.status -in 'running', 'queued', 'cancelling' }).Count
  } catch { return 0 }
}
$ativas = Get-TarefasAtivas
if ($ativas -gt 0 -and -not $Forcar) {
  if ($Seguro) { Write-Host "Há $ativas tarefa(s) rodando. Nada foi fechado (use -Forcar para fechar mesmo assim)."; exit 3 }
  if ($env:CODE_ROOM_NO_PAUSE -ne '1') {
    Add-Type -AssemblyName System.Windows.Forms
    $r = [System.Windows.Forms.MessageBox]::Show("Há $ativas tarefa(s) rodando. Se fechar agora, elas serão interrompidas e talvez precisem ser repetidas.`n`nFechar mesmo assim?", 'Code Room', 'YesNo', 'Warning', 'Button2')
    if ($r -ne 'Yes') { Write-Host 'O Code Room continua aberto.'; exit 3 }
  }
}
foreach ($p in $found) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
# A bandeja é do serviço principal: com CODE_ROOM_DATA (serviço de teste) ela fica.
if (-not $env:CODE_ROOM_DATA) {
$bandeja = (Join-Path $PSScriptRoot 'bandeja.ps1').ToLowerInvariant()
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLowerInvariant().Contains($bandeja) -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
Write-Host "Code Room fechado ($($found.Count) processo)."
if ($env:CODE_ROOM_NO_PAUSE -ne '1') { Start-Sleep -Seconds 2 }
exit 0
