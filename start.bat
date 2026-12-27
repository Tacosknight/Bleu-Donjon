@echo off
setlocal
title Bleu Donjon
cd /d "%~dp0"
set "NODE_EXE=node"

:: 1. Node.js de l'ordinateur s'il est assez recent, sinon celui du dossier .runtime, installe au besoin
where node >nul 2>nul
if errorlevel 1 goto portable
node scripts\launcher\check-node.js >nul 2>nul
if not errorlevel 1 goto launch

:portable
set "NODE_EXE=%~dp0.runtime\node\node.exe"
if not exist "%NODE_EXE%" goto download
"%NODE_EXE%" scripts\launcher\check-node.js >nul 2>nul
if not errorlevel 1 goto launch

:download
echo Premier lancement : telechargement de Node.js (environ 35 Mo)...
echo First start: downloading Node.js (about 35 MB)...
rem Un PowerShell 7 parent transmettrait des modules que Windows PowerShell ne sait pas lire
set "PSModulePath="
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\launcher\get-node.ps1
if errorlevel 1 goto failed

:: 2. Le reste est commun a Windows, macOS et Linux
:launch
"%NODE_EXE%" scripts\launcher\launch.js
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo [ERREUR] Bleu Donjon n'a pas pu demarrer. Le message ci-dessus dit pourquoi.
echo [ERROR] Bleu Donjon could not start. See the message above.
if not defined BLEU_DONJON_NO_PAUSE pause
exit /b 1
