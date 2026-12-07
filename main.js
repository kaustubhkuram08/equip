'use strict';
const {
  app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, screen,
  shell, nativeImage, desktopCapturer, Notification, dialog
} = require('electron');
const path = require('path');
const fs = require('fs');

// ---------------------------------------------------------------------------
// One-time move from the old "Nutro Launcher" data folder to "Equip", so
// settings, links and the saved Gemini key survive the rename.
// ---------------------------------------------------------------------------
(function migrateOldData() {
  try {
    const dest = app.getPath('userData');
    if (fs.existsSync(path.join(dest, 'settings.json')) || fs.existsSync(path.join(dest, 'links.json'))) return;
    const base = path.dirname(dest);
    for (const old of ['Nutro Launcher', 'nutro-launcher']) {
      const src = path.join(base, old);
      if (src !== dest && fs.existsSync(path.join(src, 'links.json'))) {
        fs.mkdirSync(dest, { recursive: true });
        for (const f of ['links.json', 'links.backup.json', 'settings.json', 'ask-config.json']) {
          try { fs.copyFileSync(path.join(src, f), path.join(dest, f)); } catch (_) { /* file may not exist */ }
        }
        break;
      }
    }
  } catch (_) { /* migration is best effort */ }
})();

// ---------------------------------------------------------------------------
// Single instance
// ---------------------------------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

// ---------------------------------------------------------------------------
// Config (links.json) + settings
// ---------------------------------------------------------------------------
const DEFAULT_SHORTCUT = 'Ctrl+Alt+Space';
const ICONS = new Set([
  'frame', 'sticky', 'droplet', 'doc', 'heart', 'branch', 'send', 'wrench',
  'globe', 'star', 'bolt', 'folder', 'book', 'code', 'chat', 'image', 'home', 'link'
]);
const MAX_GROUPS = 8;
const MAX_LINKS = 60;
const MAX_PROJECTS = 3;
const TINTS = new Set(['blue', 'indigo', 'teal']);
const DEF_PROJECTS = [
  { id: 'p1', label: 'Project 1', icon: 'frame', tint: 'blue' },
  { id: 'p2', label: 'Project 2', icon: 'bolt', tint: 'indigo' },
  { id: 'p3', label: 'Project 3', icon: 'globe', tint: 'teal' }
];

const cfgPath = () => path.join(app.getPath('userData'), 'links.json');
const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');
const defaultCfgPath = () => path.join(__dirname, 'defaults', 'links.default.json');

let cfg = { shortcut: DEFAULT_SHORTCUT, projects: [] };
let settings = { theme: 'light', frosted: true, lastGroup: '', lastProject: '', openTo: 'last', pinned: false };
let lastWritten = '';

