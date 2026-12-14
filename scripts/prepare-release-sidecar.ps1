param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('aria2', 'ffmpeg')]
    [string]$Component
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$binaries = Join-Path $project 'src-tauri/binaries'
$cache = Join-Path $project 'target/sidecars'
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'release-sidecars.json') -Raw | ConvertFrom-Json

function Test-Sha256($path, $expected) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { return $false }
    $stream = [IO.File]::OpenRead($path)
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try {
        [BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-', '') -eq $expected
    } finally {
        $sha256.Dispose()
        $stream.Dispose()
    }
}

$missing = @($manifest.$Component | Where-Object {
    -not (Test-Sha256 (Join-Path $binaries $_.destination) $_.sha256)
})
if ($missing.Count -eq 0) { return }

$componentCache = Join-Path $cache $Component
$needsSource = @($missing | Where-Object {
    -not (Test-Sha256 (Join-Path $componentCache $_.file) $_.sha256)
})
if ($needsSource.Count -gt 0) {
    New-Item -ItemType Directory -Path $componentCache -Force | Out-Null
    $package = Get-Content -LiteralPath (Join-Path $project 'package.json') -Raw | ConvertFrom-Json
    $asset = "TwiGrabber-v$($package.version)-sources.zip"
    $sourceZip = Join-Path $cache $asset
    $work = New-Item -ItemType Directory -Path (Join-Path $cache ([guid]::NewGuid().ToString()))
    try {
        if (!(Test-Path -LiteralPath $sourceZip -PathType Leaf)) {
            $url = "https://github.com/aug5th117/TwiGrabber/releases/download/v$($package.version)/$asset"
            $download = Join-Path $work.FullName $asset
            Write-Host "Downloading the verified-build inputs from $asset..."
            curl.exe --fail --location --silent --show-error --connect-timeout 20 --max-time 300 `
                --speed-limit 1024 --speed-time 45 --output $download $url
            if ($LASTEXITCODE -ne 0) {
                throw "Could not download $asset (curl $LASTEXITCODE). Download the matching sources ZIP from Releases and place it in target/sidecars/, or build the sidecars using the instructions in that ZIP."
            }
            Move-Item -LiteralPath $download -Destination $sourceZip -Force
        }

        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [IO.Compression.ZipFile]::OpenRead($sourceZip)
        try {
            foreach ($file in $needsSource) {
                $entryName = "TwiGrabber/target/sidecars/$Component/$($file.file)"
                $entry = $zip.GetEntry($entryName)
                if (!$entry) { throw "$asset is missing $entryName. Replace the local ZIP with the matching release asset." }
                $staged = Join-Path $work.FullName $file.file
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $staged)
                if (!(Test-Sha256 $staged $file.sha256)) {
                    throw "$entryName failed SHA-256 verification. Replace the local ZIP with the matching release asset."
                }
                Move-Item -LiteralPath $staged -Destination (Join-Path $componentCache $file.file) -Force
            }
        } finally {
            $zip.Dispose()
        }
    } finally {
        $temporaryFiles = @((Join-Path $work.FullName $asset)) + @($needsSource | ForEach-Object {
            Join-Path $work.FullName $_.file
        })
        Remove-Item -LiteralPath $temporaryFiles -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $work.FullName -ErrorAction SilentlyContinue
    }
}

foreach ($file in $missing) {
    $destination = Join-Path $binaries $file.destination
    New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $componentCache $file.file) -Destination $destination -Force
}
Write-Host "Prepared the pinned Windows x64 $Component sidecar."
