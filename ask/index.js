'use strict';
const { app, BrowserWindow, globalShortcut, ipcMain, screen, desktopCapturer, safeStorage, clipboard } = require('electron');
const fs = require('fs');
const path = require('path');
const { askGeminiStream, splitReply, parseHead, parseSteps, ttsPCM } = require('./gemini');
const { run: runAct } = require('./act/engine');
const { nextAction } = require('./act/vision');
const { createDriver } = require('./act/driver');
const { createOverlay } = require('./act/overlay');

const SHORTCUT = 'Control+Alt+A';
const HOLD_MS = 300;            // held longer than this = push-to-talk, shorter = tap-to-toggle
const REPEAT_GUARD_MS = 700;    // OS key-repeat guard when uiohook is not available
const HISTORY_MS = 90 * 1000, HISTORY_MAX = 4;
const WIN_W = 520, WIN_H = 340;
const DEFAULT_MODEL = 'gemini-3.8-flash';

let win = null, visible = false, hook = null, uiLoaded = false;
const st = { phase: 'idle', pressAt: 0, holding: false, lastEvent: 0, shotP: null, abort: null, act: null, confirmRes: null, agentUntil: 0, lastStep: null, token: 0 };
let overlay = null, driver = null, settingsCb = null;
const DONE_MS = 2800, STOPPED_MS = 1800, AUTO_START_MS = 1600;   // auto-run: the plan shows this long (Enter starts now, Esc cancels)
let history = []; // { q, a, t }

/* ---------- config + key ---------- */
const cfgPath = () => path.join(app.getPath('userData'), 'ask-config.json');
function readCfg() { try { return JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch (_) { return {}; } }
function writeCfg(c) { fs.mkdirSync(path.dirname(cfgPath()), { recursive: true }); fs.writeFileSync(cfgPath(), JSON.stringify(c, null, 2)); }
function getKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  const c = readCfg();
  if (c.keyEnc && safeStorage.isEncryptionAvailable()) {
    try { return safeStorage.decryptString(Buffer.from(c.keyEnc, 'base64')); } catch (_) { /* fall through */ }
  }
  return c.keyPlain || '';
}
function setKey(k) {
  const c = readCfg(); delete c.keyEnc; delete c.keyPlain;
  if (safeStorage.isEncryptionAvailable()) c.keyEnc = safeStorage.encryptString(k).toString('base64');
  else c.keyPlain = k;
  writeCfg(c);
}
const getModel = () => process.env.EQUIP_GEMINI_MODEL || readCfg().model || DEFAULT_MODEL;
const getControl = () => !!readCfg().control;
const getAuto = () => readCfg().autoRun !== false;      // run plans without asking: on unless switched off
const getNarrate = () => !!readCfg().narrate;            // per-step spoken lines: off by default, the plan is spoken once up front
const getVoice = () => readCfg().voice !== false;       // speak answers and narrate actions: on unless switched off
function setFlag(k, on) { const c = readCfg(); c[k] = !!on; writeCfg(c); if (settingsCb) settingsCb(); }
function setControl(on) { const c = readCfg(); c.control = !!on; writeCfg(c); if (settingsCb) settingsCb(); }

/* ---------- window ---------- */
const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };

function ensureWindow() {
  if (win && !win.isDestroyed()) return win;
  win = new BrowserWindow({
    width: WIN_W, height: WIN_H, show: false, frame: false, transparent: true, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' }
  });
  win.setContentProtection(true);            // keep the pill out of screenshots and screen shares
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true, { forward: true });
  const wc = win.webContents;
  wc.session.setPermissionRequestHandler((w, perm, cb) => cb(perm === 'media' && w === wc));
  wc.session.setPermissionCheckHandler((w, perm) => perm === 'media');
  uiLoaded = false;
  wc.once('did-finish-load', () => { uiLoaded = true; });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.on('closed', () => { win = null; visible = false; uiLoaded = false; });
  return win;
}

async function whenLoaded() {
  const w = ensureWindow();
  if (!uiLoaded) await new Promise((r) => w.webContents.once('did-finish-load', r));
  return w;
}

function place(display) {
  const wa = display.workArea;
  win.setBounds({ x: Math.round(wa.x + (wa.width - WIN_W) / 2), y: wa.y + 16, width: WIN_W, height: WIN_H });
}

