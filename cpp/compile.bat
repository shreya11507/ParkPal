@echo off
REM Compile the C++ parking allocation backend for Windows
REM Uses MinGW compiler (g++)

cd /d "%~dp0"
echo Compiling parking.cpp...

g++ -O2 -std=c++17 -o parking.exe parking.cpp

if %ERRORLEVEL% equ 0 (
    echo Compilation successful: parking.exe
    exit /b 0
) else (
    echo Compilation failed!
    exit /b 1
)
