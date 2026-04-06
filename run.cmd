@echo off
echo Starting development servers...

:: Start Adonis Backend
start "monitorapp.app Backend" /D monitoring-adonis cmd /k npm run dev

:: Start Vue Frontend
start "monitorapp.app Frontend" /D monitoring-vue cmd /k npm run dev

:: Start Node Service
start "monitorapp.app Collector" /D monitoring-node-service cmd /k npm run dev

echo All servers are starting.