function display() { return screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); }

/* ---------- capture ---------- */
// Returns the JPEG sent to Gemini, plus a tiny crop of the screen behind the pill (~14x smaller),
// which the UI stretches as a fake frosted backdrop (Electron can't blur the desktop behind a transparent window).
async function capture(d) {
  const sf = d.scaleFactor || 1;
  const sources = await desktopCapturer.getSources({
    types: ['screen'], thumbnailSize: { width: Math.round(d.size.width * sf), height: Math.round(d.size.height * sf) }
  });
  const src = sources.find((s) => String(s.display_id) === String(d.id)) || sources[0];
  if (!src) throw new Error('no-screen');
  const img = src.thumbnail, size = img.getSize();
  const small = size.width > 1600 ? img.resize({ width: 1600, quality: 'good' }) : img;
  const jpeg = small.toJPEG(72);

  const k = size.width / d.size.width, wb = win.getBounds();
  const x = Math.max(0, Math.round((wb.x - d.bounds.x) * k)), y = Math.max(0, Math.round((wb.y - d.bounds.y) * k));
  const rect = { x, y, width: Math.min(size.width - x, Math.round(WIN_W * k)), height: Math.min(size.height - y, Math.round(WIN_H * k)) };
  const crop = img.crop(rect);
  const backdrop = crop.resize({ width: Math.max(1, Math.round(rect.width / 14)), height: Math.max(1, Math.round(rect.height / 14)), quality: 'good' }).toDataURL();
  return { jpeg, backdrop };
}

/* ---------- flow ---------- */
function showWindow(focus) {
  if (!visible) { visible = true; globalShortcut.register('Escape', onEscape); }
  if (focus) { win.show(); win.focus(); } else win.showInactive();
}

function grab(d) {
  st.shotP = capture(d).then((s) => { if (visible) send('ask:backdrop', s.backdrop); return s; })
    .catch((e) => { console.error('[ask] capture failed:', e.message); return null; });
}

// mode 'listen': mic starts at once (push-to-talk). mode 'ready': bar opens and waits for a mic click or a second press.
async function begin(mode) {
  if (st.phase !== 'idle') return;
  st.phase = mode === 'listen' ? 'listening' : 'ready'; st.shotP = null; stopSpeaking();   // set synchronously so a quick key-up is not lost
  const d = display();
  await whenLoaded();
  place(d);
  if (!getKey()) { st.phase = 'key'; showWindow(true); send('ask:need-key'); return; }
  showWindow(false);
  grab(d);
  send(st.phase === 'listening' ? 'ask:start' : 'ask:ready');   // a tap may have already turned this back into ready
}

function startListening() {
  if (st.phase !== 'ready') return;
  stopSpeaking();
  st.phase = 'listening';
  grab(screen.getDisplayMatching(win.getBounds()));            // fresh screenshot, taken the moment you start talking
  send('ask:start');
}

function cancelToReady() {
  if (st.phase !== 'listening') return;
  st.phase = 'ready'; send('ask:ready');
}

function restart() {                                            // "Ask again" from an answer
  if (st.phase !== 'answer') return;
  st.phase = 'idle'; st.holding = false; send('ask:reset'); begin('listen');
}

function finish() {
  if (st.phase !== 'listening') return;
  st.phase = 'thinking';
  send('ask:stop');
}

// Enter is only grabbed while a plan or a confirmation is on screen, so it never steals Enter from other apps otherwise.
function setEnter(on) {
  globalShortcut.unregister('Enter');
  if (on) globalShortcut.register('Enter', onEnter);
}
function onEnter() {
  if (st.phase === 'plan') startAct(true);
  else if (st.phase === 'confirm') answerConfirm(true);
  else if (st.phase === 'consent') {
    answerConsent(true).then((r) => {
      if (r.ok) { send('ask:done', { summary: 'Control is on. Turn it off any time from the tray.' }); const t = ++st.token; endLater(DONE_MS, t); }
      else send('ask:fail', { reason: r.reason || 'Control could not be turned on.', canShow: false });
    });
  }
}
function onEscape() {
  if (st.phase === 'acting' || st.phase === 'confirm') stopAct();
  else hide();
}

