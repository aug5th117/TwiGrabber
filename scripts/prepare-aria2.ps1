$ErrorActionPreference = 'Stop'

$project = Split-Path -Parent $PSScriptRoot
$binaries = Join-Path $project 'src-tauri/binaries'
$release = 'aria2-1.37.0-win-64bit-build1'
$archiveHash = '67D015301EEF0B612191212D564C5BB0A14B5B9C4796B76454276A4D28D9B288'
$files = @(
    @{ Name = 'aria2c.exe'; Path = 'aria2c-x86_64-pc-windows-msvc.exe'; Hash = 'BE2099C214F63A3CB4954B09A0BECD6E2E34660B886D4C898D260FEBFE9D70C2' }
    @{ Name = 'COPYING'; Path = 'aria2-licenses/COPYING'; Hash = '8177F97513213526DF2CF6184D8FF986C675AFB514D4E68A404010521B880643' }
    @{ Name = 'AUTHORS'; Path = 'aria2-licenses/AUTHORS'; Hash = '674F3D71BEAED6015A9FC189FB28835E3BC538AA30DD5C9B4C7EFFD7024250C1' }
    @{ Name = 'LICENSE.OpenSSL'; Path = 'aria2-licenses/LICENSE.OpenSSL'; Hash = '8BF8790ACC763BBAE4E03F90FD28EE25ACDF6DAADD3B2ADC90101365A403ED07' }
)

function Test-Sha256($path, $expected) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { return $false }
    $file = [IO.File]::OpenRead($path)
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try {
        [BitConverter]::ToString($sha256.ComputeHash($file)).Replace('-', '') -eq $expected
    } finally {
        $sha256.Dispose()
        $file.Dispose()
    }
}

$missing = @($files | Where-Object {
    -not (Test-Sha256 (Join-Path $binaries $_.Path) $_.Hash)
})
if ($missing.Count -eq 0) { return }

$cache = New-Item -ItemType Directory -Path (Join-Path $project 'target/aria2') -Force
$archive = Join-Path $cache.FullName "$release.zip"
$work = New-Item -ItemType Directory -Path (Join-Path $cache.FullName ([guid]::NewGuid().ToString())) -Force
$download = Join-Path $work.FullName "$release.zip"
try {
    if (!(Test-Sha256 $archive $archiveHash)) {
        $url = "https://github.com/aria2/aria2/releases/download/release-1.37.0/$release.zip"
        Write-Host "Downloading $release..."
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $download -TimeoutSec 120
        if (!(Test-Sha256 $download $archiveHash)) {
            throw 'The aria2 archive SHA-256 does not match the pinned release.'
        }
        Move-Item -LiteralPath $download -Destination $archive -Force
    }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        foreach ($file in $missing) {
            $staged = Join-Path $work.FullName $file.Name
            $entry = $zip.GetEntry("$release/$($file.Name)")
            if (!$entry) { throw "The aria2 archive is missing $($file.Name)." }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $staged)
            if (!(Test-Sha256 $staged $file.Hash)) {
                throw "The archive entry $($file.Name) does not match the pinned release."
            }
        }
    } finally {
        $zip.Dispose()
    }

    foreach ($file in $missing) {
        $destination = Join-Path $binaries $file.Path
        New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
        Move-Item -LiteralPath (Join-Path $work.FullName $file.Name) -Destination $destination -Force
    }
    Write-Host "Prepared $release."
} finally {
    $temporaryFiles = @($download) + @($files | ForEach-Object { Join-Path $work.FullName $_.Name })
    Remove-Item -LiteralPath $temporaryFiles -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $work.FullName -ErrorAction SilentlyContinue
}