function str(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function sanitizeGroups(rawGroups) {
  const out = [];
  const groups = Array.isArray(rawGroups) ? rawGroups.slice(0, MAX_GROUPS) : [];
  const seen = new Set();
  groups.forEach((g, i) => {
    if (!g || typeof g !== 'object') return;
    let id = str(g.id, 40).trim() || ('group-' + (i + 1));
    while (seen.has(id)) id += '-' + i;
    seen.add(id);
    const links = (Array.isArray(g.links) ? g.links : []).slice(0, MAX_LINKS)
      .filter((l) => l && typeof l === 'object')
      .map((l) => ({ label: str(l.label, 80), url: str(l.url, 2000) }));
    if (g.kind === 'files') {
      const files = (Array.isArray(g.files) ? g.files : []).slice(0, MAX_LINKS)
        .filter((f) => f && typeof f.path === 'string' && f.path)
        .map((f) => ({ name: str(f.name, 120) || path.basename(f.path), path: str(f.path, 500) }));
      out.push({ id, label: str(g.label, 24) || 'Files', icon: ICONS.has(g.icon) ? g.icon : 'folder', kind: 'files', links: [], files });
      return;
    }
    out.push({
      id,
      label: str(g.label, 24) || 'Group',
      icon: ICONS.has(g.icon) ? g.icon : 'link',
      links
    });
  });
  return out;
}

function starterGroups() {
  return [
    { id: 'links', label: 'Links', icon: 'link', links: [{ label: 'Replace me', url: 'https://example.com' }] },
    { id: 'docs', label: 'Docs', icon: 'doc', links: [{ label: 'Replace me', url: 'https://example.com' }] },
    { id: 'files', label: 'Files', icon: 'folder', kind: 'files', links: [], files: [] }
  ];
}

// links.json v2: { shortcut, projects: [{ id, label, icon, tint, groups }] }.
// Old files ({ shortcut, groups }) become Project 1.
function sanitizeConfig(raw) {
  const out = { shortcut: DEFAULT_SHORTCUT, projects: [] };
  if (raw && typeof raw === 'object') {
    if (typeof raw.shortcut === 'string' && raw.shortcut.trim()) out.shortcut = raw.shortcut.trim().slice(0, 60);
    let projs = Array.isArray(raw.projects) ? raw.projects : null;
    if (!projs && Array.isArray(raw.groups)) projs = [{ groups: raw.groups }];
    const seen = new Set();
    (projs || []).slice(0, MAX_PROJECTS).forEach((p, i) => {
      if (!p || typeof p !== 'object') return;
      const d = DEF_PROJECTS[out.projects.length] || DEF_PROJECTS[0];
      let id = str(p.id, 40).trim() || d.id;
      while (seen.has(id)) id += '-' + i;
      seen.add(id);
      out.projects.push({
        id,
        label: str(p.label, 24) || d.label,
        icon: ICONS.has(p.icon) ? p.icon : d.icon,
        tint: TINTS.has(p.tint) ? p.tint : d.tint,
        groups: sanitizeGroups(p.groups)
      });
    });
  }
  while (out.projects.length < MAX_PROJECTS) {
    const d = DEF_PROJECTS[out.projects.length];
    let id = d.id;
    while (out.projects.some((p) => p.id === id)) id += 'x';
    out.projects.push({ id, label: d.label, icon: d.icon, tint: d.tint, groups: sanitizeGroups(starterGroups()) });
  }
  return out;
}

function serialize(c) {
  return JSON.stringify(c, null, 2) + '\n';
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function ensureConfigFile() {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  if (!fs.existsSync(cfgPath())) {
    fs.copyFileSync(defaultCfgPath(), cfgPath());
  }
}

function loadConfig() {
  try {
    const raw = readJson(cfgPath());
    cfg = sanitizeConfig(raw);
    lastWritten = fs.readFileSync(cfgPath(), 'utf8');
    if (raw && !Array.isArray(raw.projects)) {
      // old single-wheel file: back it up once, then save in the new projects format
      try {
        const bak = path.join(app.getPath('userData'), 'links.backup.json');
        if (!fs.existsSync(bak)) fs.writeFileSync(bak, lastWritten);
        lastWritten = serialize(cfg);
        fs.writeFileSync(cfgPath(), lastWritten);
      } catch (_) { /* migration write is best effort */ }
    }
    return null;
  } catch (err) {
    return err.message;
  }
}

function loadSettings() {
  try {
    const s = readJson(settingsPath());
    settings = {
      theme: s.theme === 'dark' ? 'dark' : 'light',
      frosted: s.frosted !== false,
      lastGroup: str(s.lastGroup, 40),
      lastProject: str(s.lastProject, 40),
      openTo: s.openTo === 'projects' ? 'projects' : 'last',
      pinned: s.pinned === true
    };
  } catch (_) { /* first run */ }
}

function saveSettings() {
  try { fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2)); } catch (_) { /* ignore */ }
}

function validUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch (_) {
    return false;
  }
}

// Watch links.json so hand edits reload live.
let watchTimer = null;
function watchConfig() {
  try {
    fs.watch(app.getPath('userData'), (_evt, name) => {
      if (name !== 'links.json') return;
      clearTimeout(watchTimer);
      watchTimer = setTimeout(onConfigFileChanged, 150);
    });
  } catch (_) { /* watching is best effort */ }
}

function onConfigFileChanged() {
  let text;
  try { text = fs.readFileSync(cfgPath(), 'utf8'); } catch (_) { return; }
  if (text === lastWritten) return; // our own write
  try {
    const next = sanitizeConfig(JSON.parse(text));
    lastWritten = text;
    const shortcutChanged = next.shortcut !== cfg.shortcut;
    cfg = next;
    if (shortcutChanged) registerShortcut();
    send('links:changed', cfg);
  } catch (err) {
    send('links:error', 'links.json has an error: ' + err.message);
  }
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------
let win = null;
let tray = null;
let shown = false;
let launching = false;
let hideFallback = null;
let dragging = false;
let dialogOpen = false;
const iconCache = new Map();
let ask = null; // Ask (hold a key, ask about your screen). Optional: if it fails to start, the launcher still runs.

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

function createWindow() {
  win = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      devTools: !!(process.env.EQUIP_DEBUG || process.env.NUTRO_DEBUG)
    }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  // Keeps the overlay out of the desktop snapshot we use as the frosted backdrop.
  win.setContentProtection(true);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Block any navigation or popups; links only leave through openUrl.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.on('blur', () => {
    if (shown && !launching && !dragging && !dialogOpen && !settings.pinned) requestClose();
  });
}

