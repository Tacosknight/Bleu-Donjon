'use strict';
const { defineConfig } = require('@playwright/test');
// Les essais plus anciens parlent d'autre chose : demandes au MJ et compteur d'actions y sont coupés. requests.spec.js les rallume.
Object.assign(require('./src/rules/settings').DEFAULT_SETTINGS, { approvals: false, turnActions: false });
module.exports = defineConfig({ testDir: './test/e2e', timeout: 30000, workers: 1, use: { headless: true, locale: 'fr-FR',
  // Un clic impossible doit dire pourquoi, au lieu d'épuiser le temps du test
  actionTimeout: 10000,
  viewport: { width: 1280, height: 900 },
  // Nom de réseau local simulé : page HTTP hors localhost, donc hors contexte sécurisé.
  launchOptions: { args: ['--host-resolver-rules=MAP pc-salon.local 127.0.0.1'] } } });
