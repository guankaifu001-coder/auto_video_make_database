param([switch]$NoOpen)
$ErrorActionPreference = 'Stop'
$workspaceDirectory = $PSScriptRoot
$previewDirectory = Join-Path $workspaceDirectory 'demo'
$runtime = Join-Path $workspaceDirectory '.runtime'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$port = (Get-Content -LiteralPath (Join-Path $previewDirectory 'runtime-config.json') -Raw | ConvertFrom-Json).backendPort
$homeUrl = 'http://127.0.0.1:3014/'
function Test-VideoStudioReady([string]$Url, [string]$Kind) {
    try {
        $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
        if ($Kind -eq 'backend') {
            $info = $response.Content | ConvertFrom-Json
            return ($info.workerProtocol -eq 4 -and $info.ok)
        }
        return ($response.Content -match 'bootstrap.mjs|studio.mjs')
    } catch { return $false }
}

function Start-VideoStudioService([int]$PortNumber, [string]$Kind, [string]$Url, [string[]]$Arguments) {
    if (Test-VideoStudioReady $Url $Kind) { return }
    $listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if ($listeners.Port -notcontains $PortNumber) {
        $python = (Get-Command python -ErrorAction Stop).Source
        $log = Join-Path $runtime ("studio-" + $Kind)
        Start-Process -FilePath $python -ArgumentList $Arguments -WorkingDirectory $workspaceDirectory -WindowStyle Hidden -RedirectStandardOutput ($log + '.log') -RedirectStandardError ($log + '.err')
    }
    for ($n = 0; $n -lt 18; $n++) {
        Start-Sleep -Milliseconds 450
        if (Test-VideoStudioReady $Url $Kind) { return }
    }
    throw "服务 $PortNumber 未就绪。请检查端口占用和 .runtime 目录中的 studio-$Kind.err 日志。"
}

Start-VideoStudioService $port 'backend' "http://127.0.0.1:$port/api/health" @('-m','pipeline.workflow_server','--host','127.0.0.1','--port',"$port")
Start-VideoStudioService 3014 'web' ($homeUrl + 'index.html') @('demo/serve_preview.py','--host','127.0.0.1','--port','3014')
$null = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/catalog-batch" -TimeoutSec 8
$release = (Invoke-RestMethod -Uri ($homeUrl + 'build.json') -TimeoutSec 5).version
Write-Host "视频工作台已就绪  $homeUrl  $release"
if (-not $NoOpen) {
    $address = $homeUrl + '?v=' + $release
    $edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
    if (Test-Path -LiteralPath $edge) { Start-Process -FilePath $edge -ArgumentList @('--new-window', $address) }
    else { Start-Process $address }
}
