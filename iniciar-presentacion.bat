@echo off
chcp 65001 >nul
title Hoopz - Presentacion de finalistas
cd /d "%~dp0"
set PORT=8765
set URL=http://127.0.0.1:%PORT%/presentacion-final-control.html

rem Si el servidor ya esta corriendo (puerto ocupado) no se vuelve a abrir
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul
if %errorlevel%==0 goto abrir

where python >nul 2>nul
if %errorlevel%==0 ( start "Servidor Hoopz (no cerrar)" /min python -m http.server %PORT% --bind 127.0.0.1 & goto esperar )
where py >nul 2>nul
if %errorlevel%==0 ( start "Servidor Hoopz (no cerrar)" /min py -m http.server %PORT% --bind 127.0.0.1 & goto esperar )

echo No se encontro Python. Abriendo directo desde el archivo (puede funcionar igual).
start "" "%~dp0presentacion-final-control.html"
exit /b

:esperar
timeout /t 2 /nobreak >nul
:abrir
start "" "%URL%"
echo.
echo  Control abierto en el navegador.
echo  - Pulsa "Abrir pantalla publica" y arrastra esa ventana al monitor del publico.
echo  - Haz clic en ella para ponerla en pantalla completa.
echo  - NO cierres la ventana minimizada "Servidor Hoopz".
timeout /t 6 >nul