function hide() {
  if (st.abort) { st.abort.abort(); st.abort = null; }
  if (st.confirmRes) { st.confirmRes(false); st.confirmRes = null; }
  st.token++; st.act = null; st.lastStep = null; stopSpeaking();
  setEnter(false);
  if (overlay) overlay.hide();
  globalShortcut.unregister('Escape');
  st.phase = 'idle'; st.holding = false; st.shotP = null; visible = false;
  if (win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(true, { forward: true });
    send('ask:reset');
    win.hide();
  }
}

function onShortcut() {
  const now = Date.now();
  const since = now - st.lastEvent; st.lastEvent = now;
  if (st.holding) return;                                  // key repeat while push-to-talk is held
  if (!hook && since < REPEAT_GUARD_MS) return;            // no key-up events, so guard against repeat instead
  if (st.phase === 'idle') { st.pressAt = now; st.holding = !!hook; begin(hook ? 'listen' : 'ready'); }
  else if (st.phase === 'ready') { st.holding = false; startListening(); }   // pressing again starts talking
  else if (st.phase === 'listening') finish();             // pressing again while talking sends
  else if (st.phase === 'answer') restart();               // follow-up
}

function onRelease() {
  if (!st.holding) return;
  st.holding = false;
  if (st.phase !== 'listening') return;
  if (Date.now() - st.pressAt >= HOLD_MS) finish();        // push-to-talk released: send
  else cancelToReady();                                    // quick tap: just open the bar and wait for the mic click
}

/* ---------- history (text only, last few turns, short-lived) ---------- */
function remember(q, a) {
  if (!q || !a) return;
  history.push({ q, a, t: Date.now() });
  history = history.slice(-HISTORY_MAX);
}
const recent = () => { history = history.filter((h) => Date.now() - h.t < HISTORY_MS); return history.map(({ q, a }) => ({ q, a })); };

/* ---------- IPC ---------- */
const fromAsk = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
const progress = (stage, pct, label) => send('ask:progress', { stage, pct, label });

