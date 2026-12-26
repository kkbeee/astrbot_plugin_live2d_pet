$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$bin = Join-Path $root 'bin'
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
    throw "未找到 C# 编译器: $csc"
}
$outExe = Join-Path $bin 'PetHost.exe'
$tmpDir = Join-Path $root '_build_tmp'
New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
$env:TEMP = $tmpDir
$env:TMP = $tmpDir
try {
    & $csc `
        /nologo `
        /target:winexe `
        /platform:x64 `
        /optimize+ `
        "/out:$outExe" `
        "/r:System.dll" `
        "/r:System.Drawing.dll" `
        "/r:System.Windows.Forms.dll" `
        "/r:System.Web.Extensions.dll" `
        "/r:$bin\Microsoft.Web.WebView2.Core.dll" `
        "/r:$bin\Microsoft.Web.WebView2.WinForms.dll" `
        (Join-Path $root 'PetHost.cs')
    if ($LASTEXITCODE -ne 0) {
        throw "PetHost.exe 编译失败 (exit=$LASTEXITCODE)"
    }
} finally {
    Remove-Item -Recurse -Force $tmpDir -ErrorAction SilentlyContinue
}
$fi = Get-Item $outExe
Write-Host "Built $outExe ($($fi.Length) bytes)"
