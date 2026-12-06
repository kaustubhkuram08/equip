'use strict';
// Real input driver. nut-js is optional and loaded lazily, so Ask still works without it.
const BLOCKED = [/^alt\+f4$/, /^ctrl\+alt\+delete$/, /^win\+l$/, /^ctrl\+shift\+escape$/];

function parseKeys(spec) {
  const s = String(spec || '').toLowerCase().replace(/\s+/g, '');
  if (!s || BLOCKED.some((r) => r.test(s))) return null;
  return s.split('+').filter(Boolean);
}

const SIMPLE = /^[0-9A-Za-z .,:+\-]{1,24}$/;

function createDriver({ clipboard, nut } = {}) {
  let lib = nut || null;
  const load = () => {
    if (lib) return lib;
    try { lib = require('@nut-tree-fork/nut-js'); } catch (e) { const err = new Error('input driver missing'); err.code = 'no-driver'; throw err; }
    lib.mouse.config.mouseSpeed = 4000;
    lib.keyboard.config.autoDelayMs = 20;
    return lib;
  };
  const KEYMAP = (K) => ({
    ctrl: K.LeftControl, control: K.LeftControl, alt: K.LeftAlt, shift: K.LeftShift, win: K.LeftSuper, meta: K.LeftSuper,
    enter: K.Enter, return: K.Enter, tab: K.Tab, esc: K.Escape, escape: K.Escape, space: K.Space, backspace: K.Backspace,
    delete: K.Delete, up: K.Up, down: K.Down, left: K.Left, right: K.Right, home: K.Home, end: K.End,
    pageup: K.PageUp, pagedown: K.PageDown
  });
  const resolveKey = (K, name) => {
    const m = KEYMAP(K)[name];
    if (m !== undefined) return m;
    if (/^f([1-9]|1[0-2])$/.test(name)) return K[name.toUpperCase()];
    if (/^[a-z]$/.test(name)) return K[name.toUpperCase()];
    if (/^[0-9]$/.test(name)) return K['Num' + name];
    return undefined;
  };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const chord = async (n, names) => {
    const keys = names.map((p) => resolveKey(n.Key, p));
    await n.keyboard.pressKey(...keys);
    await n.keyboard.releaseKey(...keys);
  };
  const paste = async (n, text) => {      // clipboard paste: fast, handles any language and long text
    const prev = clipboard.readText();
    clipboard.writeText(text);
    await chord(n, ['ctrl', 'v']);
    setTimeout(() => { try { clipboard.writeText(prev); } catch (_) {} }, 400);
  };
  return {
    available() { try { load(); return true; } catch (_) { return false; } },
    async move(x, y) { const n = load(); await n.mouse.setPosition(new n.Point(Math.round(x), Math.round(y))); },
    async click(x, y, kind) {
      const n = load();
      await n.mouse.setPosition(new n.Point(Math.round(x), Math.round(y)));
      if (kind === 'double') await n.mouse.doubleClick(n.Button.LEFT);
      else await n.mouse.click(kind === 'right' ? n.Button.RIGHT : n.Button.LEFT);
    },
    async drag(x1, y1, x2, y2) {
      // press, glide in small steps (apps need the in-between mouse moves to see a drag), hold briefly, release
      const n = load(), steps = 24;
      await n.mouse.setPosition(new n.Point(Math.round(x1), Math.round(y1)));
      await pause(120);
      await n.mouse.pressButton(n.Button.LEFT);
      try {
        await pause(140);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;   // slow in, slow out
          await n.mouse.setPosition(new n.Point(Math.round(x1 + (x2 - x1) * e), Math.round(y1 + (y2 - y1) * e)));
          await pause(14);
        }
        await pause(220);
      } finally { await n.mouse.releaseButton(n.Button.LEFT); }
    },
    async type(text, opt) {
      // opt.replace: select everything in the field first. opt.enter: press Enter after (commit a value, send a message).
      const n = load(), o = opt || {};
      if (o.replace) { await chord(n, ['ctrl', 'a']); await pause(70); }
      if (SIMPLE.test(text)) {
        // short plain text goes in as real keystrokes: number boxes and custom-drawn fields (video editors) often ignore paste
        try { await n.keyboard.type(text); } catch (_) { await paste(n, text); }
      } else await paste(n, text);
      if (o.enter) { await pause(120); await chord(n, ['enter']); }
    },
    async key(spec) {
      const n = load();
      const parts = parseKeys(spec);
      if (!parts) { const e = new Error('blocked key'); e.code = 'blocked-key'; throw e; }
      const keys = parts.map((p) => resolveKey(n.Key, p));
      if (keys.some((k) => k === undefined)) { const e = new Error('unknown key'); e.code = 'blocked-key'; throw e; }
      await n.keyboard.pressKey(...keys);
      await n.keyboard.releaseKey(...keys);
    },
    async scroll(dy) {
      const n = load();
      if (dy > 0) await n.mouse.scrollDown(dy * 120); else await n.mouse.scrollUp(-dy * 120);
    }
  };
}

module.exports = { createDriver, parseKeys };
