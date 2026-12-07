'use strict';
const assert = require('assert');
const { run } = require('../ask/act/engine');
const { parseAction } = require('../ask/act/vision');
const { normToDip } = require('../ask/act/geometry');
const { parseKeys } = require('../ask/act/driver');
const { parseHead, parseSteps, generateJSON } = require('../ask/gemini');

let n = 0, pass = 0;
async function t(name, fn) { n++; try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { console.log('  FAIL ' + name + '\n       ' + e.message); } }

const bounds = { x: 0, y: 0, width: 1920, height: 1080 };
function rig(actions, o = {}) {
  const calls = [];
  const ac = new AbortController();
  const q = actions.slice();
  const deps = {
    capture: async () => ({ jpeg: Buffer.from('x'), bounds }),
    next: async () => { const a = q.shift(); if (!a) throw new Error('script ended'); return Object.assign({ planStep: 1, label: '', point: null, text: '', keys: '', dy: 0, risky: false, risk: '', secure: false, summary: '', reason: '' }, a); },
    driver: {
      click: async (x, y, k) => { if (o.clickFails) throw new Error('no'); calls.push(['click', x, y, k]); },
      type: async (s) => calls.push(['type', s]), key: async (k) => calls.push(['key', k]),
      move: async () => {}, scroll: async (d) => calls.push(['scroll', d])
    },
    toPhysical: (p) => ({ x: p.x * 2, y: p.y * 2 }),
    confirm: async (c) => { calls.push(['confirm', c.risk]); return o.confirm !== false; },
    ui: { step: (i) => calls.push(['step', i.n]), point: (d) => calls.push(['point', d.x, d.y]), pulse: () => {}, clear: () => {} },
    signal: ac.signal, sleep: async () => {}, pointMs: 0, settleMs: 0
  };
  return { deps, calls, ac };
}

