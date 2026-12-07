'use strict';
const { normToDip } = require('./geometry');
const { parseKeys } = require('./driver');

const LIMITS = { steps: 20, ms: 150000, fails: 2, settleMs: 450 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs a plan. Everything outside the loop (screen, model, input, UI) is injected, so it can be tested.
// deps: capture() -> {jpeg,bounds}, next(o) -> action, driver, toPhysical({x,y}) -> {x,y}, confirm({risk,label}) -> bool,
//       ui: { step(info), point(dip, label), pulse(), clear() }, signal, limits, sleep
async function run({ goal, plan, pointOnly, deps, limits }) {
  const L = Object.assign({}, LIMITS, limits || {});
  const wait = deps.sleep || sleep;
  const history = [];
  const started = Date.now();
  let steps = 0, fails = 0, planStep = 1, lastTyped = '';
  const stopped = () => deps.signal && deps.signal.aborted;

  while (true) {
    if (stopped()) return { status: 'stopped', steps };
    if (steps >= L.steps) return { status: 'fail', reason: 'That took more steps than I allow. I stopped.', steps };
    if (Date.now() - started > L.ms) return { status: 'fail', reason: 'That took too long. I stopped.', steps };

    let shot, act;
    try {
      if (deps.ui.status) deps.ui.status('Looking at your screen');
      shot = await deps.capture();
      if (deps.ui.status) deps.ui.status('Thinking');
      act = await deps.next({ goal, plan, history, planStep, jpeg: shot.jpeg, pointOnly, signal: deps.signal });
    } catch (err) {
      if (stopped()) return { status: 'stopped', steps };
      throw err;
    }
    if (stopped()) return { status: 'stopped', steps };
    if (act.planStep) planStep = Math.min(act.planStep, plan.length);

    if (act.action === 'done') return { status: 'done', summary: act.summary || 'Done.', steps };
    if (act.action === 'fail') return { status: 'fail', reason: act.reason || "I couldn't find that.", steps };

    if (act.secure) return { status: 'fail', reason: "That's a password or card field. I never type in those. Over to you.", steps };

    const dip = act.point ? normToDip(act.point, shot.bounds) : null;

    if (pointOnly) {
      if (!dip) return { status: 'fail', reason: "I couldn't find that on screen.", steps };
      deps.ui.point(dip, act.label);
      return { status: 'shown', label: act.label, steps };
    }

    if (act.action === 'key' && !parseKeys(act.keys)) {
      return { status: 'fail', reason: "I won't press that key combination.", steps };
    }

    if (deps.gate) { await deps.gate; deps.gate = null; if (stopped()) return { status: 'stopped', steps }; }   // let the spoken "yes boss" finish first
    deps.ui.step({ n: steps + 1, planStep, total: plan.length, label: act.label || act.action, say: act.say, action: act.action });

    if (act.risky) {
      if (dip) deps.ui.point(dip, act.label);
      const ok = await deps.confirm({ risk: act.risk || 'other', label: act.label, detail: act.action === 'type' ? act.text : lastTyped });
      if (stopped()) return { status: 'stopped', steps };
      if (!ok) return { status: 'declined', steps };
    }

    const before = deps.sample ? await deps.sample().catch(() => null) : null;
    try {
      if (dip && (act.action === 'click' || act.action === 'double_click' || act.action === 'right_click' || act.action === 'drag' || act.action === 'scroll')) {
        deps.ui.point(dip, act.label);
        await wait(deps.pointMs == null ? 380 : deps.pointMs);
        if (stopped()) return { status: 'stopped', steps };
      }
      const p = dip ? deps.toPhysical(dip) : null;
      let p2 = null;
      if (act.action === 'drag') {
        const dip2 = act.to ? normToDip(act.to, shot.bounds) : null;
        if (!dip2) return { status: 'fail', reason: "I couldn't tell where to drop that.", steps };
        p2 = deps.toPhysical(dip2); deps.ui.point(dip2, act.label);
      }
      if (act.action === 'click') { deps.ui.pulse(); await deps.driver.click(p.x, p.y, 'left'); }
      else if (act.action === 'double_click') { deps.ui.pulse(); await deps.driver.click(p.x, p.y, 'double'); }
      else if (act.action === 'right_click') { deps.ui.pulse(); await deps.driver.click(p.x, p.y, 'right'); }
      else if (act.action === 'drag') { deps.ui.pulse(); await deps.driver.drag(p.x, p.y, p2.x, p2.y); }
      else if (act.action === 'type') { await deps.driver.type(act.text, { replace: act.replace, enter: act.enter }); lastTyped = act.text; }
      else if (act.action === 'key') await deps.driver.key(act.keys);
      else if (act.action === 'scroll') { if (p) await deps.driver.move(p.x, p.y); await deps.driver.scroll(act.dy || 3); }
      else if (act.action === 'wait') await wait(1000);
      fails = 0;
      steps++;
      history.push(describe(act));
    } catch (err) {
      if (err.code === 'no-driver') throw err;
      fails++;
      history.push('FAILED: ' + describe(act));
      if (fails >= L.fails) return { status: 'fail', reason: "That didn't work twice, so I stopped.", steps };
    }
    if (act.then && act.then.length && fails === 0 && !stopped()) {
      await wait(300);                                       // let the field take focus
      for (const f of act.then) {
        if (stopped()) return { status: 'stopped', steps };
        if (f.secure) return { status: 'fail', reason: "That's a password or card field. I never type in those. Over to you.", steps };
        if (f.action === 'key' && !parseKeys(f.keys)) return { status: 'fail', reason: "I won't press that key combination.", steps };
        if (f.risky) {
          const ok = await deps.confirm({ risk: f.risk || 'other', label: f.label || act.label, detail: f.action === 'type' ? f.text : lastTyped });
          if (stopped()) return { status: 'stopped', steps };
          if (!ok) return { status: 'declined', steps };
        }
        try {
          if (f.action === 'type') { await deps.driver.type(f.text, { replace: f.replace, enter: f.enter }); lastTyped = f.text; }
          else if (f.action === 'key') await deps.driver.key(f.keys);
          else await wait(1000);
          steps++; history.push(describe(f));
        } catch (err) {
          if (err.code === 'no-driver') throw err;
          history.push('FAILED: ' + describe(f)); break;
        }
        await wait(150);
      }
    }
    if (deps.settle) await deps.settle(before).catch(() => {}); else await wait(deps.settleMs == null ? L.settleMs : deps.settleMs);
  }
}

function describe(a) {
  if (a.action === 'type') return 'typed "' + String(a.text).slice(0, 60) + '"' + (a.replace ? ' (replaced what was there)' : '') + (a.enter ? ' and pressed Enter' : '');
  if (a.action === 'key') return 'pressed ' + a.keys;
  if (a.action === 'scroll') return 'scrolled ' + (a.dy > 0 ? 'down' : 'up');
  if (a.action === 'wait') return 'waited';
  if (a.action === 'drag') return 'dragged ' + (a.label || 'item') + ' to the drop spot';
  return a.action.replace('_', ' ') + ' on ' + (a.label || 'target');
}

module.exports = { run, LIMITS };
