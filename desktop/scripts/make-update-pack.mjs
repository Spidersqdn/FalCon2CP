#!/usr/bin/env node
import AdmZip from 'adm-zip';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const resDir = path.join(desktopDir, 'resources');
const distDir = path.join(desktopDir, 'dist');

const webDir = path.join(resDir, 'app-web');
const coworkDir = path.join(resDir, 'cowork');
const manifestPath = path.join(webDir, 'manifest-desktop.json');

if (!fs.existsSync(path.join(webDir, 'index.html'))) {
  console.error('[make-update-pack] Missing resources/app-web/index.html. Run prepare-assets first.');
  process.exit(1);
}

fs.mkdirSync(distDir, { recursive: true });
const outZip = path.join(distDir, 'FalCon2CP-update.zip');

const zip = new AdmZip();
zip.addLocalFolder(webDir, 'app');
if (fs.existsSync(coworkDir)) {
  zip.addLocalFolder(coworkDir, 'cowork');
}
if (fs.existsSync(manifestPath)) {
  zip.addLocalFile(manifestPath, '', 'manifest.json');
}
zip.writeZip(outZip);

const kb = (fs.statSync(outZip).size / 1024).toFixed(0);
console.log(`[make-update-pack] Built ${outZip} (${kb} KB)`);
