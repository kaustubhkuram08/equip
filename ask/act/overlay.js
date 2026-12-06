'use strict';
// Full-screen, click-through, capture-proof window that draws the agent's pointer, click ripple and screen glow.
const { BrowserWindow } = require('electron');
const path = require('path');

function createOverlay() {
  let win = null, ready = null, bounds = null;

  function ensure(display) {
    if (win && !win.isDestroyed() && bounds && bounds.x === display.bounds.x && bounds.y === display.bounds.y) return ready;
    if (win && !win.isDestroyed()) win.destroy();
    bounds = display.bounds;
    win = new BrowserWindow({
      x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
      show: false, frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
      alwaysOnTop: true, hasShadow: false, focusable: false, fullscreenable: false,
      webPreferences: { preload: path.join(__dirname, 'overlay', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    win.setContentProtection(true);                 // never appears in the screenshots Gemini sees
    win.setAlwaysOnTop(true, 'screen-saver', 1);
    win.setIgnoreMouseEvents(true);
    const w = win;
    ready = new Promise((r) => w.webContents.once('did-finish-load', r));
    w.loadFile(path.join(__dirname, 'overlay', 'index.html'));
    w.on('closed', () => { if (win === w) { win = null; ready = null; } });
    return ready;
  }

  const send = (ch, p) => { if (win && !win.isDestroyed()) win.webContents.send(ch, p); };

  return {
    async show(display, from) {
      await ensure(display);
      if (!win || win.isDestroyed()) return;
      win.setBounds(display.bounds);
      win.showInactive();
      send('ov:glow', { on: true, from: from ? { x: from.x - bounds.x, y: from.y - bounds.y } : null });
    },
    point(dip, label) { if (bounds) send('ov:point', { x: dip.x - bounds.x, y: dip.y - bounds.y, label: label || '' }); },
    pulse() { send('ov:pulse'); },
    glow(on) { send('ov:glow', { on: !!on }); },
    clear() { send('ov:clear'); },
    hide() { if (win && !win.isDestroyed()) { send('ov:clear'); setTimeout(() => { if (win && !win.isDestroyed()) win.hide(); }, 320); } },
    destroy() { if (win && !win.isDestroyed()) win.destroy(); win = null; }
  };
}

module.exports = { createOverlay };
