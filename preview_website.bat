@echo off
title Koko Player - Website Local Preview
cd /d "%~dp0"
echo Starting Website preview on http://localhost:8080 ...
echo (Make sure Launch License Manager.bat is also running for Live Chat, Contact Form & MAC Portal!)
start "" http://localhost:8080
python -m http.server 8080
pause
