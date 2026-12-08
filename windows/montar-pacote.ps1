# Monta o pacote do IP Lojas para Windows com a URL e o TOKEN do servidor.properties (que não vai para o Git).
# Uso (na pasta do projeto):  powershell -ExecutionPolicy Bypass -File .\windows\montar-pacote.ps1
# Saída: build\IP-Lojas-Windows.zip (pasta "IP Lojas Windows") e uma cópia em Downloads. A pasta build\ fica fora do Git.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent

$props = @{}
foreach ($l in Get-Content (Join-Path $raiz 'servidor.properties') -Encoding UTF8) {
    if ($l -match '^\s*([A-Za-z_]+)\s*=\s*(.+?)\s*$') { $props[$Matches[1]] = $Matches[2] }
}
if ($props.URL -notmatch '^https://' -or -not $props.TOKEN) { throw 'servidor.properties sem URL ou TOKEN.' }

$pasta = Join-Path $raiz 'build\IP Lojas Windows'
if (Test-Path $pasta) { Remove-Item $pasta -Recurse -Force }
New-Item -ItemType Directory -Force -Path $pasta | Out-Null

# Os .ps1 saem em UTF-8 COM BOM: sem ele o PowerShell do Windows lê os acentos errado.
$utf8bom = New-Object Text.UTF8Encoding($true)
foreach ($f in 'enviar-ip.ps1', 'instalar.ps1', 'desinstalar.ps1') {
    $t = [IO.File]::ReadAllText((Join-Path $PSScriptRoot $f), [Text.Encoding]::UTF8)
    if ($f -eq 'enviar-ip.ps1') {
        $t = $t.Replace('@@URL@@', $props.URL).Replace('@@TOKEN@@', $props.TOKEN.Replace("'", "''"))
    }
    [IO.File]::WriteAllText((Join-Path $pasta $f), $t, $utf8bom)
}
Copy-Item (Join-Path $PSScriptRoot '*.bat'), (Join-Path $PSScriptRoot 'LEIA-ME.txt') $pasta

$zip = Join-Path $raiz 'build\IP-Lojas-Windows.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path $pasta -DestinationPath $zip
Copy-Item $zip "$env:USERPROFILE\Downloads\IP-Lojas-Windows.zip" -Force
Write-Host "Pacote pronto: $zip (cópia em Downloads)" -ForegroundColor Green
