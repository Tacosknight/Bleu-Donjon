#!/bin/sh
# Installe Node.js dans le dossier .runtime du projet, sans toucher au reste de l'ordinateur.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
runtime="$here/../../.runtime"
version=$(head -n 1 "$here/node-runtime.txt")
case "$(uname -s)" in Darwin) system=darwin; ext=tar.gz ;; Linux) system=linux; ext=tar.xz ;; *) echo "[ERREUR] Système non pris en charge : $(uname -s)"; exit 1 ;; esac
case "$(uname -m)" in x86_64|amd64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) echo "[ERREUR] Processeur non pris en charge : $(uname -m)"; exit 1 ;; esac
name="node-$version-$system-$arch"
expected=$(grep " $name.$ext\$" "$here/node-runtime.txt" | cut -d ' ' -f 1)
[ -n "$expected" ] || { echo "[ERREUR] Version de Node.js inconnue : $name"; exit 1; }
mkdir -p "$runtime"
archive="$runtime/$name.$ext"
if command -v curl >/dev/null 2>&1; then curl -fSL --progress-bar -o "$archive" "https://nodejs.org/dist/$version/$name.$ext"
else wget -O "$archive" "https://nodejs.org/dist/$version/$name.$ext"; fi
if command -v sha256sum >/dev/null 2>&1; then actual=$(sha256sum "$archive" | cut -d ' ' -f 1); else actual=$(shasum -a 256 "$archive" | cut -d ' ' -f 1); fi
if [ "$actual" != "$expected" ]; then
  rm -f "$archive"
  echo "[ERREUR] Le fichier reçu ne correspond pas à celui attendu. Rien n'a été installé."
  exit 1
fi
rm -rf "$runtime/unpacked" "$runtime/node"
mkdir "$runtime/unpacked"
tar -xf "$archive" -C "$runtime/unpacked"
mv "$runtime/unpacked/$name" "$runtime/node"
rm -rf "$runtime/unpacked" "$archive"
