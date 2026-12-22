@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
for /f "delims=" %%a in ('node -p "require('./package.json').version"') do set "cur=%%a"
if "%cur%"=="" (echo Could not read version from package.json & exit /b 1)
for /f "tokens=1,2,3" %%a in ('node -e "const [M,m,p]=require('./package.json').version.split('.').map(Number);console.log(M+'.'+m+'.'+(p+1),M+'.'+(m+1)+'.0',(M+1)+'.0.0')"') do (set "v1=%%a" & set "v2=%%b" & set "v3=%%c")
echo Current version: %cur%
echo   1. patch  -^> %v1%
echo   2. minor  -^> %v2%
echo   3. major  -^> %v3%
set "v=%~1"
if "%v%"=="" set /p "v=Choose 1/2/3 or type a version [1]: "
if "%v%"=="" set "v=1"
if "%v%"=="1" set "v=%v1%"
if "%v%"=="2" set "v=%v2%"
if "%v%"=="3" set "v=%v3%"
echo.
set "ok="
set /p "ok=Release v%v% from %cur%? [Y/n]: "
if /i "%ok%"=="n" exit /b 0
echo Running build...
call npm run build || goto :fail
echo Releasing v%v%... (Rust checks run in CI)
call npm run release %v% || goto :fail
echo Done. Watch the build: https://github.com/null-newton/toolbox-studio/actions
echo Then publish the draft release: https://github.com/null-newton/toolbox-studio/releases
pause
exit /b 0
:fail
echo Release failed.
pause
exit /b 1