function showLauncher() {
  if (!win) return;
  clearTimeout(hideFallback);
  const point = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(point);
  win.setBounds(display.workArea); // leave the taskbar uncovered
  launching = false;
  win.setIgnoreMouseEvents(false);
  win.show();
  win.focus();
  shown = true;
  send('launcher:show', { theme: settings.theme, frosted: settings.frosted, lastGroup: settings.lastGroup, lastProject: settings.lastProject, openTo: settings.openTo });
  if (settings.frosted) captureDesktop(display);
}

function hideLauncher() {
  clearTimeout(hideFallback);
  if (!win) return;
  shown = false;
  launching = false;
  win.setIgnoreMouseEvents(false);
  win.hide();
}

// Ask the renderer to play its close animation, then it calls hide().
function requestClose() {
  if (!shown) return;
  send('launcher:close');
  clearTimeout(hideFallback);
  hideFallback = setTimeout(hideLauncher, 450);
}

function toggleLauncher() {
  if (shown && !launching) requestClose();
  else showLauncher();
}

async function captureDesktop(display) {
  try {
    const size = {
      width: Math.round(display.size.width * display.scaleFactor),
      height: Math.round(display.size.height * display.scaleFactor)
    };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const match = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
    if (!match || !shown) return;
    // crop the snapshot to the work area so it lines up with the overlay (no taskbar in it)
    const sf = display.scaleFactor, b = display.bounds, wa = display.workArea;
    const ts = match.thumbnail.getSize();
    const kx = ts.width / (b.width * sf), ky = ts.height / (b.height * sf);
    const crop = {
      x: Math.max(0, Math.round((wa.x - b.x) * sf * kx)),
      y: Math.max(0, Math.round((wa.y - b.y) * sf * ky)),
      width: Math.round(wa.width * sf * kx),
      height: Math.round(wa.height * sf * ky)
    };
    crop.width = Math.min(crop.width, ts.width - crop.x);
    crop.height = Math.min(crop.height, ts.height - crop.y);
    const shot = crop.width > 0 && crop.height > 0 ? match.thumbnail.crop(crop) : match.thumbnail;
    const jpeg = shot.toJPEG(82);
    send('desk', 'data:image/jpeg;base64,' + jpeg.toString('base64'));
  } catch (_) { /* frosted backdrop is optional */ }
}

// ---------------------------------------------------------------------------
// Auto update (electron-updater + GitHub Releases). Installed builds only.
// ---------------------------------------------------------------------------
let autoUpdater = null;
let manualCheck = false;
const update = { status: 'idle', version: '' }; // idle | checking | ready

