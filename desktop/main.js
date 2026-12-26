'use strict';

const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const AdmZip = require('adm-zip');

const UPDATE_PACK_URL =
  'https://github.com/Spidersqdn/FalCon2CP/releases/download/desktop-update-latest/FalCon2CP-update.zip';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json',
  '.pmtiles': 'application/octet-stream'
};

const BUNDLED_LABELS = {
  'map250k.pmtiles': 'JOG 1:250,000',
  'map500k.pmtiles': 'TPC 1:500,000'
};

let mainWin = null;
let server = null;
let serverOrigin = '';

function isPackaged() {
  return app.isPackaged;
}

function resourcesRoot() {
  return isPackaged() ? process.resourcesPath : path.join(__dirname, 'resources');
}

function repoRoot() {
  return path.resolve(__dirname, '..');
}

function bundledWebDir() {
  const res = path.join(resourcesRoot(), 'app-web');
  if (fs.existsSync(path.join(res, 'index.html'))) return res;
  return repoRoot();
}

function bundledMapsDir() {
  return path.join(resourcesRoot(), 'maps');
}

function bundledDataDir() {
  return path.join(resourcesRoot(), 'data');
}

function bundledCoworkDir() {
  return path.join(resourcesRoot(), 'cowork');
}

function updatesRoot() {
  return path.join(app.getPath('userData'), 'updates');
}

function stateFilePath() {
  return path.join(app.getPath('userData'), 'desktop-state.json');
}

function canWriteDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.probe-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

// Writable maps directory: prefer <exeDir>/maps for portable Windows builds when writable,
// otherwise fall back to <userData>/maps (safe for Program Files and macOS .app bundles).
let cachedUserMapsDir = null;
function getUserMapsDir() {
  if (cachedUserMapsDir) return cachedUserMapsDir;
  if (isPackaged() && process.platform === 'win32') {
    const exeMaps = path.join(path.dirname(app.getPath('exe')), 'maps');
    if (canWriteDir(exeMaps)) {
      cachedUserMapsDir = exeMaps;
      return cachedUserMapsDir;
    }
  }
  const fallback = path.join(app.getPath('userData'), 'maps');
  fs.mkdirSync(fallback, { recursive: true });
  cachedUserMapsDir = fallback;
  return cachedUserMapsDir;
}

let stateCache = null;

function readState() {
  if (stateCache) {
    return {
      unlockedHash: stateCache.unlockedHash,
      linkedMaps: stateCache.linkedMaps.map((m) => ({ ...m }))
    };
  }
  try {
    const raw = fs.readFileSync(stateFilePath(), 'utf8');
    const obj = JSON.parse(raw);
    stateCache = {
      unlockedHash: typeof obj.unlockedHash === 'string' ? obj.unlockedHash : '',
      linkedMaps: Array.isArray(obj.linkedMaps) ? obj.linkedMaps : []
    };
  } catch {
    stateCache = { unlockedHash: '', linkedMaps: [] };
  }
  return {
    unlockedHash: stateCache.unlockedHash,
    linkedMaps: stateCache.linkedMaps.map((m) => ({ ...m }))
  };
}

function writeState(next) {
  const target = stateFilePath();
  const tmp = `${target}.tmp`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, target);
  stateCache = {
    unlockedHash: typeof next.unlockedHash === 'string' ? next.unlockedHash : '',
    linkedMaps: Array.isArray(next.linkedMaps) ? next.linkedMaps.map((m) => ({ ...m })) : []
  };
}

function readBaseWebConfig() {
  const candidates = [
    path.join(updatesRoot(), 'app', 'config.js'),
    path.join(bundledWebDir(), 'config.js')
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    try {
      const code = fs.readFileSync(file, 'utf8');
      const sandbox = { window: {} };
      vm.runInNewContext(code, sandbox, { timeout: 500 });
      if (sandbox.window && sandbox.window.CONFIG) return sandbox.window.CONFIG;
    } catch {
      // fall through
    }
  }
  return { DEFAULT_KT: 90, PASS_HASH: '' };
}

function readUpdateManifest() {
  const candidates = [
    path.join(updatesRoot(), 'manifest.json'),
    path.join(bundledWebDir(), 'manifest-desktop.json')
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // ignore
    }
  }
  return null;
}

function listPmtiles(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => /\.pmtiles$/i.test(f) && !f.startsWith('.'))
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

