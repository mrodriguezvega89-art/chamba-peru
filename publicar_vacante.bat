@echo off
chcp 65001 > nul
title Publicador de Vacantes Directas - Vakania Perú
cls
echo ==========================================================
echo    VAKANIA PERU - BOLSA DE EMPLEOS Y PUBLICACION DIRECTA
echo ==========================================================
echo.
cd /d "D:\Antigravity\chamba-peru"
python backend\add_featured_job.py --interactive
echo.
echo Presiona cualquier tecla para salir...
pause > nul
