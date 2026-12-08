# IP Lojas para Windows: descobre o IP externo da loja e envia para a planilha (mesmo servidor do app Android).
# Roda sozinho pela tarefa agendada "IP Lojas" (9h e 15h), criada pelo instalar.ps1.
# Configuração da loja (telefone e nome) fica em config.json, na mesma pasta. Registro em log.txt.
# URL e TOKEN são preenchidos pelo montar-pacote.ps1 (vêm do servidor.properties, que não vai para o Git).
param([switch]$Teste)

$URL = '@@URL@@'
$TOKEN = '@@TOKEN@@'
$VERSAO = 'win-1.0'
$SERVICOS_IP = 'https://api.ipify.org', 'https://icanhazip.com', 'https://ifconfig.me/ip', 'https://checkip.amazonaws.com'

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$pasta = $PSScriptRoot
$arqLog = Join-Path $pasta 'log.txt'

function Registrar($msg) {
    $linha = (Get-Date -Format 'dd/MM/yyyy HH:mm') + ' - ' + $msg
    Write-Host $linha
    try {
        $antigas = @()
        if (Test-Path $arqLog) { $antigas = @(Get-Content $arqLog -Encoding UTF8 | Select-Object -Last 199) }
        Set-Content -Path $arqLog -Value ($antigas + $linha) -Encoding UTF8
    } catch { }
}

# Sai com 1 quando vale tentar de novo (a tarefa agendada repete sozinha); 0 quando deu certo; 2 quando não adianta repetir.
function Sair($ok, $msg, $tentarDeNovo) {
    Registrar $msg
    if ($ok) { exit 0 }
    if ($tentarDeNovo -and -not $Teste) { exit 1 }
    exit 2
}

function TipoDeRede {
    try {
        $rota = Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric, InterfaceMetric | Select-Object -First 1
        if (-not $rota) { return 'nenhuma' }
        $midia = (Get-NetAdapter -InterfaceIndex $rota.InterfaceIndex).PhysicalMediaType
        if ($midia -match '802\.11') { return 'wifi' }
        if ($midia -match '802\.3') { return 'cabo' }
        return 'outra'
    } catch { return 'outra' }
}

function DescobrirIp {
    foreach ($s in $SERVICOS_IP) {
        try {
            $ip = "$((Invoke-WebRequest -Uri $s -UseBasicParsing -TimeoutSec 15).Content)".Trim()
            if ($ip -match '^[0-9a-fA-F.:]{3,45}$') { return $ip }
        } catch { }
    }
    return $null
}

try {
    $cfg = Get-Content (Join-Path $pasta 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
} catch {
    Sair $false 'Configuração não encontrada: rode o instalador de novo' $false
}
if (-not $cfg.telefone -or -not $cfg.loja -or $URL -notmatch '^https://' -or -not $TOKEN) {
    Sair $false 'Configuração incompleta' $false
}

$rede = TipoDeRede
if ($rede -eq 'nenhuma') { Sair $false 'Sem internet - tentará mais tarde' $true }

$ip = DescobrirIp
if (-not $ip) { Sair $false 'Não foi possível descobrir o IP' $true }

$turno = if ((Get-Date).Hour -lt 12) { 'manha' } else { 'tarde' }
$corpo = @{
    token    = $TOKEN
    cliente  = $cfg.telefone
    loja     = $cfg.loja
    ip       = $ip
    turno    = $turno
    rede     = $rede
    aparelho = "PC $env:COMPUTERNAME"
    versao   = $VERSAO
} | ConvertTo-Json -Compress

try {
    # O Apps Script responde ao POST com um redirecionamento; o Windows segue sozinho até o JSON da resposta.
    $r = Invoke-WebRequest -Uri $URL -Method Post -ContentType 'application/json; charset=utf-8' `
        -Body ([Text.Encoding]::UTF8.GetBytes($corpo)) -UseBasicParsing -TimeoutSec 60
    $resp = $r.Content | ConvertFrom-Json
} catch {
    Sair $false "Falha ao enviar: $($_.Exception.Message)" $true
}

if ($resp.ok) {
    $extra = if ($resp.mudou) { ' (IP MUDOU)' } else { '' }
    $nomeTurno = if ($turno -eq 'manha') { 'manhã' } else { 'tarde' }
    Sair $true "Enviado ($nomeTurno): $ip$extra" $false
}
Sair $false "Servidor recusou: $($resp.erro)" $false
