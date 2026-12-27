#!/bin/sh
# Lance Bleu Donjon sous Linux et macOS. Sous macOS, double-cliquez plutôt sur start.command.
cd "$(dirname "$0")" || exit 1

# 1. Node.js de l'ordinateur s'il est assez récent, sinon celui du dossier .runtime, installé au besoin
node_exe=node
if ! command -v node >/dev/null 2>&1 || ! node scripts/launcher/check-node.js 2>/dev/null; then
  node_exe="$PWD/.runtime/node/bin/node"
  if ! "$node_exe" scripts/launcher/check-node.js 2>/dev/null; then
    echo "Premier lancement : téléchargement de Node.js (environ 50 Mo)..."
    echo "First start: downloading Node.js (about 50 MB)..."
    sh scripts/launcher/get-node.sh || { echo "[ERREUR] Node.js n'a pas pu être installé. / Node.js could not be installed."; exit 1; }
  fi
fi

# 2. Le reste est commun à Windows, macOS et Linux
exec "$node_exe" scripts/launcher/launch.js