function setupUpdates() {
  if (!app.isPackaged) return; // `npm start` never self-updates
  try { autoUpdater = require('electron-updater').autoUpdater; } catch (_) { return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // applies on quit, never mid-use

  autoUpdater.on('checking-for-update', () => {
    if (update.status !== 'ready') { update.status = 'checking'; buildTray(); }
  });
  autoUpdater.on('update-available', (info) => {
    if (manualCheck) notify('Update found', 'Downloading v' + info.version + ' in the background.');
  });
  autoUpdater.on('update-not-available', () => {
    if (update.status !== 'ready') update.status = 'idle';
    if (manualCheck) notify('Up to date', 'You are on the latest version (v' + app.getVersion() + ').');
    manualCheck = false;
    buildTray();
  });
  autoUpdater.on('update-downloaded', (info) => {
    update.status = 'ready';
    update.version = info.version;
    manualCheck = false;
    buildTray();
    notify('Update ready', 'v' + info.version + ' installs when you quit. Or use the tray: Restart to update.');
  });
  autoUpdater.on('error', (err) => {
    if (update.status === 'checking') update.status = 'idle';
    if (manualCheck) notify('Update check failed', String((err && err.message) || err).slice(0, 160));
    manualCheck = false;
    buildTray();
  });

  setTimeout(() => checkForUpdates(false), 15 * 1000); // let startup settle first
  setInterval(() => checkForUpdates(false), 4 * 60 * 60 * 1000);
}

function checkForUpdates(manual) {
  if (!autoUpdater) {
    if (manual) notify('Updates', 'Auto-update only works in the installed app, not npm start.');
    return;
  }
  if (update.status === 'ready' || update.status === 'checking') return;
  manualCheck = !!manual;
  autoUpdater.checkForUpdates().catch(() => {});
}

function installUpdate() {
  if (!autoUpdater || update.status !== 'ready') return;
  app.isQuitting = true;
  autoUpdater.quitAndInstall(true, true); // silent install, relaunch after
}

// ---------------------------------------------------------------------------
// Shortcut + tray
// ---------------------------------------------------------------------------
let registered = '';
function registerShortcut() {
  if (registered) globalShortcut.unregister(registered);
  registered = '';
  const accel = cfg.shortcut || DEFAULT_SHORTCUT;
  let ok = false;
  try { ok = globalShortcut.register(accel, toggleLauncher); } catch (_) { ok = false; }
  if (ok) {
    registered = accel;
  } else {
    notify('Shortcut unavailable', accel + ' is taken or invalid. Change "shortcut" in links.json.');
  }
  buildTray();
}

function notify(title, body) {
  try { if (Notification.isSupported()) new Notification({ title, body }).show(); } catch (_) { /* ignore */ }
}

function trayIcon() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  return img.isEmpty() ? nativeImage.createEmpty() : img;
}

function buildTray() {
  if (!tray) {
    tray = new Tray(trayIcon());
    tray.on('click', toggleLauncher);
  }
  tray.setToolTip('Equip (' + (registered || 'no shortcut') + ')');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open launcher', accelerator: registered || undefined, click: showLauncher },
    { label: 'Open links.json', click: () => openConfigFile() },
    ...(ask ? [
      { label: 'Ask (Ctrl+Alt+A)', click: () => ask.askNow() },
      { label: 'Let Ask control my PC', type: 'checkbox', checked: ask.isControlOn(), click: () => ask.toggleControl() },
      { label: 'Run plans without asking', type: 'checkbox', checked: ask.isAutoRun(), click: () => ask.toggleAutoRun() },
      { label: 'Speak answers and steps', type: 'checkbox', checked: ask.isVoiceOn(), click: () => ask.toggleVoice() },
      { label: 'Set Gemini API key...', click: () => ask.showKeyPrompt() }
    ] : []),
    { type: 'separator' },
    {
      label: 'Theme',
      submenu: [
        { label: 'Light', type: 'radio', checked: settings.theme === 'light', click: () => setTheme('light') },
        { label: 'Dark', type: 'radio', checked: settings.theme === 'dark', click: () => setTheme('dark') }
      ]
    },
    {
      label: 'Frosted desktop backdrop',
      type: 'checkbox',
      checked: settings.frosted,
      click: (item) => { settings.frosted = item.checked; saveSettings(); }
    },
    {
      label: 'Open on project folders (instead of last project)',
      type: 'checkbox',
      checked: settings.openTo === 'projects',
      click: (item) => { settings.openTo = item.checked ? 'projects' : 'last'; saveSettings(); }
    },
    {
      label: 'Stay open when clicking away (for screenshots)',
      type: 'checkbox',
      checked: settings.pinned,
      click: (item) => { settings.pinned = item.checked; saveSettings(); }
    },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked })
    },
    { type: 'separator' },
    update.status === 'ready'
      ? { label: 'Restart to update (v' + update.version + ')', click: installUpdate }
      : { label: update.status === 'checking' ? 'Checking for updates...' : 'Check for updates', enabled: update.status !== 'checking', click: () => checkForUpdates(true) },
    { label: 'Version ' + app.getVersion(), enabled: false },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } }
  ]));
}

function setTheme(theme) {
  settings.theme = theme === 'dark' ? 'dark' : 'light';
  saveSettings();
  send('theme:changed', settings.theme);
  buildTray();
}

