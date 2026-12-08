@echo off
rem Remove o IP Lojas deste computador (o Windows pergunta: responda Sim).
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File \"%~dp0desinstalar.ps1\"'"
