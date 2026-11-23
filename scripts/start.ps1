# Inicia o Code Room (serviço local) e abre o navegador já autenticado.
# - Se existir runtime\node.exe (pacote Windows), usa esse Node: não precisa ter Node instalado.
# - Pacote Windows: os dados ficam em %LOCALAPPDATA%\CodeRoom\data (fora da pasta do programa, para atualizar sem perder nada).
#   Rodando pelo código-fonte, ficam em .data\ dentro do projeto. CODE_ROOM_DATA e CODE_ROOM_PORT têm prioridade.
# - CODE_ROOM_NO_BROWSER=1 não abre o navegador (usado nos testes).
# - No primeiro uso do pacote Windows pergunta se quer o ícone na área de trabalho (uma vez só).
# -Silencioso: só inicia o serviço e o ícone da bandeja (sem abrir janela nem perguntar nada). É o que o "Iniciar com o Windows" usa.
param([switch]$Silencioso, [switch]$Nico)
if ($Silencioso) { $env:CODE_ROOM_NO_BROWSER = '1'; $env:CODE_ROOM_NO_PROMPT = '1' }
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$bundledNode = Join-Path $projectRoot 'runtime\node.exe'
$packaged = Test-Path -LiteralPath $bundledNode
$nodePath = if ($packaged) { $bundledNode } else { (Get-Command node.exe -ErrorAction Stop).Source }
if ($packaged) { $env:PATH = $env:PATH + ';' + (Join-Path $projectRoot 'runtime') }   # no fim: o Node do sistema, se houver, tem prioridade
$dataDir = if ($env:CODE_ROOM_DATA) { $env:CODE_ROOM_DATA } elseif ($packaged) { Join-Path $env:LOCALAPPDATA 'CodeRoom\data' } else { Join-Path $projectRoot '.data' }
# Porta: CODE_ROOM_PORT manda. Sem ela, usa 4780 (ou a última escolhida, guardada em port.txt). Se a porta estiver
# ocupada por outro programa, escolhe uma porta livre entre 4781 e 4799. A abertura normal reaproveita um Code Room já ativo.
function Test-PortaEmUso([int]$p) { try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', $p); $c.Close(); $true } catch { $false } }
# A caixa de erro só aparece quando há uma pessoa para ver (CODE_ROOM_NO_PROMPT=1, usado nos testes, na atualização e no início silencioso, só escreve o erro: uma caixa invisível travaria o processo para sempre).
function Show-Erro([string]$msg) { Write-Host $msg; if ($dataDir) { try { Add-Content -LiteralPath (Join-Path $dataDir 'start-error.log') -Value ('{0:s} {1}' -f (Get-Date), $msg) } catch {} }; if ($env:CODE_ROOM_NO_PROMPT -ne '1') { try { Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show($msg, 'Code Room', 'OK', 'Error') } catch {} } }
trap { Show-Erro ("O Code Room não abriu.`n`n" + $_.Exception.Message); exit 1 }
$portFile = Join-Path $dataDir 'port.txt'
$portaExplicita = [bool]$env:CODE_ROOM_PORT
$port = 4780
if ($env:CODE_ROOM_PORT) { $port = [int]$env:CODE_ROOM_PORT }
elseif (Test-Path -LiteralPath $portFile) { try { $port = [int](Get-Content -LiteralPath $portFile -Raw).Trim() } catch { $port = 4780 } }
$env:CODE_ROOM_DATA = $dataDir
$keyFile = Join-Path $dataDir 'access.key'
$reachable = $false
function Test-NossoServico([int]$p) {
  if (-not (Test-Path -LiteralPath $keyFile)) { return $false }
  try { $k = (Get-Content -LiteralPath $keyFile -Raw).Trim(); $null = Invoke-RestMethod -Uri "http://127.0.0.1:$p/api/whoami" -Headers @{'X-Code-Room-Key'=$k} -TimeoutSec 4; $true } catch { $false }
}
function Test-OutroCodeRoom([int]$p) {
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$p/manifest.webmanifest" -TimeoutSec 2
    $manifest = if ($response.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($response.Content) } else { $response.Content }
    return (($manifest | ConvertFrom-Json).name -eq 'Code Room')
  } catch { return $false }
}
function Focus-JanelaExistente([int]$porta) {
  try {
    $shell = New-Object -ComObject WScript.Shell
    if ($shell.AppActivate("Code Room · $porta")) { return $true }
    $proc = Get-Process msedge, chrome -ErrorAction SilentlyContinue | Where-Object {
      $_.MainWindowTitle -match ("^(?:\(\d+\) )?Code Room · " + $porta + "(?:$| [-–—] )") -or
      $_.MainWindowTitle -match '^(?:\(\d+\) )?Code Room(?:$| [-–—] )'
    } | Select-Object -First 1
    if ($proc) { return [bool]$shell.AppActivate([int]$proc.Id) }
    return $false
  } catch { return $false }
}
$guardaInicio = $null
$guardaAdquirida = $false
try {
if (-not $portaExplicita -and $env:CODE_ROOM_ALLOW_MULTI -ne '1') {
  $guardaInicio = New-Object System.Threading.Mutex($false, 'Local\CodeRoom.Inicio')
  try { $guardaAdquirida = $guardaInicio.WaitOne(15000) } catch [System.Threading.AbandonedMutexException] { $guardaAdquirida = $true }
  if (-not $guardaAdquirida) { throw 'Outra abertura do Code Room ainda está em andamento.' }
  $escutas = @([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object Port)
  $candidatas = @($port) + @(4780..4799 | Where-Object { $_ -ne $port })
  foreach ($candidata in $candidatas) {
    if ($escutas -notcontains $candidata -or -not (Test-OutroCodeRoom $candidata)) { continue }
    if (Test-NossoServico $candidata) { $port = $candidata; break }
    Write-Host "O Code Room na porta $candidata já está aberto."
    if ($env:CODE_ROOM_NO_BROWSER -ne '1' -and -not (Focus-JanelaExistente $candidata)) {
      $ativo = "http://127.0.0.1:$candidata/" + $(if ($Nico) { '?nico=1' } else { '' })
      Start-Process -FilePath $ativo
    }
    return
  }
}
if (-not $portaExplicita -and (Test-PortaEmUso $port) -and -not (Test-NossoServico $port)) {
  $livre = 4781..4799 | Where-Object { -not (Test-PortaEmUso $_) } | Select-Object -First 1
  if (-not $livre) { throw "As portas 4780 a 4799 estão ocupadas. Feche outro Code Room ou defina CODE_ROOM_PORT." }
  $port = $livre
}
$env:CODE_ROOM_PORT = [string]$port
if (-not $portaExplicita) { New-Item -ItemType Directory -Path $dataDir -Force | Out-Null; Set-Content -LiteralPath $portFile -Value $port }
$base = "http://127.0.0.1:$port"
$alreadyRunning = $false
if (Test-Path -LiteralPath $keyFile) {
  try {
    $key = (Get-Content -LiteralPath $keyFile -Raw).Trim()
    $null = Invoke-RestMethod -Uri "$base/api/whoami" -Headers @{'X-Code-Room-Key'=$key} -TimeoutSec 4
    $reachable = $true
    $alreadyRunning = $true
    $state = Invoke-RestMethod -Uri "$base/api/state" -Headers @{'X-Code-Room-Key'=$key} -TimeoutSec 4
    $expected = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
    if ($state.runtime.version -ne $expected) {
      Write-Host "Um Code Room da versao $($state.runtime.version) ainda esta ativo (esperado: $expected)."
      Write-Host 'Feche-o (atalho "Fechar o Code Room" ou o Gerenciador de Tarefas, processo node) e abra de novo. Nada foi encerrado automaticamente.'
      if ($env:CODE_ROOM_NO_PROMPT -ne '1') { Read-Host 'Pressione Enter para sair' }
      exit 1
    }
  } catch {}
}
if (-not $reachable) {
  New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
  # Logs: com o serviço parado, guarda o log grande como .1 (um só de reserva) para a pasta de dados não crescer sem limite.
  foreach ($lf in 'server.log', 'server-error.log') { $lp = Join-Path $dataDir $lf; try { if ((Test-Path -LiteralPath $lp) -and ((Get-Item -LiteralPath $lp).Length -gt 5MB)) { Move-Item -LiteralPath $lp -Destination ($lp + '.1') -Force } } catch {} }
  $serverFile = Join-Path $projectRoot 'server\main.mjs'
  $process = Start-Process -FilePath $nodePath -ArgumentList ('"' + $serverFile + '"') -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $dataDir 'server.log') -RedirectStandardError (Join-Path $dataDir 'server-error.log')
  for ($attempt=0; $attempt -lt 40; $attempt++) {
    Start-Sleep -Milliseconds 300
    if ($process.HasExited) { throw "O serviço não iniciou. Consulte $dataDir\server-error.log." }
    if (Test-Path -LiteralPath $keyFile) {
      try {
        $key = (Get-Content -LiteralPath $keyFile -Raw).Trim()
        $null = Invoke-RestMethod -Uri "$base/api/whoami" -Headers @{'X-Code-Room-Key'=$key} -TimeoutSec 1
        $reachable=$true; break
      } catch {}
    }
  }
  if (-not $reachable) { throw 'Não foi possível conectar ao Code Room.' }
}
# Primeiro uso do pacote Windows: pergunta UMA vez se quer o ícone na área de trabalho (e no menu Iniciar).
# CODE_ROOM_NO_PROMPT=1 não pergunta (testes); CODE_ROOM_ATALHOS_AUTO=1 responde "sim" sozinho (testes).
$asked = Join-Path $dataDir 'atalhos-perguntado'
if ($packaged -and -not (Test-Path -LiteralPath $asked) -and $env:CODE_ROOM_NO_PROMPT -ne '1') {
  try {
    $yes = $true
    if ($env:CODE_ROOM_ATALHOS_AUTO -ne '1') {
      Add-Type -AssemblyName System.Windows.Forms
      $yes = [System.Windows.Forms.MessageBox]::Show("Quer criar um ícone do Code Room na área de trabalho e no menu Iniciar?`n`nVocê pode apagar o ícone quando quiser.", 'Code Room', 'YesNo', 'Question') -eq 'Yes'
    }
    if ($yes) { & (Join-Path $PSScriptRoot 'criar-atalhos.ps1') | Out-Null }
    Set-Content -LiteralPath $asked -Value (Get-Date -Format o)
  } catch {}
}
# Ícone na bandeja do sistema (um só por Code Room; CODE_ROOM_SEM_BANDEJA=1 desliga, usado nos testes).
if ($env:CODE_ROOM_SEM_BANDEJA -ne '1' -and (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'bandeja.ps1'))) {
  try { Start-Process -FilePath (Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe') -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ('"' + (Join-Path $PSScriptRoot 'bandeja.ps1') + '"')) -WindowStyle Hidden } catch {}
}
# Abre como janela de app (sem abas nem barra de endereço) com o Edge ou o Chrome, que já existem na maioria dos PCs.
# Se não achar nenhum, ou com CODE_ROOM_JANELA=navegador, abre no navegador padrão. Fechar a janela NÃO encerra o serviço.
function Find-Navegador {
  $achados = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")
  foreach ($c in $achados) { try { if (Test-Path -LiteralPath $c) { return $c } } catch {} }
  $null
}
if ($env:CODE_ROOM_NO_BROWSER -ne '1') {
  if ($alreadyRunning -and -not $Nico -and (Focus-JanelaExistente $port)) { exit 0 }
  $url = "$base/" + $(if ($Nico) { '?nico=1' } else { '' }) + '#' + $key
  $nav = if ($env:CODE_ROOM_JANELA -eq 'navegador') { $null } else { Find-Navegador }
  if ($nav) { Start-Process -FilePath $nav -ArgumentList @("--app=$url", '--window-size=1366,880') }
  else { Start-Process -FilePath $url }
}
} finally {
  if ($guardaAdquirida) { $guardaInicio.ReleaseMutex() }
  if ($guardaInicio) { $guardaInicio.Dispose() }
}
