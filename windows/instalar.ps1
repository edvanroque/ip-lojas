# Instalador do IP Lojas para Windows. Abra pelo "Instalar IP Lojas.bat" (ele pede a permissão de administrador).
# O que faz: pergunta o telefone e o nome da loja, copia o enviador para C:\ProgramData\IPLojas, cria a tarefa
# agendada "IP Lojas" (todo dia às 9h e às 15h, mesmo sem ninguém logado) e faz um envio de teste na hora.
$ErrorActionPreference = 'Stop'
$NOME_TAREFA = 'IP Lojas'
$destino = Join-Path $env:ProgramData 'IPLojas'

function Pausar { Write-Host ''; Read-Host 'Aperte ENTER para fechar' | Out-Null }

try {
    Write-Host ''
    Write-Host '=== IP Lojas - instalação no Windows ===' -ForegroundColor Cyan
    Write-Host ''

    $origem = Join-Path $PSScriptRoot 'enviar-ip.ps1'
    if (-not (Test-Path $origem)) {
        throw 'Não achei o arquivo enviar-ip.ps1. Extraia a pasta inteira do .zip antes de abrir o instalador.'
    }
    $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
        [Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $admin) { throw 'Abra pelo arquivo "Instalar IP Lojas.bat" e responda SIM na pergunta do Windows.' }

    # Instalação anterior: mostra os dados atuais (ENTER mantém).
    $atual = $null
    $arqCfg = Join-Path $destino 'config.json'
    if (Test-Path $arqCfg) { try { $atual = Get-Content $arqCfg -Raw -Encoding UTF8 | ConvertFrom-Json } catch { } }

    do {
        $dica = if ($atual.telefone) { " [ENTER = $($atual.telefone)]" } else { '' }
        $t = Read-Host "Telefone da loja com DDD$dica"
        if (-not $t -and $atual.telefone) { $t = $atual.telefone }
        $d = $t -replace '\D', ''
        $ok = $d.Length -eq 10 -or $d.Length -eq 11
        if (-not $ok) { Write-Host 'Telefone inválido: digite o DDD e o número (10 ou 11 números).' -ForegroundColor Yellow }
    } until ($ok)
    $telefone = if ($d.Length -eq 11) { "($($d.Substring(0,2))) $($d.Substring(2,5))-$($d.Substring(7))" }
                else { "($($d.Substring(0,2))) $($d.Substring(2,4))-$($d.Substring(6))" }

    do {
        $dica = if ($atual.loja) { " [ENTER = $($atual.loja)]" } else { '' }
        $loja = (Read-Host "Nome da loja$dica").Trim()
        if (-not $loja -and $atual.loja) { $loja = $atual.loja }
        if (-not $loja) { Write-Host 'Digite o nome da loja.' -ForegroundColor Yellow }
    } until ($loja)

    New-Item -ItemType Directory -Force -Path $destino | Out-Null
    Copy-Item $origem (Join-Path $destino 'enviar-ip.ps1') -Force
    Set-Content -Path $arqCfg -Value (@{ telefone = $telefone; loja = $loja } | ConvertTo-Json) -Encoding UTF8

    # Tarefa agendada: 9h e 15h, conta SYSTEM (roda sem ninguém logado e sem abrir janela).
    # PC desligado na hora -> roda assim que ligar. Falhou (sem internet) -> repete a cada 30 min, até 5 vezes.
    $acao = New-ScheduledTaskAction -Execute 'powershell.exe' `
        -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$destino\enviar-ip.ps1`""
    $gatilhos = (New-ScheduledTaskTrigger -Daily -At '09:00'), (New-ScheduledTaskTrigger -Daily -At '15:00')
    $ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -RunOnlyIfNetworkAvailable -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 30) `
        -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
    $conta = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    Register-ScheduledTask -TaskName $NOME_TAREFA -Action $acao -Trigger $gatilhos -Settings $ajustes -Principal $conta `
        -Description 'Envia o IP da loja para a planilha IP Lojas (9h e 15h).' -Force | Out-Null

    Write-Host ''
    Write-Host 'Instalado. Fazendo um envio de teste...' -ForegroundColor Cyan
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $destino 'enviar-ip.ps1') -Teste
    Write-Host ''
    if ($LASTEXITCODE -eq 0) {
        Write-Host "PRONTO! A loja `"$loja`" vai enviar o IP todo dia às 9h e às 15h." -ForegroundColor Green
    } else {
        Write-Host 'A instalação foi feita, mas o envio de teste FALHOU (veja a mensagem acima).' -ForegroundColor Yellow
        Write-Host 'Confira a internet deste computador. Os envios das 9h e das 15h vão tentar de novo sozinhos.'
    }
} catch {
    Write-Host ''
    Write-Host "ERRO: $($_.Exception.Message)" -ForegroundColor Red
}
Pausar
