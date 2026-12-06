(function () {
  'use strict';
  var api = window.equipAsk, Wav = window.EquipWav, splitReply = window.EquipSplit.splitReply;
  var pill = document.getElementById('pill'), wrap = document.getElementById('wrap'), glass = document.getElementById('glass');
  var C = document.getElementById('c'), ring = document.getElementById('ring'), rects = ring.querySelectorAll('rect');

  var END = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><rect class="sq" x="9" y="9" width="6" height="6" rx="1.4"/></svg>';
  var MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4"/></svg>';
  var EYE = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z"/></svg>';

  var cur = { w: 230, h: 46, r: 23 }, ringState = { pct: 0, show: false, slow: false };
  var rec = null, timers = [], lastText = '', view = 'idle';

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function later(f, ms) { timers.push(setTimeout(f, ms)); }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  /* ---------- pill size + progress ring (stage based, never a fake percentage) ---------- */
  function size(w, hh, r) {
    cur = { w: Math.min(w, 496), h: Math.min(hh, 320), r: r };
    pill.style.width = cur.w + 'px'; pill.style.height = cur.h + 'px'; wrap.style.borderRadius = r + 'px';
    setRing(ringState.pct, ringState);
  }
  function setRing(pct, o) {
    ringState = { pct: pct, show: !!o.show, slow: !!o.slow };
    var rw = cur.w - 2, rh = cur.h - 2, rr = cur.r - 1, st = rw - 2 * rr;
    var per = 2 * st + 2 * (rh - 2 * rr) + 2 * Math.PI * rr, start = (st / 2) / per * 100;
    for (var i = 0; i < 3; i++) {
      var e = rects[i];
      e.style.width = rw + 'px'; e.style.height = rh + 'px';
      e.style.setProperty('rx', rr + 'px'); e.style.setProperty('ry', rr + 'px');
      e.style.setProperty('stroke-dashoffset', String(-start));
    }
    rects[0].style.setProperty('stroke-dasharray', '100 0');
    rects[1].style.setProperty('stroke-dasharray', pct + ' ' + (100 - pct));
    rects[2].style.setProperty('stroke-dasharray', '0.5 99.5');
    rects[2].style.setProperty('stroke-dashoffset', String(-(start + pct)));
    rects[2].style.opacity = (pct > 0 && pct < 100) ? '1' : '0';
    ring.style.opacity = o.show ? '1' : '0';
    ring.classList.toggle('slow', !!o.slow);
  }

  function setView(name, node) {
    view = name;
    node.classList.add('v');
    C.replaceChildren(node);
  }
  function micButton(on, onClick) {
    var b = h('button', 'mic' + (on ? ' on end' : '')); b.type = 'button'; b.innerHTML = on ? END : MIC;
    b.setAttribute('aria-label', on ? 'End and send' : 'Start talking');
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  /* ---------- views ---------- */
  function showReady() {
    clearTimers(); lastText = ''; C.wv = null;
    var bar = h('div', 'bar'), l = h('span', 'l', 'Hold Ctrl+Alt+A, or tap the mic');
    bar.appendChild(l); bar.appendChild(micButton(false, function () { api.listen(); }));
    setView('ready', bar); setRing(0, { show: false }); size(330, 46, 23);
  }
  function showListen() {
    clearTimers(); lastText = '';
    var bar = h('div', 'bar'), l = h('span', 'l'), r = h('span', 'r');
    var wv = h('span', 'wv'); for (var i = 0; i < 6; i++) wv.appendChild(h('i'));
    l.appendChild(wv); l.appendChild(h('span', null, 'Listening'));
    var sub = h('span', 'sub'); sub.innerHTML = EYE; sub.appendChild(h('span', null, 'Seeing screen'));
    r.appendChild(sub); r.appendChild(micButton(true, function () { api.finish(); }));
    bar.appendChild(l); bar.appendChild(r);
    setView('listen', bar); bar.wv = wv; C.wv = wv;
    size(330, 50, 25); setRing(0, { show: true });
  }
  function showThink(label) {
    var bar = h('div', 'bar t'), l = h('span', 'l'), dots = h('span', 'dots');
    for (var i = 0; i < 3; i++) dots.appendChild(h('i'));
    var lbl = h('span', null, label); lbl.id = 'lbl';
    l.appendChild(dots); l.appendChild(lbl); bar.appendChild(l);
    setView('think', bar); size(300, 46, 23);
  }
  function showAnswer() {
    var box = h('div', 'ans'), q = h('div', 'q'), a = h('div', 'a live'), ft = h('div', 'ft');
    var hint = h('span', null, 'Esc to close'), btns = h('span', 'r'), copy = h('button', 'btn', 'Copy'), again = h('button', 'btn p', 'Ask again');
    copy.type = again.type = 'button';
    copy.addEventListener('click', function () { api.copy(a.textContent); copy.textContent = 'Copied'; later(function () { copy.textContent = 'Copy'; }, 1200); });
    again.addEventListener('click', function () { api.begin(); });
    btns.appendChild(copy); btns.appendChild(again);
    ft.appendChild(hint); ft.appendChild(btns);
    box.appendChild(q); box.appendChild(a); box.appendChild(ft);
    setView('answer', box);
    box.q = q; box.a = a; box.copy = copy;
    size(440, 120, 26);
  }
  function fit() {
    var v = C.firstChild; if (!v) return;
    size(440, Math.min(v.offsetHeight, 320), 26);
  }
  function showError(msg) {
    clearTimers();
    var box = h('div', 'ans'), a = h('div', 'a err', msg), ft = h('div', 'ft');
    ft.appendChild(h('span', null, 'Esc to close'));
    var again = h('button', 'btn p', 'Try again'); again.type = 'button'; again.addEventListener('click', function () { api.begin(); });
    ft.appendChild(again); box.appendChild(a); box.appendChild(ft);
    setView('error', box); setRing(0, { show: false }); size(420, 100, 26);
    fit();
  }
  function showKey() {
    stopMic(); clearTimers();
    var box = h('div', 'key'), row = h('div', 'row'), inp = h('input'), save = h('button', 'btn p', 'Save'), msg = h('p', null, 'Stored encrypted on this PC. Get one free at aistudio.google.com.');
    inp.type = 'password'; inp.placeholder = 'Gemini API key'; inp.setAttribute('aria-label', 'Gemini API key'); inp.autocomplete = 'off'; save.type = 'button';
    function submit() {
      api.setKey(inp.value).then(function (res) {
        if (res && res.ok) { msg.textContent = 'Saved. Hold Ctrl + Alt + A to ask.'; later(function () { api.hide(); }, 1100); }
        else msg.textContent = "That doesn't look like a key. Paste the whole thing.";
      });
    }
    save.addEventListener('click', submit);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    row.appendChild(inp); row.appendChild(save);
    box.appendChild(h('h4', null, 'Add your Gemini API key')); box.appendChild(row); box.appendChild(msg);
    setView('key', box); setRing(0, { show: false }); size(440, 138, 24);
    pill.classList.remove('in'); void pill.offsetWidth; pill.classList.add('in');
    setTimeout(function () { inp.focus(); }, 60);
  }


  /* ---------- Act views ---------- */
  var ICON = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 8l8 8M16 8l-8 8"/></svg>',
    warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9.5 17h-19z"/><path d="M12 10v4.5M12 17.4v.1"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5a7 7 0 10-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>'
  };
  var RISK = { send: 'Send this?', buy: 'Pay for this?', delete: 'Delete this?', submit: 'Submit this?', signin: 'Sign in?', close: 'Close this?', other: 'Okay to continue?' };
  function icon(name, cls) { var s = h('span', 'ic ' + (cls || '')); s.innerHTML = ICON[name]; return s; }
  function button(label, primary, fn) { var b = h('button', 'btn' + (primary ? ' p' : ''), label); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function quiet() { stopMic(); clearTimers(); setRing(0, { show: false }); }
  function enter() { if (view === 'idle') { pill.classList.remove('in'); void pill.offsetWidth; pill.classList.add('in'); } }

  function showPlan(m) {
    quiet(); enter();
    var box = h('div', 'ans pl'), q = h('div', 'q', m.question || 'Here is the plan'), ol = h('ol', 'steps');
    m.steps.forEach(function (s) { ol.appendChild(h('li', null, s)); });
    var ft = h('div', 'ft'), r = h('span', 'r');
    r.appendChild(button('Cancel', false, function () { api.hide(); }));
    r.appendChild(button('Do it  ⏎', true, function () { api.actGo(); }));
    ft.appendChild(h('span', null, m.auto ? 'Starting now. Esc cancels' : 'Esc to cancel')); ft.appendChild(r);
    box.appendChild(q); box.appendChild(ol); box.appendChild(ft);
    setView('plan', box); fit();
  }

  function showStep(m) {
    quiet(); enter();
    var box = h('div', 'stp'), row = h('div', 'row'), tx = h('div', 'tx'), segs = h('div', 'segs');
    tx.appendChild(h('b', null, m.label || 'Working')); tx.appendChild(h('span', null, 'Step ' + m.planStep + ' of ' + m.total));
    var stop = h('button', 'mic stop'); stop.type = 'button'; stop.innerHTML = END; stop.setAttribute('aria-label', 'Stop');
    stop.addEventListener('click', function () { api.actStop(); });
    row.appendChild(tx); row.appendChild(stop);
    for (var i = 1; i <= m.total; i++) segs.appendChild(h('i', i < m.planStep ? 'd' : (i === m.planStep ? 'c' : '')));
    box.appendChild(row); box.appendChild(segs);
    setView('step', box); size(420, 62, 24);
  }

  function showConfirm(m) {
    quiet(); enter();
    var box = h('div', 'ans cf'), top = h('div', 'cft');
    top.appendChild(icon('warn', 'warn')); top.appendChild(h('b', null, RISK[m.risk] || RISK.other));
    var body = h('div', 'a', m.detail ? 'I am about to send this. You may not be able to undo it.' : (m.label ? 'I am about to click “' + m.label + '”. You may not be able to undo it.' : 'I am about to do something you may not be able to undo.'));
    var ft = h('div', 'ft'), r = h('span', 'r');
    r.appendChild(button('Don’t', false, function () { api.confirm(false); }));
    r.appendChild(button('Go ahead  ⏎', true, function () { api.confirm(true); }));
    ft.appendChild(h('span', null, 'Esc to stop')); ft.appendChild(r);
    box.appendChild(top); box.appendChild(body);
    if (m.detail) box.appendChild(h('div', 'msg', m.detail));
    box.appendChild(ft);
    setView('confirm', box); fit();
  }

  function showShown(m) {
    quiet(); enter();
    var bar = h('div', 'bar'), l = h('span', 'l');
    l.appendChild(icon('pin', 'pin')); l.appendChild(h('span', null, m.label ? 'Here: ' + m.label : 'Here it is'));
    bar.appendChild(l); bar.appendChild(button('Got it', true, function () { api.hide(); }));
    setView('shown', bar); size(340, 50, 25);
  }

  function showResult(kind, text, ms) {
    quiet(); enter();
    var bar = h('div', 'bar t res ' + kind), l = h('span', 'l');
    l.appendChild(icon(kind === 'done' ? 'check' : 'stop', kind)); l.appendChild(h('span', null, text));
    bar.appendChild(l); setView(kind, bar);
    size(Math.min(496, Math.max(260, 74 + text.length * 7.2)), 54, 27);
  }

  function showFail(m) {
    quiet(); enter();
    var box = h('div', 'ans'), a = h('div', 'a err', m.reason || 'That did not work.'), ft = h('div', 'ft'), r = h('span', 'r');
    ft.appendChild(h('span', null, 'Esc to close'));
    if (m.canShow) r.appendChild(button('Show me instead', false, function () { api.showInstead(); }));
    r.appendChild(button('Try again', true, function () { api.begin(); }));
    ft.appendChild(r); box.appendChild(a); box.appendChild(ft);
    setView('fail', box); fit();
  }

  function showConsent() {
    quiet(); enter();
    var box = h('div', 'ans cs'), top = h('div', 'cft'), ul = h('ul', 'pts');
    top.appendChild(h('b', null, 'Let Ask use your mouse and keyboard?'));
    ['Only when you ask it to do something. It starts right away; turn that off in the tray to approve each plan.', 'It looks at a fresh screenshot before every step.', 'Esc stops it instantly. It never types into password fields.'].forEach(function (t) { ul.appendChild(h('li', null, t)); });
    var ft = h('div', 'ft'), r = h('span', 'r'), msg = h('span', null, 'Turn off any time from the tray.');
    r.appendChild(button('Not now', false, function () { api.consent(false); api.hide(); }));
    r.appendChild(button('Allow  ⏎', true, function () {
      api.consent(true).then(function (res) {
        if (res && res.ok) { msg.textContent = 'Control is on.'; later(function () { api.hide(); }, 900); }
        else showFail({ reason: (res && res.reason) || 'Control could not be turned on.', canShow: false });
      });
    }));
    ft.appendChild(msg); ft.appendChild(r);
    box.appendChild(top); box.appendChild(ul); box.appendChild(ft);
    setView('consent', box); fit();
  }

  /* ---------- microphone ---------- */
  function startMic() {
    return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      var src = ctx.createMediaStreamSource(stream), node = ctx.createScriptProcessor(4096, 1, 1), mute = ctx.createGain();
      mute.gain.value = 0;
      rec = { ctx: ctx, stream: stream, node: node, src: src, chunks: [], samples: 0, rate: ctx.sampleRate };
      node.onaudioprocess = function (e) {
        var d = e.inputBuffer.getChannelData(0), copy = new Float32Array(d);
        rec.chunks.push(copy); rec.samples += copy.length;
        var sum = 0; for (var i = 0; i < copy.length; i += 8) sum += copy[i] * copy[i];
        var rms = Math.sqrt(sum / (copy.length / 8)), wv = C.wv;
        if (view === 'listen' && wv) wv.style.setProperty('--lvl', Math.min(1, rms * 9).toFixed(2));
      };
      src.connect(node); node.connect(mute); mute.connect(ctx.destination);
    });
  }
  function stopMic() {
    if (!rec) return null;
    var r = rec; rec = null;
    try { r.node.disconnect(); r.src.disconnect(); r.stream.getTracks().forEach(function (t) { t.stop(); }); r.ctx.close(); } catch (_) { /* already closed */ }
    return r;
  }

  /* ---------- voice ---------- */
  var speech = { ctx: null, src: null, id: null };
  function stopSpeech() {
    try { if (speech.src) speech.src.stop(); } catch (_) { /* already ended */ }
    speech.src = null; speech.id = null;
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (_) { /* no system voice */ }
  }
  api.onSpeak(function (m) {
    stopSpeech();
    try {
      if (m.pcm) {
        var u8 = new Uint8Array(m.pcm), n = Math.floor(u8.length / 2), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        var ctx = speech.ctx || (speech.ctx = new AudioContext()), buf = ctx.createBuffer(1, n, m.rate || 24000), ch = buf.getChannelData(0);
        for (var i = 0; i < n; i++) ch[i] = dv.getInt16(i * 2, true) / 32768;
        var src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); speech.src = src; speech.id = m.id;
        src.onended = function () { if (speech.src === src) api.speakEnd(m.id); };
        src.start();
      } else if (m.text && window.speechSynthesis) {
        var u = new SpeechSynthesisUtterance(m.text); speech.id = m.id;
        u.onend = function () { if (speech.id === m.id) api.speakEnd(m.id); };
        window.speechSynthesis.speak(u);
      }
    } catch (_) { /* audio is a bonus: never break the flow */ }
  });
  api.onSpeakStop(stopSpeech);

  /* ---------- events from main ---------- */
  api.onReady(function () {
    stopMic();
    if (view === 'idle') { pill.classList.remove('in'); void pill.offsetWidth; pill.classList.add('in'); }
    showReady();
  });

  api.onStart(function () {
    if (view === 'idle') { pill.classList.remove('in'); void pill.offsetWidth; pill.classList.add('in'); }
    showListen();
    startMic().catch(function () {
      showError('Microphone is blocked. In Windows Settings, open Privacy, then Microphone, and allow desktop apps.');
      api.send(null);
    });
  });

  api.onStop(function () {
    var r = stopMic();
    if (!r) { api.send(null); return; }
    if (r.samples / r.rate < 0.4) { showError("Didn't catch that. Hold the key a little longer."); api.send(null); return; }
    var wav = Wav.encodeWav(r.chunks, r.rate, 16000);
    showThink('Hearing you');
    setRing(12, { show: true });
    api.send(wav.buffer);
  });

  api.onProgress(function (p) {
    if (p.stage === 'finding' && view !== 'think') { quiet(); showThink(p.label); }
    var lbl = document.getElementById('lbl');
    if (p.stage === 'hearing') { setRing(12, { show: true }); }
    else if (p.stage === 'reading') { if (lbl) lbl.textContent = p.label; setRing(30, { show: true }); }
    else if (p.stage === 'thinking') {
      if (lbl) lbl.textContent = p.label;
      setRing(38, { show: true });
      later(function () { if (view === 'think') setRing(88, { show: true, slow: true }); }, 450);   // Gemini gives no real progress, so this is a slow crawl
    } else if (p.stage === 'finding') {
      if (lbl) lbl.textContent = p.label;
      setRing(62, { show: true });
      later(function () { if (view === 'think') setRing(90, { show: true, slow: true }); }, 450);
    } else if (p.stage === 'answering') {
      setRing(100, { show: true });
      ring.classList.add('flash');
      later(function () { ring.style.opacity = '0'; ring.classList.remove('flash'); }, 380);
    }
  });

  api.onChunk(function (m) {
    if (m.error) { showError(m.error); return; }
    if (view !== 'answer') showAnswer();
    var box = C.firstChild, p = splitReply(m.text);
    if (p.question) box.q.textContent = p.question;
    var a = box.a; a.textContent = p.answer.replace(/\s+$/, '');
    a.classList.toggle('live', !m.done);
    lastText = a.textContent;
    fit();
    if (m.done) { var q = box.q; if (!q.textContent) q.textContent = 'Answer'; }
  });

  api.onPlan(showPlan); api.onStep(showStep); api.onConfirm(showConfirm); api.onShown(showShown);
  api.onDone(function (m) { showResult('done', m.summary || 'Done', 2800); });
  api.onStopped(function (m) { showResult('stopped', m && m.declined ? 'Okay, I stopped before that.' : 'Stopped. Nothing else will be touched.', 1800); });
  api.onFail(showFail); api.onConsent(showConsent);
  api.onNeedKey(showKey);
  api.onBackdrop(function (url) { glass.style.backgroundImage = 'url("' + url + '")'; });
  api.onReset(function () {
    stopMic(); clearTimers(); view = 'idle'; C.replaceChildren(); glass.style.backgroundImage = '';
    setRing(0, { show: false }); pill.classList.remove('in'); size(230, 46, 23);
  });

  /* ---------- pointer + keyboard ---------- */
  pill.addEventListener('mouseenter', function () { api.mouse(true); });
  pill.addEventListener('mouseleave', function () { api.mouse(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') api.hide(); });

  size(230, 46, 23);
})();
