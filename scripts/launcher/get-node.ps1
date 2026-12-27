# Installe Node.js dans le dossier .runtime du projet, sans toucher au reste de l'ordinateur.
# Fichier en ASCII : Windows PowerShell 5 lit mal les accents sans marque d'encodage.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path (Split-Path $PSScriptRoot)
$runtime = Join-Path $root '.runtime'
$lines = Get-Content (Join-Path $PSScriptRoot 'node-runtime.txt')
$version = $lines[0].Trim()
$machine = $env:PROCESSOR_ARCHITEW6432
if (-not $machine) { $machine = $env:PROCESSOR_ARCHITECTURE }
$arch = if ($machine -eq 'ARM64') { 'arm64' } else { 'x64' }
$name = "node-$version-win-$arch"
$line = $lines | Where-Object { $_ -like "* $name.zip" }
if (-not $line) { throw "Version de Node.js inconnue : $name" }
$expected = $line.Split(' ')[0]
New-Item -ItemType Directory -Force $runtime | Out-Null
$zip = Join-Path $runtime "$name.zip"
$unpacked = Join-Path $runtime 'unpacked'
$target = Join-Path $runtime 'node'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$version/$name.zip" -OutFile $zip
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $expected) {
  Remove-Item $zip
  throw 'Le fichier recu ne correspond pas a celui attendu. Rien n''a ete installe.'
}
if (Test-Path $unpacked) { Remove-Item $unpacked -Recurse -Force }
Expand-Archive $zip $unpacked
if (Test-Path $target) { Remove-Item $target -Recurse -Force }
Move-Item (Join-Path $unpacked $name) $target
Remove-Item $unpacked -Recurse -Force
Remove-Item $zip