function registerIpc() {
  ipcMain.handle('ask:state', (e) => fromAsk(e) ? { hasKey: !!getKey(), model: getModel(), holdMode: !!hook, control: getControl() } : null);
  ipcMain.handle('ask:begin', (e) => { if (fromAsk(e)) restart(); });
  ipcMain.handle('ask:listen', (e) => { if (fromAsk(e)) startListening(); });
  ipcMain.handle('ask:finish', (e) => { if (fromAsk(e)) finish(); });
  ipcMain.handle('ask:hide', (e) => { if (fromAsk(e)) hide(); });
  ipcMain.handle('ask:copy', (e, text) => { if (fromAsk(e) && typeof text === 'string') clipboard.writeText(text.slice(0, 5000)); });
  ipcMain.handle('ask:set-key', (e, key) => {
    if (!fromAsk(e) || typeof key !== 'string' || key.trim().length < 10) return { ok: false };
    setKey(key.trim()); if (st.phase === 'key') st.phase = 'idle';
    return { ok: true };
  });
  ipcMain.on('ask:mouse', (e, over) => {
    if (!fromAsk(e)) return;
    // while the agent drives the cursor, never let the pill catch its clicks
    if (over && st.phase === 'acting' && Date.now() < st.agentUntil) return;
    win.setIgnoreMouseEvents(!over, { forward: true });
  });

  ipcMain.on('ask:speak-end', (e, id) => { if (fromAsk(e) && id === speakSeq && endWaiter && endWaiter.id === id) endWaiter.done(); });
  ipcMain.handle('ask:act-go', (e) => { if (fromAsk(e) && st.phase === 'plan') startAct(true); });
  ipcMain.handle('ask:act-stop', (e) => { if (fromAsk(e)) stopAct(); });
  ipcMain.handle('ask:confirm', (e, ok) => { if (fromAsk(e)) answerConfirm(!!ok); });
  ipcMain.handle('ask:consent-answer', (e, ok) => fromAsk(e) ? answerConsent(!!ok) : { ok: false });
  ipcMain.handle('ask:show-instead', (e) => { if (fromAsk(e) && st.act && st.phase === 'answer') showInstead(); });

  ipcMain.handle('ask:send', async (e, wavBuf) => {
    if (!fromAsk(e)) return;
    if (!wavBuf) { st.phase = 'answer'; return; }          // UI already showed its own message (mic blocked, too short)
    const ac = new AbortController(); st.abort = ac;
    st.phase = 'thinking';
    progress('hearing', 12, 'Hearing you');
    progress('reading', 30, 'Reading your screen');
    const shot = await st.shotP;
    if (ac.signal.aborted) return;
    if (!shot) { st.phase = 'answer'; send('ask:chunk', { error: "Couldn't capture your screen." }); return; }
    progress('thinking', 38, 'Thinking it through');
    const control = getControl() && getDriver().available();
    let first = true;
    try {
      const full = await askGeminiStream({
        apiKey: getKey(), model: getModel(), wav: Buffer.from(wavBuf), jpeg: shot.jpeg, history: recent(), control, signal: ac.signal,
        onText: (text) => {
          const hd = parseHead(text);
          if (hd.mode !== 'answer') return;                  // do / show replies are held back until the plan is complete
          if (first) { first = false; progress('answering', 100, 'Answering'); }
          send('ask:chunk', { text: hd.rest, done: false });
        }
      });
      const hd = parseHead(full), parts = splitReply(hd.rest);
      const heard = parts.question && !/could not hear/i.test(parts.question);
      let steps = hd.mode === 'answer' ? [] : parseSteps(parts.answer);
      if (hd.mode !== 'answer' && !steps.length && parts.answer.trim()) steps = [parts.answer.trim().split('\n')[0]];
      if (hd.mode === 'answer' || !steps.length || !heard) {
        if (heard && parts.answer) remember(parts.question, parts.answer.trim());
        send('ask:chunk', { text: hd.rest, done: true });
        if (heard && parts.answer) speak(parts.answer);
        return;
      }
      remember(parts.question, (hd.mode === 'do' && control ? 'Plan: ' : 'Pointed at: ') + steps.join('; '));
      st.act = { goal: parts.question, plan: steps, display: display(), planStep: 1 };
      if (hd.mode === 'do' && control) {
        st.phase = 'plan';
        if (getAuto()) {                                     // "I ask, it does it": show and speak the whole plan, then start by itself
          setEnter(true); send('ask:plan', { question: parts.question, steps, auto: true }); speak(planSpeech(steps, true));
          const tk = st.token; setTimeout(() => { if (st.phase === 'plan' && st.token === tk) startAct(false); }, AUTO_START_MS);
        }
        else { setEnter(true); send('ask:plan', { question: parts.question, steps }); speak(planSpeech(steps)); }
      } else {
        await showStep0();
      }
    } catch (err) {
      if (ac.signal.aborted) return;
      send('ask:chunk', { error: err.friendly || 'Something went wrong.', code: err.code });
    } finally { if (st.abort === ac) st.abort = null; if (st.phase === 'thinking') st.phase = 'answer'; }
  });
}

/* ---------- voice ---------- */
let speakSeq = 0, endWaiter = null;
const ACKS = ['Yes boss!', 'On it, boss.', 'Say less. Doing it.', 'Aye aye, boss!', 'Consider it done, boss.', 'You got it, boss.', 'Rolling, boss.', 'Right away, boss!'];
let lastAck = -1;
function pickAck() { let i; do { i = Math.floor(Math.random() * ACKS.length); } while (i === lastAck && ACKS.length > 1); lastAck = i; return ACKS[i]; }

// "First, click Export. Then, choose PDF. And finally, press Save." Read out loud with the plan card.
function planSpeech(steps, auto) {
  const tail = auto ? ' Starting now.' : ' Shall I go?';
  const low = (s) => String(s).replace(/[.\s]+$/, '').replace(/^([A-Z])([a-z])/, (m, a, b) => a.toLowerCase() + b);
  if (steps.length === 1) return 'Here is the plan: ' + low(steps[0]) + '.' + tail;
  const parts = steps.map((s, i) => (i === 0 ? 'First, ' : i === steps.length - 1 ? 'And finally, ' : 'Then, ') + low(s) + '.');
  return 'Here is the plan. ' + parts.join(' ') + tail;
}