function prettyMapName(filename, suffix) {
  const lower = filename.toLowerCase();
  if (BUNDLED_LABELS[lower]) return BUNDLED_LABELS[lower];
  const base = filename.replace(/\.pmtiles$/i, '');
  return suffix ? `${base} ${suffix}` : base;
}

function buildMapList() {
  const maps = [];
  const seenNames = new Set();

  // 1. Bundled maps (protected by one-time login when PASS_HASH is set)
  for (const f of listPmtiles(bundledMapsDir())) {
    seenNames.add(f.toLowerCase());
    maps.push({
      id: `bundled:${f}`,
      name: prettyMapName(f),
      url: `${serverOrigin}/maps/bundled/${encodeURIComponent(f)}`,
      source: 'bundled',
      deletable: false,
      protected: true
    });
  }

  // 2. User maps folder (copied via app or dropped directly into maps/)
  for (const f of listPmtiles(getUserMapsDir())) {
    if (seenNames.has(f.toLowerCase())) continue;
    seenNames.add(f.toLowerCase());
    maps.push({
      id: `user:${f}`,
      name: `📁 ${prettyMapName(f, '(ในโฟลเดอร์ maps)')}`,
      url: `${serverOrigin}/maps/user/${encodeURIComponent(f)}`,
      source: 'user',
      filename: f,
      deletable: true,
      protected: false
    });
  }

  // 3. Linked maps (read in place from original disk path)
  const state = readState();
  for (const item of state.linkedMaps) {
    if (!item || !item.id || !item.filePath) continue;
    if (!fs.existsSync(item.filePath)) continue;
    const base = path.basename(item.filePath);
    maps.push({
      id: `linked:${item.id}`,
      name: `🔗 ${prettyMapName(item.name || base, '(ลิงก์)')}`,
      url: `${serverOrigin}/maps/linked/${encodeURIComponent(item.id)}.pmtiles`,
      source: 'linked',
      linkId: item.id,
      filePath: item.filePath,
      deletable: true,
      protected: false
    });
  }

  return maps;
}

function resolveElevationFile() {
  const candidates = [
    path.join(updatesRoot(), 'data', 'elevation.pmtiles'),
    path.join(bundledDataDir(), 'elevation.pmtiles')
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function safeJoin(rootDir, relPath) {
  const resolved = path.resolve(rootDir, relPath);
  const rootResolved = path.resolve(rootDir);
  if (resolved !== rootResolved && !resolved.startsWith(rootResolved + path.sep)) {
    return null;
  }
  return resolved;
}

function serveFileWithRange(req, res, filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      return res.end('Not found');
    }
  } catch {
    res.writeHead(404);
    return res.end('Not found');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';
  const total = stat.size;
  const rangeHeader = req.headers.range;

  const baseHeaders = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
    'ETag': `"${stat.size}-${Math.trunc(stat.mtimeMs)}"`,
    'Access-Control-Allow-Origin': serverOrigin
  };

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      return res.end();
    }
    let start = match[1] === '' ? 0 : parseInt(match[1], 10);
    let end = match[2] === '' ? total - 1 : parseInt(match[2], 10);
    if (match[1] === '' && match[2] !== '') {
      // Suffix byte range: bytes=-N
      const suffix = parseInt(match[2], 10);
      start = Math.max(0, total - suffix);
      end = total - 1;
    }
    if (isNaN(start) || isNaN(end) || start > end || start >= total) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      return res.end();
    }
    end = Math.min(end, total - 1);
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': chunkSize
    });
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => { if (!stream.destroyed) stream.destroy(); });
    return stream.pipe(res);
  }

  res.writeHead(200, {
    ...baseHeaders,
    'Content-Length': total
  });
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => res.destroy());
  res.on('close', () => { if (!stream.destroyed) stream.destroy(); });
  return stream.pipe(res);
}

