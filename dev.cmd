@echo off
setlocal
cd /d "%~dp0"

if exist "%CD%\target\rustup\toolchains\" (
    set "RUSTUP_HOME=%CD%\target\rustup"
    set "CARGO_HOME=%CD%\target\cargo-home"
    set "CARGO_TARGET_DIR=%CD%\target\tauri2"
)

if defined VSCMD_VER goto find_pnpm
set "TWIGRABBER_VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%TWIGRABBER_VSWHERE%" goto find_pnpm
set "TWIGRABBER_VC_ROOT="
for /f "usebackq delims=" %%D in (`"%TWIGRABBER_VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "TWIGRABBER_VC_ROOT=%%D"
if not defined TWIGRABBER_VC_ROOT goto find_pnpm
call "%TWIGRABBER_VC_ROOT%\VC\Auxiliary\Build\vcvars64.bat"
if errorlevel 1 exit /b 1

:find_pnpm
where pnpm.cmd >nul 2>nul
if errorlevel 1 (
    for /f "usebackq delims=" %%D in (`powershell.exe -NoProfile -Command "Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1 -ExpandProperty InstallLocation"`) do set "TWIGRABBER_CODEX_RUNTIME=%%D"
)
if defined TWIGRABBER_CODEX_RUNTIME set "PATH=%TWIGRABBER_CODEX_RUNTIME%\dependencies\bin\fallback;%PATH%"

where pnpm.cmd >nul 2>nul
if errorlevel 1 (
    echo pnpm 11.25.0 was not found. See README.md.
    exit /b 1
)

call pnpm.cmd start %*
exit /b %errorlevel%