async function speak(text) {
  if (!getVoice() || !text || !visible) return;
  const my = ++speakSeq, clean = String(text).replace(/\s+/g, ' ').trim().slice(0, 700);
  if (endWaiter && endWaiter.id !== my) { endWaiter.done(); endWaiter = null; }
  send('ask:speak-stop');
  const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 9000);
  try {
    const r = await ttsPCM({ apiKey: getKey(), model: process.env.EQUIP_TTS_MODEL || readCfg().ttsModel || 'gemini-3.1-flash-tts-preview', voice: readCfg().voice_name, text: clean, signal: ac.signal });
    if (my === speakSeq) send('ask:speak', { pcm: r.pcm, rate: r.rate, id: my });
  } catch (err) {
    console.warn('[ask] Gemini voice failed, using the system voice:', err.message);
    if (my === speakSeq) send('ask:speak', { text: clean, id: my });
  } finally { clearTimeout(timer); }
}
// Speaks and resolves when the audio has finished (or after capMs, or if it never started).
function speakWait(text, capMs) {
  return new Promise((res) => {
    const my = speakSeq + 1;
    const timer = setTimeout(done, capMs || 3500);
    function done() { clearTimeout(timer); if (endWaiter && endWaiter.id === my) endWaiter = null; res(); }
    endWaiter = { id: my, done };
    speak(text).then(() => { if (speakSeq !== my) done(); }, done);
  });
}
function stopSpeaking() { speakSeq++; if (endWaiter) { endWaiter.done(); endWaiter = null; } send('ask:speak-stop'); }
const sayFor = (i) => i.say || (i.action === 'type' ? 'Typing.' : i.action === 'key' ? 'Pressing a key.' : i.label ? 'Clicking ' + i.label + '.' : '');

/* ---------- Act: drive the PC ---------- */
// A tiny 160x90 look at the screen, used to wait until the screen has reacted to an action and stopped changing.
async function sampleScreen() {
  const d = st.act.display, sf = d.scaleFactor || 1;
  const src = (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 160, height: 90 } }))
    .find((s) => String(s.display_id) === String(d.id));
  return src ? src.thumbnail.toBitmap() : null;
}
const bmDiff = (a, b) => {
  if (!a || !b || a.length !== b.length) return 1;
  let sum = 0, n = 0;
  for (let i = 0; i < a.length; i += 16) { sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; }
  return sum / n / 255;
};
async function settleScreen(before) {
  const t0 = Date.now(); let prev = before, calm = 0;
  while (Date.now() - t0 < 3500) {
    await new Promise((r) => setTimeout(r, 250));
    const cur = await sampleScreen().catch(() => null);
    const moved = bmDiff(before, cur) > 0.003;
    calm = bmDiff(prev, cur) < 0.0015 ? calm + 1 : 0; prev = cur;
    if ((moved || Date.now() - t0 > 900) && calm >= 2) return;
  }
}
function actLog(o) {
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'act-log.txt'), JSON.stringify(Object.assign({ t: new Date().toISOString() }, o)) + '\n'); } catch (_) { /* logging is best effort */ }
}
function getDriver() { if (!driver) driver = createDriver({ clipboard }); return driver; }
function getOverlay() { if (!overlay) overlay = createOverlay(); return overlay; }

// Screenshot of the display the agent works on, plus the DIP bounds it covers.
async function actShot() {
  const d = st.act.display, sf = d.scaleFactor || 1, t0 = Date.now();
  const sources = await Promise.race([
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.size.width * sf), height: Math.round(d.size.height * sf) } }),
    new Promise((_, rej) => setTimeout(() => { const e = new Error('screen capture timed out'); e.friendly = "I couldn't grab your screen (Windows didn't answer). Try again, or check screen-capture privacy settings."; rej(e); }, 10000))
  ]);
  actLog({ ev: 'capture', ms: Date.now() - t0 });
  const src = sources.find((s) => String(s.display_id) === String(d.id)) || sources[0];
  if (!src) throw new Error('no-screen');
  const img = src.thumbnail, w = img.getSize().width;
  return { jpeg: (w > 1600 ? img.resize({ width: 1600, quality: 'good' }) : img).toJPEG(72), bounds: d.bounds };
}

const toPhysical = (p) => {
  try { return process.platform === 'win32' ? screen.dipToScreenPoint(p) : p; } catch (_) { return p; }
};