(async () => {
  await t('geometry maps [y,x] 0-1000 to screen', () => {
    assert.deepStrictEqual(normToDip([500, 250], bounds), { x: 480, y: 540 });
    assert.deepStrictEqual(normToDip([2000, -5], { x: 100, y: 50, width: 1000, height: 1000 }), { x: 100, y: 1050 });
    assert.strictEqual(normToDip(['a', 1], bounds), null);
  });
  await t('parseAction accepts fenced json and rejects junk', () => {
    const a = parseAction('```json\n{"action":"click","label":"Export","point":[100,200],"plan_step":2}\n```');
    assert.strictEqual(a.action, 'click'); assert.deepStrictEqual(a.point, [100, 200]); assert.strictEqual(a.planStep, 2);
    assert.throws(() => parseAction('{"action":"click"}'));
    assert.throws(() => parseAction('{"action":"explode"}'));
    assert.throws(() => parseAction('hello'));
  });
  await t('parseAction keeps the spoken line', () => {
    assert.strictEqual(parseAction('{"action":"type","text":"x","say":"Typing it."}').say, 'Typing it.');
  });
  await t('parseHead and parseSteps', () => {
    assert.deepStrictEqual(parseHead('MODE: do\nYou asked: x'), { mode: 'do', rest: 'You asked: x' });
    assert.strictEqual(parseHead('MOD').mode, null);
    assert.strictEqual(parseHead('Hello there').mode, 'answer');
    assert.deepStrictEqual(parseSteps('1. Click Export\n2) Choose PDF\nnot a step'), ['Click Export', 'Choose PDF']);
  });
  await t('parseAction survives a number as text, a cut-off reply and odd action names', () => {
    const a = parseAction('{"action":"type","text":10,"replace":"true","enter":true}');
    assert.strictEqual(a.text, '10'); assert.strictEqual(a.replace, true); assert.strictEqual(a.enter, true);
    const b = parseAction('{"action":"type","text":"hi","say":"Typing it."');           // cut off before the closing brace
    assert.strictEqual(b.text, 'hi');
    assert.strictEqual(parseAction('{"action":"hotkey","keys":"ctrl+s"}').action, 'key');
  });
  await t('key blocklist', () => {
    assert.strictEqual(parseKeys('alt+f4'), null);
    assert.strictEqual(parseKeys('Ctrl + Alt + Delete'), null);
    assert.deepStrictEqual(parseKeys('ctrl+s'), ['ctrl', 's']);
  });
  await t('normal run: click, type, key, done', async () => {
    const r = rig([{ action: 'click', label: 'Search', point: [100, 100] }, { action: 'type', text: 'hi' }, { action: 'key', keys: 'enter' }, { action: 'done', summary: 'ok' }]);
    const res = await run({ goal: 'g', plan: ['a', 'b'], deps: r.deps });
    assert.strictEqual(res.status, 'done'); assert.strictEqual(res.steps, 3);
    assert.deepStrictEqual(r.calls.filter((c) => c[0] === 'click')[0], ['click', 384, 216, 'left']);
    assert(r.calls.some((c) => c[0] === 'type' && c[1] === 'hi'));
  });
  await t('risky action asks, then proceeds when confirmed', async () => {
    const r = rig([{ action: 'click', label: 'Send', point: [10, 10], risky: true, risk: 'send' }, { action: 'done' }]);
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(res.status, 'done'); assert(r.calls.some((c) => c[0] === 'confirm' && c[1] === 'send'));
    assert(r.calls.findIndex((c) => c[0] === 'confirm') < r.calls.findIndex((c) => c[0] === 'click'));
  });
  await t('declining a risky action stops without clicking', async () => {
    const r = rig([{ action: 'click', label: 'Delete', point: [10, 10], risky: true, risk: 'delete' }], { confirm: false });
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(res.status, 'declined'); assert(!r.calls.some((c) => c[0] === 'click'));
  });
  await t('screen settle runs after every action, and say reaches the UI', async () => {
    const r = rig([{ action: 'click', label: 'A', point: [1, 1], say: 'Clicking A.' }, { action: 'done' }]);
    let settled = 0, said = '';
    r.deps.sample = async () => 'before'; r.deps.settle = async (b) => { assert.strictEqual(b, 'before'); settled++; };
    r.deps.ui.step = (i) => { said = i.say; };
    await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(settled, 1); assert.strictEqual(said, 'Clicking A.');
  });
  await t('step limit', async () => {
    const r = rig(Array(5).fill({ action: 'wait' }));
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps, limits: { steps: 3 } });
    assert.strictEqual(res.status, 'fail'); assert.strictEqual(res.steps, 3);
  });
  await t('time limit', async () => {
    const r = rig(Array(3).fill({ action: 'wait' }));
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps, limits: { ms: -1 } });
    assert.strictEqual(res.status, 'fail'); assert(/too long/.test(res.reason));
  });
  await t('abort mid-run stops', async () => {
    const r = rig([{ action: 'wait' }, { action: 'wait' }, { action: 'done' }]);
    r.deps.sleep = async () => { r.ac.abort(); };
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(res.status, 'stopped');
  });
  await t('two failed clicks give up', async () => {
    const r = rig(Array(4).fill({ action: 'click', label: 'x', point: [1, 1] }), { clickFails: true });
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(res.status, 'fail');
  });
  await t('password fields are refused', async () => {
    const r = rig([{ action: 'type', text: 'secret', secure: true }]);
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(res.status, 'fail'); assert(!r.calls.some((c) => c[0] === 'type'));
  });
  await t('blocked key never reaches the driver', async () => {
    const r = rig([{ action: 'key', keys: 'alt+f4' }]);
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(res.status, 'fail'); assert(!r.calls.some((c) => c[0] === 'key'));
  });
  await t('show mode points and never clicks', async () => {
    const r = rig([{ action: 'click', label: 'Export', point: [500, 500] }]);
    const res = await run({ goal: 'g', plan: ['Point to Export'], pointOnly: true, deps: r.deps });
    assert.strictEqual(res.status, 'shown');
    assert.deepStrictEqual(r.calls.filter((c) => c[0] === 'point')[0], ['point', 960, 540]);
    assert(!r.calls.some((c) => c[0] === 'click'));
  });
  await t('type passes replace and enter, and a send shows the message to confirm', async () => {
    const r = rig([{ action: 'double_click', label: 'Zoom value', point: [10, 10] }, { action: 'type', text: '10', replace: true, enter: true }, { action: 'done' }]);
    let opt = null; r.deps.driver.type = async (s, o) => { opt = o; r.calls.push(['type', s]); };
    await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.deepStrictEqual(opt, { replace: true, enter: true });
    const r2 = rig([{ action: 'type', text: 'Running late', enter: true, risky: true, risk: 'send' }, { action: 'done' }]);
    let seen = null; r2.deps.confirm = async (c) => { seen = c; return true; };
    await run({ goal: 'g', plan: ['a'], deps: r2.deps });
    assert.strictEqual(seen.detail, 'Running late');
  });
  await t('the first action waits for the spoken ack (gate)', async () => {
    const r = rig([{ action: 'key', keys: 'enter' }, { action: 'done' }]);
    let open = false; r.deps.gate = new Promise((res) => setTimeout(() => { open = true; res(); }, 30));
    r.deps.driver.key = async () => { r.calls.push(['gated', open]); };
    await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert(r.calls.some((c) => c[0] === 'gated' && c[1] === true));
  });
  await t('drag: parsed with a drop point, glides from grab to drop', async () => {
    assert.throws(() => parseAction('{"action":"drag","point":[10,10]}'));
    assert.deepStrictEqual(parseAction('{"action":"drag_and_drop","point":[100,200],"to":[300,400],"label":"Cross Dissolve"}').to, [300, 400]);
    const r = rig([{ action: 'drag', label: 'Cross Dissolve', point: [100, 200], to: [300, 400] }, { action: 'done' }]);
    r.deps.driver.drag = async (...a) => r.calls.push(['drag', ...a]);
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(res.status, 'done');
    assert.deepStrictEqual(r.calls.find((c) => c[0] === 'drag'), ['drag', 2 * 384, 2 * 108, 2 * 768, 2 * 324]);
  });
  await t('then: follow-ups parse, only type/key/wait, and run in one step without a new screenshot', async () => {
    const a = parseAction('{"action":"double_click","point":[5,5],"label":"Zoom","then":[{"action":"type","text":10,"replace":true,"enter":true},{"action":"click","point":[1,1]}]}');
    assert.strictEqual(a.then.length, 1); assert.strictEqual(a.then[0].text, '10');
    assert.deepStrictEqual(parseAction('{"action":"done","summary":"x","then":[{"action":"key","keys":"enter"}]}').then, []);
    let shots = 0; const r = rig([{ action: 'double_click', label: 'Zoom', point: [5, 5], then: [{ action: 'type', text: '10', replace: true, enter: true }, { action: 'key', keys: 'tab' }] }, { action: 'done' }]);
    const cap = r.deps.capture; r.deps.capture = async () => { shots++; return cap(); };
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(res.status, 'done'); assert.strictEqual(shots, 2);
    assert(r.calls.some((c) => c[0] === 'type' && c[1] === '10')); assert(r.calls.some((c) => c[0] === 'key' && c[1] === 'tab'));
  });
  await t('a risky follow-up still asks first', async () => {
    const r = rig([{ action: 'click', label: 'Box', point: [5, 5], then: [{ action: 'type', text: 'hi', enter: true, risky: true, risk: 'send' }] }, { action: 'done' }], { confirm: false });
    const res = await run({ goal: 'g', plan: ['a'], deps: r.deps });
    assert.strictEqual(res.status, 'declined'); assert(!r.calls.some((c) => c[0] === 'type'));
  });
  const keep = setInterval(() => {}, 50);   // AbortSignal.timeout timers do not keep a bare Node process alive (Electron's loop does)
  await t('a stalled Gemini request times out with a friendly error instead of hanging', async () => {
    const hang = (url, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(o.signal.reason)));
    const t0 = Date.now();
    await assert.rejects(generateJSON({ apiKey: 'k', model: 'm', system: 's', parts: [], fetchImpl: hang, timeoutMs: 60 }), (e) => e.code === 'timeout' && /too long/.test(e.friendly));
    assert(Date.now() - t0 < 2000);
  });
  await t('user abort is still an abort, not a timeout', async () => {
    const hang = (url, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(o.signal.reason)));
    const ac = new AbortController(); setTimeout(() => ac.abort(), 20);
    await assert.rejects(generateJSON({ apiKey: 'k', model: 'm', system: 's', parts: [], fetchImpl: hang, signal: ac.signal, timeoutMs: 5000 }), (e) => e.code !== 'timeout');
  });
  clearInterval(keep);
  console.log('\n' + pass + '/' + n + ' passed');
  process.exit(pass === n ? 0 : 1);
})();
