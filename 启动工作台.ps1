$ErrorActionPreference = 'Stop'
$workspaceDirectory = $PSScriptRoot
$previewDirectory = Join-Path $workspaceDirectory 'demo'
$previewRuntime = Join-Path $workspaceDirectory '.runtime'
New-Item -ItemType Directory -Path $previewRuntime -Force | Out-Null
try {
    $previewResponse = Invoke-WebRequest -Uri 'http://127.0.0.1:3014/index.html' -UseBasicParsing -TimeoutSec 2
    if ($previewResponse.Content -notmatch 'bootstrap.mjs|studio.mjs') { throw '端口已被其他服务占用。' }
} catch {
    if (Get-NetTCPConnection -State Listen -LocalPort 3014 -ErrorAction SilentlyContinue) {
        throw '3014端口已被其他服务占用，请先核对该服务。'
    }
    $previewPython = (Get-Command python -ErrorAction Stop).Source
    Start-Process -FilePath $previewPython -ArgumentList @(('"'+(Join-Path $previewDirectory 'serve_preview.py')+'"'),'--port','3014','--host','0.0.0.0') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $previewRuntime 'preview-out.log') -RedirectStandardError (Join-Path $previewRuntime 'preview-error.log')
}
Start-Process 'http://127.0.0.1:3014'

# 一键视频拆解的本地桥（3015）：复用 Edge 登录态调用即梦「视频反解」
try {
    $bridgeResponse = Invoke-WebRequest -Uri 'http://127.0.0.1:3015/api/health' -UseBasicParsing -TimeoutSec 2
    $null = $bridgeResponse
} catch {
    if (-not (Get-NetTCPConnection -State Listen -LocalPort 3015 -ErrorAction SilentlyContinue)) {
        $bridgePython = (Get-Command python -ErrorAction Stop).Source
        Start-Process -FilePath $bridgePython -ArgumentList '-m','pipeline.workflow_server','--port','3015' -WorkingDirectory $workspaceDirectory -WindowStyle Hidden -RedirectStandardOutput (Join-Path $previewRuntime 'bridge.log') -RedirectStandardError (Join-Path $previewRuntime 'bridge.err')
    }
}

