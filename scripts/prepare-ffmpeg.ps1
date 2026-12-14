$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'prepare-release-sidecar.ps1') -Component ffmpeg
