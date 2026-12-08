# Remove o IP Lojas deste computador: apaga a tarefa agendada e a pasta C:\ProgramData\IPLojas.
# Abra pelo "Desinstalar IP Lojas.bat". A linha da loja na planilha continua lá (apague à mão se quiser).
try {
    Unregister-ScheduledTask -TaskName 'IP Lojas' -Confirm:$false -ErrorAction Stop
    Write-Host 'Tarefa agendada removida.'
} catch { Write-Host "Tarefa agendada: $($_.Exception.Message)" -ForegroundColor Yellow }
$destino = Join-Path $env:ProgramData 'IPLojas'
if (Test-Path $destino) { Remove-Item $destino -Recurse -Force; Write-Host 'Pasta removida.' }
Write-Host ''
Read-Host 'Aperte ENTER para fechar' | Out-Null
