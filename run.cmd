@echo off
echo Starting development servers...

:: Start Adonis Backend
start "Monitoring Adonis" /D monitoring-adonis cmd /k npm run dev

:: Start Vue Frontend
start "Monitoring Vue" /D monitoring-vue cmd /k npm run dev

:: Start Node Service
start "Monitoring Node Service" /D monitoring-node-service cmd /k npm run dev

echo All servers are starting.