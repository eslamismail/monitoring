@echo off
echo Starting development servers...

:: Start Adonis Backend
start "MonitorApp Backend" /D monitoring-adonis cmd /k npm run dev

:: Start Vue Frontend
start "MonitorApp Frontend" /D monitoring-vue cmd /k npm run dev

:: Start Node Service
start "MonitorApp Collector" /D monitoring-node-service cmd /k npm run dev

echo All servers are starting.