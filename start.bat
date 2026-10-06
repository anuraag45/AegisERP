@echo off
title AegisERP Launcher
echo ===================================================
echo             AegisERP Enterprise System
echo ===================================================
echo Starting secure background REST API server...
start /min powershell -NoProfile -ExecutionPolicy Bypass -File .\server.ps1
echo Waiting for server to initialize...
timeout /t 2 /nobreak > nul
echo Opening AegisERP in default web browser...
start http://localhost:8080
echo AegisERP is running!
timeout /t 3 > nul
exit