function actDeps(ac, pointOnly, gate) {
  const ov = getOverlay(), drv = getDriver();
  const guard = (fn) => async (...a) => {           // the pill must never catch the agent's own clicks
    st.agentUntil = Date.now() + 900;
    if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true });
    return fn(...a);
  };
  return {
    gate: gate || null,
    capture: actShot,
    next: async (o) => {
      const t0 = Date.now();
      const a = await nextAction(Object.assign({ apiKey: getKey(), model: getModel(), log: (x) => actLog(Object.assign({ goal: o.goal, planStep: o.planStep }, x)) }, o));
      actLog({ goal: o.goal, planStep: o.planStep, ms: Date.now() - t0, action: a });
      return a;
    },
    sample: pointOnly ? null : sampleScreen,
    settle: pointOnly ? null : settleScreen,
    driver: { click: guard(drv.click), drag: guard(drv.drag), type: drv.type, key: drv.key, move: guard(drv.move), scroll: drv.scroll },
    toPhysical,
    signal: ac.signal,
    confirm: ({ risk, label, detail }) => new Promise((res) => {
      st.confirmRes = res; st.phase = 'confirm'; setEnter(true);
      send('ask:confirm', { risk, label, detail: detail ? String(detail).slice(0, 300) : '' });
    }),
    ui: {
      step: (i) => { if (getNarrate()) speak(sayFor(i)); st.lastStep = { label: i.label, planStep: i.planStep, total: i.total }; st.act.planStep = i.planStep; if (st.phase === 'acting') send('ask:step', st.lastStep); },
      point: (dip, label) => ov.point(dip, label),
      pulse: () => ov.pulse(),
      status: (label) => { if (st.phase === 'acting') send('ask:step', { label, planStep: st.act.planStep || 1, total: st.act.plan.length }); },
      clear: () => ov.clear()
    }
  };
}

function releaseFocus() {                            // keystrokes must land in the target app, not in our pill
  if (win && !win.isDestroyed() && win.isFocused()) { win.hide(); win.showInactive(); }
}

async function startAct(withAck) {
  if (!st.act || st.phase !== 'plan') return;
  setEnter(false);
  const ac = new AbortController(); st.abort = ac; st.phase = 'acting';
  const token = ++st.token, act = st.act;
  const ack = withAck ? pickAck() : null;            // only after the user said "Do it", not in auto-run
  st.lastStep = { label: ack || 'Starting', planStep: 1, total: act.plan.length };
  send('ask:step', st.lastStep);
  releaseFocus();
  const gate = ack ? speakWait(ack, 3500) : null;    // runs alongside the first Gemini call, the first action waits for it
  actLog({ ev: 'start', goal: act.goal, plan: act.plan, model: getModel(), display: act.display.id, scale: act.display.scaleFactor, v: app.getVersion() });
  await getOverlay().show(act.display, screen.getCursorScreenPoint());
  let res;
  try {
    res = await runAct({ goal: act.goal, plan: act.plan, pointOnly: false, deps: actDeps(ac, false, gate) });
  } catch (err) {
    actLog({ ev: 'error', message: String(err && err.message), code: err && err.code });
    res = ac.signal.aborted ? { status: 'stopped' }
      : { status: 'fail', reason: err.code === 'no-driver' ? 'Control needs a component that did not install on this PC. I can still point things out.' : (err.friendly || 'Something went wrong. I stopped.') };
  }
  if (token !== st.token) return;                    // hidden or restarted meanwhile
  if (st.abort === ac) st.abort = null;
  setEnter(false); getOverlay().hide();
  if (res.status === 'done') { send('ask:done', { summary: res.summary }); speak(res.summary); endLater(Math.max(DONE_MS, 900 + String(res.summary || '').length * 65), token); }
  else if (res.status === 'stopped' || res.status === 'declined') { stopSpeaking(); send('ask:stopped', { declined: res.status === 'declined' }); endLater(STOPPED_MS, token); }
  else { st.phase = 'answer'; send('ask:fail', { reason: res.reason, canShow: true }); speak(res.reason); return; }
  st.phase = 'answer';
}

function endLater(ms, token) { setTimeout(() => { if (token === st.token && st.phase === 'answer') hide(); }, ms); }

