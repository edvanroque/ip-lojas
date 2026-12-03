# Publica uma versão nova do IP Lojas para a atualização automática.
# Uso (na pasta do projeto):  powershell -ExecutionPolicy Bypass -File .\publicar-versao.ps1
# Antes: suba versionCode e versionName em app\build.gradle.kts.
#
# O que faz: compila, confere a assinatura e copia o APK para G:\Meu Drive\APK\IP-Lojas.apk
# (substituir o arquivo mantém o mesmo link). Depois, falta UMA coisa à mão (ou pedir ao Claude):
# na planilha "IPs das Lojas", aba "Versao", linha 2: A = versionCode, B = '<versionName> (com apóstrofo), C = link (não muda).

$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot'
Set-Location $PSScriptRoot

& .\gradlew.bat assembleRelease --console=plain
if ($LASTEXITCODE -ne 0) { throw 'A compilação falhou.' }

$apk = 'app\build\outputs\apk\release\app-release.apk'
$bt = "$env:LOCALAPPDATA\Android\Sdk\build-tools\35.0.0"
$info = & "$bt\aapt2.exe" dump badging $apk | Select-String '^package'
$cert = & "$bt\apksigner.bat" verify --print-certs $apk 2>&1 | Select-String 'DN'
if ("$cert" -notmatch 'CN=IP Lojas') { throw "APK sem a chave própria: $cert" }

Copy-Item $apk 'G:\Meu Drive\APK\IP-Lojas.apk' -Force
Copy-Item $apk "$env:USERPROFILE\Downloads\IP-Lojas.apk" -Force

$codigo = [regex]::Match("$info", "versionCode='(\d+)'").Groups[1].Value
$nome = [regex]::Match("$info", "versionName='([^']+)'").Groups[1].Value
Write-Host ''
Write-Host "APK $nome (código $codigo) copiado para o Drive." -ForegroundColor Green
Write-Host 'Agora, na planilha "IPs das Lojas", aba "Versao", linha 2:' -ForegroundColor Cyan
Write-Host "  A2 = $codigo"
Write-Host "  B2 = '$nome   (com o apóstrofo na frente)"
Write-Host 'Espere o Google Drive terminar de sincronizar (ícone na barra de tarefas) antes de mudar a planilha.'