function handleHttpRequest(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': serverOrigin,
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Range'
    });
    return res.end();
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return res.end('Method not allowed');
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, serverOrigin).pathname);
  } catch {
    res.writeHead(400);
    return res.end('Bad request');
  }

  if (pathname === '/config.js') {
    const baseCfg = readBaseWebConfig();
    const maps = buildMapList();
    const elevFile = resolveElevationFile();
    const cfg = {
      MAP_URL: maps[0] ? maps[0].url : '',
      MAPS: maps,
      COWORK_URL: `${serverOrigin}/cowork/`,
      ELEV_URL: elevFile ? `${serverOrigin}/data/elevation.pmtiles` : '',
      DEFAULT_KT: baseCfg.DEFAULT_KT || 90,
      PASS_HASH: baseCfg.PASS_HASH || ''
    };
    const body = `window.CONFIG = ${JSON.stringify(cfg, null, 2)};\n`;
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }

  if (pathname.startsWith('/maps/bundled/')) {
    const file = safeJoin(bundledMapsDir(), pathname.slice('/maps/bundled/'.length));
    if (!file) { res.writeHead(403); return res.end(); }
    return serveFileWithRange(req, res, file);
  }

  if (pathname.startsWith('/maps/user/')) {
    const file = safeJoin(getUserMapsDir(), pathname.slice('/maps/user/'.length));
    if (!file) { res.writeHead(403); return res.end(); }
    return serveFileWithRange(req, res, file);
  }

  if (pathname.startsWith('/maps/linked/')) {
    const rawId = pathname.slice('/maps/linked/'.length).replace(/\.pmtiles$/i, '');
    const state = readState();
    const found = state.linkedMaps.find((m) => m.id === rawId);
    if (!found || !found.filePath) {
      res.writeHead(404);
      return res.end('Map not found');
    }
    return serveFileWithRange(req, res, found.filePath);
  }

  if (pathname === '/data/elevation.pmtiles') {
    const file = resolveElevationFile();
    if (!file) { res.writeHead(404); return res.end('Elevation not bundled'); }
    return serveFileWithRange(req, res, file);
  }

  if (pathname.startsWith('/cowork/')) {
    const rel = pathname.slice('/cowork/'.length);
    const upd = safeJoin(path.join(updatesRoot(), 'cowork'), rel);
    if (upd && fs.existsSync(upd) && fs.statSync(upd).isFile()) {
      return serveFileWithRange(req, res, upd);
    }
    const bundled = safeJoin(bundledCoworkDir(), rel);
    if (bundled && fs.existsSync(bundled) && fs.statSync(bundled).isFile()) {
      return serveFileWithRange(req, res, bundled);
    }
    res.writeHead(404);
    return res.end('Not found');
  }

  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const updWeb = safeJoin(path.join(updatesRoot(), 'app'), rel);
  if (updWeb && fs.existsSync(updWeb) && fs.statSync(updWeb).isFile()) {
    return serveFileWithRange(req, res, updWeb);
  }
  const bundledWeb = safeJoin(bundledWebDir(), rel);
  if (bundledWeb && fs.existsSync(bundledWeb) && fs.statSync(bundledWeb).isFile()) {
    return serveFileWithRange(req, res, bundledWeb);
  }

  res.writeHead(404);
  return res.end('Not found');
}

function startLocalServer(startPort = 41250, maxAttempts = 20) {
  return new Promise((resolve, reject) => {
    let port = startPort;
    const tryListen = () => {
      const srv = http.createServer(handleHttpRequest);
      srv.once('error', (err) => {
        if (err.code === 'EADDRINUSE' && port < startPort + maxAttempts) {
          port += 1;
          tryListen();
        } else {
          reject(err);
        }
      });
      srv.listen(port, '127.0.0.1', () => {
        server = srv;
        serverOrigin = `http://127.0.0.1:${port}`;
        resolve(serverOrigin);
      });
    };
    tryListen();
  });
}

