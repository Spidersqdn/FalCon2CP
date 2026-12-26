#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopDir, '..');
const resDir = path.join(desktopDir, 'resources');

const args = new Set(process.argv.slice(2));
const webOnly = args.has('--web-only');
const skipDownload = args.has('--skip-download');
const force = args.has('--force');

const DATABASE_BASE = process.env.DATABASE_URL || 'https://spidersqdn.github.io/DataBase';
const AIRNAVFLOW_MAP_BASE = process.env.AIRNAVFLOW_MAP_BASE || 'https://spidersqdn.github.io/AirNavFlow/map';
const MAP_BASE = process.env.FALCON_MAP_BASE || (process.env.DATABASE_URL ? `${DATABASE_BASE}/FalCon2CP` : 'https://github.com/Spidersqdn/FalCon2CP/releases/download/falcon2cp-maps');

const WEB_FILES = [
  'index.html',
  'config.js',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png'
];
const WEB_DIRS = ['lib', 'icons'];

const COWORK_FILES = ['AP.txt', 'AD.txt', 'สนามบิน ทบ.txt', 'places.json'];

const MAP_DOWNLOADS = [
  { url: `${MAP_BASE}/map250k.pmtiles`, dest: path.join(resDir, 'maps', 'map250k.pmtiles') },
  { url: `${MAP_BASE}/map500k.pmtiles`, dest: path.join(resDir, 'maps', 'map500k.pmtiles') },
  { url: `${AIRNAVFLOW_MAP_BASE}/elevation.pmtiles`, dest: path.join(resDir, 'data', 'elevation.pmtiles') }
];

function gitShortSha() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: repoRoot, encoding: 'utf8' }).trim();
  } catch {
    return 'local';
  }
}

function copyWebApp() {
  const webOut = path.join(resDir, 'app-web');
  fs.rmSync(webOut, { recursive: true, force: true });
  fs.mkdirSync(webOut, { recursive: true });

  for (const f of WEB_FILES) {
    const src = path.join(repoRoot, f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(webOut, f));
  }
  for (const d of WEB_DIRS) {
    const src = path.join(repoRoot, d);
    if (fs.existsSync(src)) fs.cpSync(src, path.join(webOut, d), { recursive: true });
  }

  const now = new Date();
  const dateTag = now.toISOString().slice(0, 10);
  const sha = gitShortSha();
  const manifest = {
    version: `${dateTag} (${sha})`,
    sha,
    builtAt: now.toISOString()
  };
  fs.writeFileSync(path.join(webOut, 'manifest-desktop.json'), JSON.stringify(manifest, null, 2));
  console.log(`[prepare-assets] Copied web app (${manifest.version}) -> ${webOut}`);
}

async function downloadFile(url, dest, attempts = 4) {
  if (!force && fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    console.log(`[prepare-assets] Reusing existing ${path.relative(desktopDir, dest)}`);
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const tmp = `${dest}.part`;
    try {
      console.log(`[prepare-assets] Downloading ${url} (attempt ${attempt}/${attempts}) ...`);
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(180000) });
      if (!res.ok || !res.body) {
        throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
      }
      await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
      fs.renameSync(tmp, dest);
      const mb = (fs.statSync(dest).size / 1048576).toFixed(1);
      console.log(`[prepare-assets] Saved ${path.relative(desktopDir, dest)} (${mb} MB)`);
      return;
    } catch (err) {
      lastErr = err;
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
      if (attempt < attempts) {
        const waitMs = 2000 * attempt;
        console.warn(`[prepare-assets] Retry in ${waitMs}ms: ${err.message}`);
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  }
  throw lastErr;
}

async function main() {
  copyWebApp();
  fs.mkdirSync(path.join(resDir, 'maps'), { recursive: true });
  fs.mkdirSync(path.join(resDir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(resDir, 'cowork'), { recursive: true });

  if (skipDownload) {
    console.log('[prepare-assets] --skip-download set; skipping DataBase downloads.');
    return;
  }

  for (const name of COWORK_FILES) {
    const url = `${DATABASE_BASE}/CoWork/${encodeURIComponent(name)}`;
    await downloadFile(url, path.join(resDir, 'cowork', name));
  }

  if (!webOnly) {
    for (const item of MAP_DOWNLOADS) {
      await downloadFile(item.url, item.dest);
    }
  }
}

main().catch((err) => {
  console.error('[prepare-assets] Error:', err);
  process.exit(1);
});