function stopAct() {
  if (st.phase !== 'acting' && st.phase !== 'confirm') return;
  if (st.abort) st.abort.abort();
  if (st.confirmRes) { st.confirmRes(false); st.confirmRes = null; }
}

function answerConfirm(ok) {
  if (st.phase !== 'confirm' || !st.confirmRes) return;
  const r = st.confirmRes; st.confirmRes = null;
  setEnter(false); st.phase = 'acting';
  if (st.lastStep) send('ask:step', st.lastStep);
  releaseFocus();
  r(!!ok);
}

// "Show me" mode: find the target and point at it, click nothing.
async function showStep0() { return showInstead(true); }
async function showInstead(fromReply) {
  const act = st.act; if (!act) return;
  const ac = new AbortController(); st.abort = ac; st.phase = 'thinking';
  const token = ++st.token;
  const idx = Math.max(0, Math.min(act.plan.length - 1, (act.planStep || 1) - 1));
  const step = act.plan[idx];
  progress('finding', 62, 'Finding it');
  const ov = getOverlay();
  await ov.show(act.display, screen.getCursorScreenPoint());
  let res;
  try {
    res = await runAct({ goal: act.goal, plan: [step], pointOnly: true, deps: actDeps(ac, true) });
  } catch (err) {
    res = ac.signal.aborted ? { status: 'stopped' } : { status: 'fail', reason: err.friendly || 'Something went wrong.' };
  }
  if (token !== st.token) return;
  if (st.abort === ac) st.abort = null;
  if (res.status === 'shown') { st.phase = 'show'; send('ask:shown', { label: res.label || step }); }
  else if (res.status === 'stopped') { return; }
  else { ov.hide(); st.phase = 'answer'; send('ask:fail', { reason: res.reason || "I couldn't find that on screen.", canShow: false }); }
}

/* ---------- control setting (tray) ---------- */
async function answerConsent(ok) {
  if (st.phase !== 'consent') return { ok: false };
  setEnter(false);
  if (!ok) { return { ok: false, declined: true }; }
  if (!getDriver().available()) { st.phase = 'answer'; return { ok: false, reason: 'Control needs a component that did not install on this PC. Ask still answers and points things out.' }; }
  setControl(true); st.phase = 'answer';
  return { ok: true };
}

async function toggleControl() {
  if (getControl()) { setControl(false); return; }
  if (st.phase !== 'idle') hide();
  const d = display(); await whenLoaded(); place(d);
  st.phase = 'consent'; showWindow(true); setEnter(true);
  send('ask:consent');
}

/* ---------- public ---------- */
function init() {
  ensureWindow();
  registerIpc();
  if (!globalShortcut.register(SHORTCUT, onShortcut)) console.error('[ask] could not register ' + SHORTCUT + ' (another app owns it)');
  try {   // optional: gives real push-to-talk (key-up events). Without it, Ask falls back to tap-to-toggle.
    const { uIOhook, UiohookKey: K } = require('uiohook-napi');
    const keys = [K.A, K.Ctrl, K.CtrlRight, K.Alt, K.AltRight];
    uIOhook.on('keyup', (ev) => { if (keys.includes(ev.keycode)) onRelease(); });
    uIOhook.start(); hook = uIOhook;
  } catch (err) { hook = null; console.warn('[ask] uiohook-napi unavailable, using tap-to-toggle:', err.message); }
  app.on('will-quit', () => { if (overlay) overlay.destroy(); globalShortcut.unregisterAll(); try { if (hook) hook.stop(); } catch (_) { /* ignore */ } });
}

function askNow() { if (st.phase === 'idle') { st.holding = false; begin('ready'); } else if (st.phase === 'ready') startListening(); }
async function showKeyPrompt() {
  if (st.phase !== 'idle') hide();
  const d = display(); await whenLoaded(); place(d);
  st.phase = 'key'; showWindow(true); send('ask:need-key');
}

module.exports = {
  init, askNow, showKeyPrompt, toggleControl,
  isControlOn: getControl,
  isAutoRun: getAuto, toggleAutoRun: () => setFlag('autoRun', !getAuto()),
  isVoiceOn: getVoice, toggleVoice: () => { setFlag('voice', !getVoice()); stopSpeaking(); },
  onSettings: (fn) => { settingsCb = fn; }
};