function applyUpdateZipBuffer(zipBuffer) {
  const zip = new AdmZip(zipBuffer);
  const entries = zip.getEntries();

  const targetDir = updatesRoot();
  const stageDir = `${targetDir}.staging-${Date.now()}`;
  const backupDir = `${targetDir}.backup-${Date.now()}`;
  const stageRoot = path.resolve(stageDir);

  let hasIndex = false;
  for (const entry of entries) {
    const name = entry.entryName.replace(/\\/g, '/');
    if (name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.includes('..')) {
      throw new Error('ไฟล์อัปเดตไม่ปลอดภัย (invalid path)');
    }
    const resolved = path.resolve(stageRoot, name);
    if (resolved !== stageRoot && !resolved.startsWith(stageRoot + path.sep)) {
      throw new Error('ไฟล์อัปเดตไม่ปลอดภัย (path escape)');
    }
    if (name === 'app/index.html') hasIndex = true;
  }
  if (!hasIndex) {
    throw new Error('ไฟล์ .zip ไม่ใช่แพ็กเกจอัปเดตของ FalCon2CP (ไม่พบ app/index.html)');
  }

  fs.mkdirSync(stageDir, { recursive: true });
  try {
    zip.extractAllTo(stageDir, true);
    if (fs.existsSync(targetDir)) fs.renameSync(targetDir, backupDir);
    fs.renameSync(stageDir, targetDir);
    if (fs.existsSync(backupDir)) fs.rmSync(backupDir, { recursive: true, force: true });
  } catch (err) {
    try { if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true }); } catch {}
    try {
      if (!fs.existsSync(targetDir) && fs.existsSync(backupDir)) {
        fs.renameSync(backupDir, targetDir);
      }
    } catch {}
    throw err;
  }

  const manifest = readUpdateManifest();
  return {
    updated: true,
    version: manifest?.version || '',
    message: `อัปเดตสำเร็จ${manifest?.version ? ` (${manifest.version})` : ''} — กำลังรีโหลดหน้าต่าง…`
  };
}

