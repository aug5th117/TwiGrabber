$ErrorActionPreference = 'Stop'

function Get-Sha256($path) {
    $file = [IO.File]::OpenRead($path)
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try {
        [BitConverter]::ToString($sha256.ComputeHash($file)).Replace('-', '')
    } finally {
        $sha256.Dispose()
        $file.Dispose()
    }
}

$project = Split-Path -Parent $PSScriptRoot
$binaries = Join-Path $project 'src-tauri/binaries'
$sidecar = Join-Path $binaries 'ffmpeg-x86_64-pc-windows-msvc.exe'
$license = Join-Path $binaries 'ffmpeg-LICENSE.txt'
$binaryHash = '95E7DB4987B1E7ADEFBAE493491C78856DB3DE0E2848EDE9801A75F63AF94257'
$licenseHash = 'DA7EABB7BAFDF7D3AE5E9F223AA5BDC1EECE45AC569DC21B3B037520B4464768'
if ((Test-Path -LiteralPath $sidecar -PathType Leaf) -and
    (Test-Path -LiteralPath $license -PathType Leaf) -and
    (Get-Sha256 $sidecar) -eq $binaryHash -and
    (Get-Sha256 $license) -eq $licenseHash) {
    return
}

$version = 'ffmpeg-n9.1-34-g0cad0744d7-win64-lgpl-9.1'
$archiveHash = '39FC7E86B05426E7E08504DA5435DEC69F64AE70F1D00205850B12EF3E48D0AC'
$work = New-Item -ItemType Directory -Path (Join-Path $project "target/ffmpeg/$([guid]::NewGuid())") -Force
$download = Join-Path $work.FullName "$version.zip"
$archive = Join-Path $work.Parent.FullName "$version.zip"
$extracted = Join-Path $work.FullName 'ffmpeg.exe'
$extractedLicense = Join-Path $work.FullName 'LICENSE.txt'

try {
    if (!(Test-Path -LiteralPath $archive -PathType Leaf) -or
        (Get-Sha256 $archive) -ne $archiveHash) {
        $archive = $download
        $asset = "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-12-12-12-49/$version.zip"
        Write-Host "Downloading $version..."
        curl.exe --fail --location --silent --show-error --connect-timeout 20 --max-time 300 `
            --speed-limit 1024 --speed-time 45 --output $archive $asset
        if ($LASTEXITCODE -ne 0) {
            throw "FFmpeg download failed (curl $LASTEXITCODE). Retry the build, or download $asset and save it as target/ffmpeg/$version.zip. The build verifies the archive's SHA-256."
        }
        if ((Get-Sha256 $archive) -ne $archiveHash) {
            throw 'The FFmpeg archive SHA-256 does not match the pinned release.'
        }
    }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry("$version/bin/ffmpeg.exe"), $extracted)
        [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry("$version/LICENSE.txt"), $extractedLicense)
    } finally {
        $zip.Dispose()
    }

    if ((Get-Sha256 $extracted) -ne $binaryHash) {
        throw 'The FFmpeg executable SHA-256 does not match the pinned release.'
    }
    New-Item -ItemType Directory -Path $binaries -Force | Out-Null
    Move-Item -LiteralPath $extractedLicense -Destination $license -Force
    Move-Item -LiteralPath $extracted -Destination $sidecar -Force
    Write-Host "Prepared $version."
} finally {
    Remove-Item -LiteralPath $download, $extracted, $extractedLicense -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $work.FullName -ErrorAction SilentlyContinue
}