async function openConfigFile() {
  const err = await shell.openPath(cfgPath());
  if (err) shell.showItemInFolder(cfgPath());
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
ipcMain.handle('state:get', () => ({
  cfg, theme: settings.theme, frosted: settings.frosted, lastGroup: settings.lastGroup, lastProject: settings.lastProject
}));

ipcMain.handle('links:save', (_e, raw) => {
  const next = sanitizeConfig(raw);
  next.shortcut = cfg.shortcut; // shortcut is edited in the file, not in the UI
  const text = serialize(next);
  try {
    lastWritten = text;
    fs.writeFileSync(cfgPath(), text);
    cfg = next;
    prefetchIcons();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('url:open', async (_e, url) => {
  if (!validUrl(url)) return { ok: false, error: 'Only http and https links can be opened.' };
  try {
    await shell.openExternal(url);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// The renderer is about to open a link: keep the confirmation pill on screen
// but let clicks fall through to the browser underneath.
ipcMain.on('launching', () => {
  launching = true;
  if (win) win.setIgnoreMouseEvents(true, { forward: true });
});

function filePaths() {
  const out = [];
  cfg.projects.forEach((p) => p.groups.forEach((g) => { if (g.kind === 'files') g.files.forEach((f) => out.push(f.path)); }));
  return out;
}
function prefetchIcons() {
  filePaths().forEach((p) => {
    if (iconCache.has(p)) return;
    iconCache.set(p, null);
    app.getFileIcon(p, { size: 'normal' }).then((img) => { if (img && !img.isEmpty()) iconCache.set(p, img); }).catch(() => {});
  });
}

// Turn dropped / picked paths into shelf entries (only files and folders that exist).
ipcMain.handle('files:resolve', (_e, paths) => {
  const out = [];
  (Array.isArray(paths) ? paths : []).slice(0, MAX_LINKS).forEach((p) => {
    if (typeof p !== 'string' || !p) return;
    try { fs.statSync(p); out.push({ name: path.basename(p), path: p.slice(0, 500) }); } catch (_) { /* skip */ }
  });
  out.forEach((f) => {
    if (!iconCache.has(f.path)) app.getFileIcon(f.path, { size: 'normal' }).then((img) => { if (img && !img.isEmpty()) iconCache.set(f.path, img); }).catch(() => {});
  });
  return out;
});

ipcMain.handle('files:check', (_e, paths) =>
  (Array.isArray(paths) ? paths : []).map((p) => { try { fs.statSync(p); return true; } catch (_) { return false; } }));

ipcMain.handle('files:pick', async () => {
  dialogOpen = true;
  try {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : r.filePaths;
  } finally {
    dialogOpen = false;
    if (win && !win.isDestroyed()) win.focus();
  }
});

// Drag a shelf file out of the launcher into any other app (chat, WhatsApp, Explorer...).
ipcMain.on('drag:start', (event, p) => {
  const listed = filePaths().includes(p);
  if (!listed || !fs.existsSync(p) || dragging) return;
  dragging = true;
  win.setIgnoreMouseEvents(true, { forward: true }); // let the drop reach the app underneath
  send('drag:state', true);
  const icon = iconCache.get(p) || trayIcon();
  try { event.sender.startDrag({ file: p, icon }); } catch (_) { /* ignore */ }
  dragging = false;
  send('drag:state', false);
  hideLauncher();
});

ipcMain.on('hide', hideLauncher);
ipcMain.on('config:open', () => { openConfigFile(); });
ipcMain.on('theme:set', (_e, theme) => setTheme(theme));
ipcMain.on('last:set', (_e, id) => { settings.lastGroup = str(id, 40); saveSettings(); });
ipcMain.on('project:set', (_e, id) => { settings.lastProject = str(id, 40); saveSettings(); });

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
app.on('second-instance', () => showLauncher());
app.on('window-all-closed', (e) => { if (!app.isQuitting) e.preventDefault(); });
app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  ensureConfigFile();
  loadSettings();
  const err = loadConfig();
  prefetchIcons();
  createWindow();
  registerShortcut();
  try { ask = require('./ask'); ask.onSettings(() => buildTray()); ask.init(); buildTray(); } catch (err) { ask = null; console.error('[ask] failed to start:', err); }
  watchConfig();
  setupUpdates();
  if (err) {
    win.webContents.once('did-finish-load', () => send('links:error', 'links.json has an error: ' + err));
    notify('links.json has an error', err);
  }
  if ((process.env.EQUIP_SHOW_ON_START || process.env.NUTRO_SHOW_ON_START)) {
    win.webContents.once('did-finish-load', () => setTimeout(showLauncher, 300));
  }
});
