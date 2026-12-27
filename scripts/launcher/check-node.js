// Sort en erreur si ce Node.js est trop ancien pour Bleu Donjon (20.9 minimum). Lisible par de vieux Node.js.
var parts = process.versions.node.split('.').map(Number);
process.exit(parts[0] > 20 || (parts[0] === 20 && parts[1] >= 9) ? 0 : 1);
