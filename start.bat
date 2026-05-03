@echo off
REM Usage: start.bat [PORT]
REM Default port: 8080

SET PORT=%1
IF "%PORT%"=="" SET PORT=8080

echo Starting Stock Market on http://localhost:%PORT%
SET PORT=%PORT% && docker compose up --build -d

echo.
echo All services started.
echo API base: http://localhost:%PORT%
echo Stop with: docker compose down
