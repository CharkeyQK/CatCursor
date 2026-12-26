param(
    [switch]$Bake,
    [switch]$Debug,
    [string]$ResourcesDir = (Join-Path $PSScriptRoot 'resources')
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$buildDir = Join-Path $root 'build'
$distDir = Join-Path $root 'dist'
$srcDir = Join-Path $root 'src'
$resDir = Join-Path $root 'resources'
$toolsDir = Join-Path $root 'tools'

New-Item -ItemType Directory -Force -Path $buildDir, $distDir | Out-Null

if ($Bake -or -not (Test-Path (Join-Path $buildDir 'frames.bin')) -or -not (Test-Path (Join-Path $buildDir 'clips.h'))) {
    if (-not (Test-Path (Join-Path $toolsDir 'node_modules\@napi-rs\canvas'))) {
        Write-Host 'Installing @napi-rs/canvas in tools/...'
        Push-Location $toolsDir
        try {
            & npm install
            if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }
        } finally {
            Pop-Location
        }
    }
    Write-Host 'Baking procedural frames with Node.js...'
    Push-Location $toolsDir
    try {
        & node (Join-Path $toolsDir 'bake.cjs') $ResourcesDir $buildDir
        if ($LASTEXITCODE -ne 0) { throw "bake.cjs failed with exit code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }
}

Write-Host 'Compiling resources with zig rc...'
Push-Location $resDir
try {
    & zig rc /fo "$buildDir\app.res" app.rc
    if ($LASTEXITCODE -ne 0) { throw "zig rc failed with exit code $LASTEXITCODE" }
} finally {
    Pop-Location
}

$cppFiles = Get-ChildItem -Path $srcDir -Filter '*.cpp' | Sort-Object Name | ForEach-Object { $_.FullName }
$outExe = Join-Path $distDir 'CatCursorNative.exe'

$flags = @(
    'c++',
    '-target', 'x86_64-windows-gnu',
    '-std=c++20',
    '-DUNICODE',
    '-D_UNICODE',
    '-DNOMINMAX',
    '-DWIN32_LEAN_AND_MEAN',
    '-DNTDDI_VERSION=0x0A000000',
    '-finput-charset=UTF-8',
    '-municode',
    '-Wl,--subsystem,windows',
    '-Wall', '-Wextra',
    '-Wno-unused-parameter',
    '-Wno-missing-field-initializers',
    "-I$srcDir",
    "-I$buildDir"
)

if ($Debug) {
    $flags += @('-O0', '-g')
} else {
    $flags += @('-O2', '-DNDEBUG', '-fno-exceptions', '-fno-rtti', '-s')
}

$libs = @(
    '-luser32',
    '-lgdi32',
    '-lshell32',
    '-lole32',
    '-lshcore',
    '-lwindowscodecs',
    '-ladvapi32',
    '-luuid'
)

Write-Host "Compiling $($cppFiles.Count) C++20 source files with zig c++..."
& zig @flags @cppFiles "$buildDir\app.res" -o $outExe @libs
if ($LASTEXITCODE -ne 0) { throw "zig c++ failed with exit code $LASTEXITCODE" }

if (-not $Debug) {
    $pdbPath = Join-Path $distDir 'CatCursorNative.pdb'
    if (Test-Path $pdbPath) { Remove-Item -Force $pdbPath }
}

$info = Get-Item $outExe
Write-Host ("Built {0} ({1:N2} MB)" -f $info.FullName, ($info.Length / 1MB))
