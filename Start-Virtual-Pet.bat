@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "HOST_ARCH=%PROCESSOR_ARCHITECTURE%"
if defined PROCESSOR_ARCHITEW6432 set "HOST_ARCH=%PROCESSOR_ARCHITEW6432%"
set "LAUNCHER=bin\VirtualPet-x64.exe"
if /I "%HOST_ARCH%"=="ARM64" set "LAUNCHER=bin\VirtualPet-arm64.exe"
if /I "%HOST_ARCH%"=="x86" set "LAUNCHER=bin\VirtualPet-x86.exe"
if not exist "%LAUNCHER%" (
  echo Extract the entire ZIP before running this file.
  pause
  popd
  exit /b 1
)
"%LAUNCHER%"
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" pause
popd
exit /b %RESULT%