function registerIpcHandlers() {
  ipcMain.on('desktop:isUnlocked', (event, passHash) => {
    const state = readState();
    event.returnValue = !!passHash && state.unlockedHash === passHash;
  });

  ipcMain.handle('desktop:setUnlocked', (_event, passHash) => {
    const state = readState();
    state.unlockedHash = passHash || '';
    writeState(state);
    return true;
  });

  ipcMain.handle('desktop:getMaps', () => buildMapList());

  ipcMain.handle('desktop:openMapsFolder', async () => {
    const dir = getUserMapsDir();
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
    return dir;
  });

  ipcMain.handle('desktop:importMap', async () => {
    const pick = await dialog.showOpenDialog(mainWin, {
      title: 'เลือกไฟล์แผนที่ (.pmtiles)',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PMTiles Map', extensions: ['pmtiles'] }]
    });
    if (pick.canceled || !pick.filePaths.length) return { canceled: true };

    const choice = await dialog.showMessageBox(mainWin, {
      type: 'question',
      title: 'วิธีเก็บไฟล์แผนที่',
      message: `เลือก ${pick.filePaths.length} ไฟล์ ต้องการเพิ่มแผนที่แบบไหน?`,
      detail:
        '• ก๊อปเก็บในแอป: คัดลอกเข้าโฟลเดอร์ maps ของโปรแกรม (ถอดแฟลชไดรฟ์แล้วยังใช้ได้)\n' +
        '• ลิงก์ตำแหน่งเดิม: อ่านจากไฟล์เดิมโดยตรง ไม่เปลืองพื้นที่ดิสก์',
      buttons: ['ก๊อปเก็บในแอป (โฟลเดอร์ maps)', 'ลิงก์ตำแหน่งเดิม', 'ยกเลิก'],
      defaultId: 0,
      cancelId: 2
    });
    if (choice.response === 2) return { canceled: true };

    const copyMode = choice.response === 0;
    const state = readState();
    const added = [];

    if (copyMode) {
      const dstDir = getUserMapsDir();
      await fs.promises.mkdir(dstDir, { recursive: true });
      for (const src of pick.filePaths) {
        const base = path.basename(src);
        const dst = path.join(dstDir, base);
        if (path.resolve(src) !== path.resolve(dst)) {
          await fs.promises.copyFile(src, dst);
        }
        added.push({
          name: base,
          url: `${serverOrigin}/maps/user/${encodeURIComponent(base)}`
        });
      }
      return {
        canceled: false,
        added,
        message: `ก๊อปแผนที่เข้าโฟลเดอร์ maps แล้ว (${added.map((a) => a.name).join(', ')})`
      };
    }

    for (const src of pick.filePaths) {
      const resolved = path.resolve(src);
      let existing = state.linkedMaps.find((m) => path.resolve(m.filePath) === resolved);
      if (!existing) {
        existing = {
          id: crypto.randomBytes(6).toString('hex'),
          name: path.basename(resolved),
          filePath: resolved
        };
        state.linkedMaps.push(existing);
      }
      added.push({
        name: existing.name,
        url: `${serverOrigin}/maps/linked/${encodeURIComponent(existing.id)}.pmtiles`
      });
    }
    writeState(state);
    return {
      canceled: false,
      added,
      message: `ลิงก์แผนที่แล้ว (${added.map((a) => a.name).join(', ')}) · อ่านจากตำแหน่งเดิม ไม่เปลืองพื้นที่`
    };
  });

  ipcMain.handle('desktop:deleteMap', async (_event, url) => {
    const maps = buildMapList();
    const item = maps.find((m) => m.url === url);
    if (!item || !item.deletable) return { canceled: true };

    const isLinked = item.source === 'linked';
    const confirm = await dialog.showMessageBox(mainWin, {
      type: 'warning',
      title: 'ลบแผนที่',
      message: `ต้องการลบ "${item.name}" ออกจากรายการ?`,
      detail: isLinked
        ? 'ไฟล์ต้นฉบับในเครื่องจะไม่ถูกลบ'
        : 'ไฟล์ที่ก๊อปไว้ในโฟลเดอร์ maps ของแอปจะถูกลบออก',
      buttons: ['ลบ', 'ยกเลิก'],
      defaultId: 1,
      cancelId: 1
    });
    if (confirm.response !== 0) return { canceled: true };

    if (isLinked) {
      const state = readState();
      state.linkedMaps = state.linkedMaps.filter((m) => m.id !== item.linkId);
      writeState(state);
      return { canceled: false, message: `นำลิงก์ ${item.name} ออกแล้ว` };
    }

    const file = safeJoin(getUserMapsDir(), item.filename);
    if (file && fs.existsSync(file)) fs.unlinkSync(file);
    return { canceled: false, message: `ลบไฟล์ ${item.filename} แล้ว` };
  });

  ipcMain.handle('desktop:getAppInfo', () => {
    const manifest = readUpdateManifest();
    return {
      appVersion: app.getVersion(),
      webVersion: manifest?.version || '',
      hasOverride: fs.existsSync(path.join(updatesRoot(), 'app', 'index.html')),
      mapsDir: getUserMapsDir()
    };
  });

  ipcMain.handle('desktop:checkOnlineUpdate', async () => {
    const res = await fetch(UPDATE_PACK_URL, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
    if (!res.ok) {
      throw new Error(`ดาวน์โหลดไม่สำเร็จ (HTTP ${res.status})`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const current = readUpdateManifest();
    const incomingZip = new AdmZip(buf);
    const mfEntry = incomingZip.getEntry('manifest.json');
    if (mfEntry && current && current.sha) {
      try {
        const incoming = JSON.parse(mfEntry.getData().toString('utf8'));
        if (incoming.sha && incoming.sha === current.sha) {
          return { updated: false, message: `เป็นเวอร์ชันล่าสุดอยู่แล้ว (${current.version || current.sha})` };
        }
      } catch {
        // proceed with update
      }
    }
    return applyUpdateZipBuffer(buf);
  });

  ipcMain.handle('desktop:importUpdateZip', async () => {
    const pick = await dialog.showOpenDialog(mainWin, {
      title: 'เลือกไฟล์อัปเดต (FalCon2CP-update.zip)',
      properties: ['openFile'],
      filters: [{ name: 'FalCon2CP Update Pack', extensions: ['zip'] }]
    });
    if (pick.canceled || !pick.filePaths.length) return { canceled: true };
    const buf = fs.readFileSync(pick.filePaths[0]);
    return applyUpdateZipBuffer(buf);
  });

  ipcMain.handle('desktop:resetUpdate', async () => {
    if (fs.existsSync(updatesRoot())) {
      fs.rmSync(updatesRoot(), { recursive: true, force: true });
    }
    return { updated: true, message: 'รีเซ็ตกลับเป็นเวอร์ชันเดิมแล้ว — กำลังรีโหลด…' };
  });
}

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'FalCon2CP',
    backgroundColor: '#1b1d21',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWin.on('closed', () => {
    mainWin = null;
  });

  mainWin.setMenuBarVisibility(false);
  mainWin.loadURL(`${serverOrigin}/index.html`);

  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(serverOrigin)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });
}

app.whenReady().then(async () => {
  await startLocalServer();
  registerIpcHandlers();
  createWindow();

  app.on('activate', async () => {
    if (!server || !server.listening) await startLocalServer();
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch((err) => {
  dialog.showErrorBox('FalCon2CP Startup Error', String(err && err.message || err));
  app.quit();
});

app.on('before-quit', () => {
  if (server) {
    try { server.close(); } catch {}
    server = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
