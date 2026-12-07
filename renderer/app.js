'use strict';
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const C = 220, RO = 210, RI = 122, GAP = 1.6, R_ICON = 150, R_NUM = 188;
  const MAX_GROUPS = 8;
  const REFRACT = true;

  const ICON = {
    frame: 'M22 6H2 M22 18H2 M6 2v20 M18 2v20',
    sticky: 'M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3z M15 3v6h6',
    droplet: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z',
    doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M16 13H8 M16 17H8 M10 9H8',
    heart: 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z',
    branch: 'M6 3v12 M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M18 9a9 9 0 0 1-9 9',
    send: 'M22 2L11 13 M22 2l-7 20-4-9-9-4z',
    wrench: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z',
    globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M2 12h20 M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z',
    star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
    bolt: 'M13 2L3 14h9l-1 8 10-12h-9z',
    folder: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z',
    book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
    code: 'M16 18l6-6-6-6 M8 6l-6 6 6 6',
    chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    image: 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z M9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M21 15l-5-5L5 21',
    home: 'M3 10l9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22V12h6v10',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'
  };
  const ICON_NAMES = Object.keys(ICON);
  // 3D icons (assets/icons3d). Every saved icon name maps to one, so old links.json files keep working.
  const ICON3D = {
    frame: 'design', sticky: 'chat', droplet: 'images', doc: 'docs', heart: 'music', branch: 'code',
    send: 'video', wrench: 'settings', globe: 'web', star: 'ask', bolt: 'terminal', folder: 'files',
    book: 'calendar', code: 'search', chat: 'mail', image: 'images', home: 'web', link: 'links'
  };
  // the icon picker steps through one name per 3D icon, no repeats
  const PICK_NAMES = ICON_NAMES.filter((n, i) => ICON_NAMES.findIndex((m) => ICON3D[m] === ICON3D[n]) === i);
  function pickNext(name) {
    const cur = PICK_NAMES.findIndex((n) => ICON3D[n] === ICON3D[name]);
    return PICK_NAMES[(cur + 1) % PICK_NAMES.length];
  }
  function iconUrl(name) { return '../assets/icons3d/' + (ICON3D[name] || ICON3D.link) + '.svg'; }
  const P_BACK = 'M15 18l-6-6 6-6';
  const P_TRASH = 'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6';

  const $ = (id) => document.getElementById(id);
  const body = document.body;
  const el = {
    desk: $('desk'), sliceLayer: $('sliceLayer'), hubTitle: $('hubTitle'), hubSub: $('hubSub'),
    hubBtn: $('hubBtn'), hubBtnLabel: $('hubBtnLabel'), hubBtnKey: $('hubBtnKey'),
    isHead: $('isHead'), rows: $('rows'), pill: $('pill'), pillS: $('pillS'),
    toast: $('toast'), toastMsg: $('toastMsg'), toastUndo: $('toastUndo'),
    stage: $('stage')
  };

  // data = the whole links.json; cfg.groups always points at the active project's groups,
  // so the wheel/island code below works on one project at a time.
  let data = { shortcut: '', projects: [{ id: 'p1', label: 'Project 1', icon: 'frame', tint: 'blue', groups: [] }] };
  let pi = 0;               // active project
  const cfg = {
    get groups() { return data.projects[pi].groups; },
    set groups(v) { data.projects[pi].groups = v; }
  };
  let view = 'wheel';       // 'wheel' | 'picker'
  let psel = 0;             // highlighted folder in the picker
  let pickerFromWheel = false;
  let lastGroupId = '';
  let sel = 0;            // highlighted slice
  let active = -1;        // open group index (island)
  let rowIdx = 0;
  let editing = false;
  let isOpen = false;
  let busy = false;       // link launched, waiting for pill to finish
  let saveTimer = null, toastTimer = null, undoFn = null;

  // ---------- helpers ----------
  const isFiles = (g) => !!g && g.kind === 'files';
  function countLabel(g) {
    if (isFiles(g)) return g.files.length + (g.files.length === 1 ? ' file' : ' files');
    return g.links.length + (g.links.length === 1 ? ' link' : ' links');
  }
  function dirOf(p) {
    const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
    return i > 0 ? p.slice(0, i) : p;
  }
  function svgEl(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function iconSvg(name, size, cls) {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: size, height: size });
    if (cls) s.setAttribute('class', cls);
    s.appendChild(svgEl('path', { d: ICON[name] || ICON.link }));
    return s;
  }
  function icon3dImg(name, w, hgt) {
    const im = document.createElement('img');
    im.src = iconUrl(name); im.alt = ''; im.width = w; im.height = hgt; im.draggable = false;
    im.className = 'ic3img';
    return im;
  }
  function pathSvg(d, size) {
    const s = svgEl('svg', { viewBox: '0 0 24 24', width: size, height: size });
    s.appendChild(svgEl('path', { d }));
    return s;
  }
  function h(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function host(u) {
    try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return u || 'no url'; }
  }
  function normUrl(u) {
    u = (u || '').trim();
    if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    return u;
  }
  function okUrl(u) {
    try { const p = new URL(u).protocol; return p === 'https:' || p === 'http:'; } catch (_) { return false; }
  }
  const step = () => 360 / Math.max(cfg.groups.length, 3);
  const rad = (d) => d * Math.PI / 180;
  const pt = (r, a) => [C + r * Math.sin(rad(a)), C - r * Math.cos(rad(a))];

  function slicePath(i) {
    const st = step();
    const a0 = i * st - st / 2 + GAP / 2, a1 = i * st + st / 2 - GAP / 2;
    const [x0, y0] = pt(RO, a0), [x1, y1] = pt(RO, a1), [x2, y2] = pt(RI, a1), [x3, y3] = pt(RI, a0);
    const large = (a1 - a0) > 180 ? 1 : 0;
    return `M${x0} ${y0} A${RO} ${RO} 0 ${large} 1 ${x1} ${y1} L${x2} ${y2} A${RI} ${RI} 0 ${large} 0 ${x3} ${y3}Z`;
  }

  // ---------- save ----------
  function queueSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => window.launcher.saveLinks(data), 300);
  }
  function flushSave() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; window.launcher.saveLinks(data); }
  }

  // ---------- toast ----------
  function toast(msg, undo, ms) {
    el.toastMsg.textContent = msg;
    undoFn = undo || null;
    el.toastUndo.hidden = !undo;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms || 3200);
  }
  el.toastUndo.addEventListener('click', () => {
    if (undoFn) undoFn();
    undoFn = null;
    el.toast.classList.remove('show');
  });

  // ---------- wheel render ----------
  function renderWheel() {
    el.sliceLayer.textContent = '';
    const st = step();
    cfg.groups.forEach((g, i) => {
      const mid = i * st;
      const grp = svgEl('g', { class: 'slice', 'data-i': i });
      grp.style.setProperty('--dx', Math.sin(rad(mid)).toFixed(3));
      grp.style.setProperty('--dy', (-Math.cos(rad(mid))).toFixed(3));
      grp.appendChild(svgEl('path', { class: 'sh', d: slicePath(i) }));
      const [ix, iy] = pt(R_ICON, mid);
      grp.appendChild(svgEl('image', { class: 'ic3', href: iconUrl(g.icon), x: (ix - 28).toFixed(1), y: (iy - 23).toFixed(1), width: 56, height: 46 }));
      const [nx, ny] = pt(R_NUM, mid);
      const t = svgEl('text', { x: nx, y: ny });
      t.textContent = String(i + 1);
      grp.appendChild(t);
      el.sliceLayer.appendChild(grp);
    });
    if (sel >= cfg.groups.length) sel = Math.max(0, cfg.groups.length - 1);
    paintSel();
  }
  function paintSel() {
    el.sliceLayer.querySelectorAll('.slice').forEach((s, i) => {
      s.classList.toggle('on', i === sel && !editing && active < 0);
      s.classList.toggle('sel', i === active);
    });
    updateHub();
  }
  function updateHub() {
    const n = cfg.groups.length;
    const idx = active >= 0 ? active : sel;
    const g = cfg.groups[idx];
    if (!n) {
      el.hubTitle.textContent = data.projects[pi].label;
      el.hubSub.textContent = 'Press E to add a group';
    } else if (editing && active < 0) {
      el.hubTitle.textContent = 'Editing';
      el.hubSub.textContent = 'Drag slices to reorder';
    } else if (g) {
      el.hubTitle.textContent = g.label;
      el.hubSub.textContent = countLabel(g);
    }
    el.hubBtnLabel.textContent = editing ? 'Done' : 'Edit';
  }

  // ---------- island render ----------
  function renderIsland() {
    const g = cfg.groups[active];
    el.isHead.textContent = '';
    el.rows.textContent = '';
    if (!g) return;

    const back = h('button', 'circ');
    back.type = 'button';
    back.setAttribute('aria-label', 'Back');
    back.appendChild(pathSvg(P_BACK, 22));
    back.addEventListener('click', goBack);
    el.isHead.appendChild(back);

    const ttl = h('div', 'ttl');
    if (editing) {
      const inp = h('input', 'in nm');
      inp.value = g.label; inp.maxLength = 24; inp.spellcheck = false;
      inp.addEventListener('input', () => { g.label = inp.value; updateHub(); queueSave(); });
      ttl.appendChild(inp);
    } else {
      ttl.appendChild(h('h2', '', g.label));
    }
    ttl.appendChild(h('div', 'sub', countLabel(g)));
    el.isHead.appendChild(ttl);

    if (editing) {
      const ib = h('button', 'circ');
      ib.type = 'button'; ib.title = 'Change icon';
      ib.appendChild(icon3dImg(g.icon, 28, 23));
      ib.addEventListener('click', () => {
        g.icon = pickNext(g.icon);
        queueSave(); renderWheel(); renderIsland();
      });
      el.isHead.appendChild(ib);
      const tb = h('button', 'circ');
      tb.type = 'button'; tb.title = 'Delete group';
      tb.appendChild(pathSvg(P_TRASH, 20));
      tb.addEventListener('click', deleteGroup);
      el.isHead.appendChild(tb);
    }

    body.classList.toggle('files-group', isFiles(g));
    $('btnAddLink').textContent = isFiles(g) ? '+ Add files' : '+ Add link';
    if (isFiles(g)) { renderFiles(g); return; }
    if (!g.links.length) {
      el.rows.appendChild(h('div', 'empty', editing ? 'No links here yet. Tap + Add link.' : 'Empty group. Press E to add links.'));
      return;
    }
    g.links.forEach((l, i) => el.rows.appendChild(editing ? editRow(l, i) : viewRow(g, l, i)));
    paintRow();
  }

  function renderFiles(g) {
    if (!g.files.length) {
      el.rows.appendChild(h('div', 'empty', 'Drop files here from Explorer, then drag them out into any app.'));
      return;
    }
    g.files.forEach((f, i) => el.rows.appendChild(editing ? fileEditRow(g, f, i) : fileRow(g, f, i)));
    window.launcher.checkFiles(g.files.map((f) => f.path)).then((ok) => {
      Array.from(el.rows.querySelectorAll('.row.file')).forEach((r, i) => r.classList.toggle('missing', ok[i] === false));
    });
  }
  function fileRow(g, f, i) {
    const r = h('div', 'row file enter');
    r.style.setProperty('--i', i);
    r.draggable = true;
    const tile = h('div', 'tile'); tile.appendChild(iconSvg('doc', 18)); r.appendChild(tile);
    const t = h('div', 'txt'); t.appendChild(h('b', '', f.name)); t.appendChild(h('small', '', dirOf(f.path))); r.appendChild(t);
    const gr = h('div', 'grab');
    const gs = svgEl('svg', { viewBox: '0 0 24 24', width: 18, height: 18 });
    gs.appendChild(svgEl('path', { d: 'M5 9l-3 3 3 3 M9 5l3-3 3 3 M15 19l-3 3-3-3 M19 9l3 3-3 3 M2 12h20 M12 2v20' }));
    gr.appendChild(gs); r.appendChild(gr);
    r.addEventListener('dragstart', (e) => { e.preventDefault(); window.launcher.dragFile(f.path); });
    return r;
  }
  function fileEditRow(g, f, i) {
    const r = h('div', 'row file enter');
    r.style.setProperty('--i', i);
    r.dataset.i = i;
    const tile = h('div', 'tile'); tile.appendChild(iconSvg('doc', 18)); r.appendChild(tile);
    const t = h('div', 'txt');
    const lb = h('input', 'in lb'); lb.value = f.name; lb.maxLength = 120; lb.spellcheck = false;
    lb.addEventListener('input', () => { f.name = lb.value; queueSave(); });
    t.appendChild(lb); t.appendChild(h('small', '', dirOf(f.path)));
    r.appendChild(t);
    const tr = h('button', 'trash');
    tr.type = 'button'; tr.setAttribute('aria-label', 'Remove file');
    tr.appendChild(pathSvg(P_TRASH, 18));
    tr.addEventListener('click', () => {
      const snap = snapshot(), gi = active;
      g.files.splice(i, 1);
      queueSave(); renderIsland(); renderWheel();
      toast('File removed from shelf', () => restore(snap, gi));
    });
    r.appendChild(tr);
    return r;
  }

  async function addFileEntries(list, p) {
    if (!list || !list.length) return;
    if (p == null || p < 0 || p >= data.projects.length) p = pi;
    const proj = data.projects[p], groups = proj.groups;
    const here = p === pi;
    let gi = here && active >= 0 && isFiles(groups[active]) ? active : groups.findIndex(isFiles);
    if (gi < 0) {
      if (groups.length >= MAX_GROUPS) { toast('No room for a Files group in ' + proj.label + '. Delete a group first.'); return; }
      groups.push({ id: 'files' + Date.now().toString(36), label: 'Files', icon: 'folder', kind: 'files', links: [], files: [] });
      gi = groups.length - 1;
    }
    const g = groups[gi];
    let added = 0;
    list.forEach((f) => {
      if (g.files.length < 60 && !g.files.some((x) => x.path === f.path)) { g.files.push(f); added++; }
    });
    queueSave();
    if (view === 'picker') renderPicker(false);
    else if (here) { renderWheel(); pickGroup(gi); }
    toast(added ? 'Added ' + added + (added === 1 ? ' file' : ' files') + ' to ' + proj.label : 'Already on the shelf');
  }
  async function pickFiles() {
    const paths = await window.launcher.pickFiles();
    addFileEntries(await window.launcher.resolveFiles(paths));
  }
  function addFilesGroup() {
    if (cfg.groups.some(isFiles)) { pickGroup(cfg.groups.findIndex(isFiles)); return; }
    if (cfg.groups.length >= MAX_GROUPS) { toast('Max 8 groups'); return; }
    cfg.groups.push({ id: 'files' + Date.now().toString(36), label: 'Files', icon: 'folder', kind: 'files', links: [], files: [] });
    queueSave(); renderWheel();
    pickGroup(cfg.groups.length - 1);
  }

  // drop files in from Explorer: onto a folder in the picker, or anywhere on the open wheel
  let dropDepth = 0;
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  const folderAt = (e) => (e.target && e.target.closest ? e.target.closest('.proj') : null);
  function dropTarget(e) {
    if (view === 'picker') { const t = folderAt(e); return t ? Number(t.dataset.i) : psel; }
    return pi;
  }
  function clearDrop() { document.querySelectorAll('.proj.drop').forEach((x) => x.classList.remove('drop')); }
  function paintDrop(e) {
    if (view === 'picker') {
      clearDrop();
      const t = folderAt(e);
      if (t) { t.classList.add('drop'); psel = Number(t.dataset.i); paintPicker(); }
    } else {
      $('dropT').textContent = 'Drop to add to ' + data.projects[pi].label + ' \u00b7 Files';
    }
  }
  window.addEventListener('dragenter', (e) => { if (isOpen && hasFiles(e)) { dropDepth++; body.classList.add('dropping'); paintDrop(e); } });
  window.addEventListener('dragleave', (e) => { if (hasFiles(e)) { dropDepth = Math.max(0, dropDepth - 1); if (!dropDepth) { body.classList.remove('dropping'); clearDrop(); } } });
  window.addEventListener('dragover', (e) => { if (isOpen && hasFiles(e)) { e.preventDefault(); if (view === 'picker') paintDrop(e); } });
  window.addEventListener('drop', async (e) => {
    if (!isOpen || !hasFiles(e)) return;
    e.preventDefault();
    const idx = dropTarget(e);
    dropDepth = 0; body.classList.remove('dropping'); clearDrop();
    const paths = Array.from(e.dataTransfer.files).map((f) => window.launcher.pathForFile(f)).filter(Boolean);
    addFileEntries(await window.launcher.resolveFiles(paths), idx);
  });

  function viewRow(g, l, i) {
    const r = h('div', 'row enter');
    r.style.setProperty('--i', i);
    r.dataset.i = i;
    r.appendChild(h('kbd', 'key', i < 9 ? String(i + 1) : ''));
    const tile = h('div', 'tile');
    tile.appendChild(icon3dImg(g.icon, 28, 23));
    r.appendChild(tile);
    const t = h('div', 'txt');
    t.appendChild(h('b', '', l.label || 'Untitled'));
    t.appendChild(h('small', '', host(l.url)));
    r.appendChild(t);
    r.appendChild(iconSvg('link', 16, 'ext')).setAttribute('style', 'display:none');
    r.addEventListener('pointerenter', () => { rowIdx = i; paintRow(); });
    r.addEventListener('click', () => openLink(i));
    return r;
  }

  function editRow(l, i) {
    const r = h('div', 'row enter');
    r.style.setProperty('--i', i);
    r.dataset.i = i;
    const grip = h('div', 'grip');
    const gs = svgEl('svg', { viewBox: '0 0 24 24', width: 24, height: 24 });
    [[9, 7], [15, 7], [9, 12], [15, 12], [9, 17], [15, 17]].forEach(([x, y]) => gs.appendChild(svgEl('circle', { cx: x, cy: y, r: 1.6 })));
    grip.appendChild(gs);
    grip.addEventListener('pointerdown', (e) => startRowDrag(e, r));
    r.appendChild(grip);

    const t = h('div', 'txt');
    const lb = h('input', 'in lb'); lb.value = l.label; lb.maxLength = 80; lb.placeholder = 'Label'; lb.spellcheck = false;
    const ur = h('input', 'in ur'); ur.value = l.url; ur.placeholder = 'https://'; ur.spellcheck = false;
    lb.addEventListener('input', () => { l.label = lb.value; queueSave(); });
    ur.addEventListener('input', () => { l.url = ur.value; ur.classList.toggle('bad', !!ur.value && !okUrl(normUrl(ur.value))); queueSave(); });
    ur.addEventListener('blur', () => {
      const n = normUrl(ur.value);
      if (n !== ur.value) { ur.value = n; l.url = n; queueSave(); }
      ur.classList.toggle('bad', !!n && !okUrl(n));
    });
    t.appendChild(lb); t.appendChild(ur);
    r.appendChild(t);

    const tr = h('button', 'trash');
    tr.type = 'button'; tr.setAttribute('aria-label', 'Delete link');
    tr.appendChild(pathSvg(P_TRASH, 18));
    tr.addEventListener('click', () => deleteLink(Number(r.dataset.i)));
    r.appendChild(tr);
    return r;
  }

  function paintRow() {
    el.rows.querySelectorAll('.row').forEach((r, i) => r.classList.toggle('act', !editing && i === rowIdx));
  }

  // ---------- navigation ----------
  function pickGroup(i) {
    if (i < 0 || i >= cfg.groups.length) return;
    sel = i; active = i; rowIdx = 0;
    window.launcher.setLast(cfg.groups[i].id);
    renderIsland();
    body.classList.add('island-open');
    paintSel();
  }
  function goBack() {
    if (active < 0) return;
    active = -1;
    body.classList.remove('island-open');
    paintSel();
  }

  // ---------- edit operations ----------
  function setEditing(on) {
    editing = on;
    body.classList.toggle('editing', on);
    if (!on) flushSave();
    renderSwitcher();
    renderWheel();
    if (active >= 0) renderIsland();
    updateHub();
  }
  function snapshot() { return JSON.stringify(cfg.groups); }
  function restore(snap, gi) {
    cfg.groups = JSON.parse(snap);
    queueSave();
    sel = Math.min(sel, Math.max(0, cfg.groups.length - 1));
    active = gi != null && gi < cfg.groups.length ? gi : -1;
    if (active < 0) body.classList.remove('island-open');
    renderWheel();
    if (active >= 0) renderIsland();
  }
  function deleteLink(i) {
    const g = cfg.groups[active]; if (!g) return;
    const snap = snapshot(), gi = active;
    g.links.splice(i, 1);
    queueSave(); renderIsland();
    toast('Link deleted', () => restore(snap, gi));
  }
  function deleteGroup() {
    const g = cfg.groups[active]; if (!g) return;
    const snap = snapshot(), gi = active;
    cfg.groups.splice(active, 1);
    active = -1; body.classList.remove('island-open');
    queueSave(); renderWheel();
    toast('Group deleted', () => restore(snap, gi));
  }
  function addLink() {
    const g = cfg.groups[active]; if (!g) return;
    if (isFiles(g)) { pickFiles(); return; }
    if (g.links.length >= 60) { toast('Max 60 links per group'); return; }
    g.links.push({ label: '', url: '' });
    queueSave(); renderIsland();
    const rs = el.rows.querySelectorAll('.row');
    const last = rs[rs.length - 1];
    if (last) { last.scrollIntoView({ block: 'nearest' }); const i = last.querySelector('.lb'); if (i) i.focus(); }
  }
  function addGroup() {
    if (cfg.groups.length >= MAX_GROUPS) { toast('Max 8 groups'); return; }
    cfg.groups.push({ id: 'g' + Date.now().toString(36), label: 'New group', icon: 'star', links: [] });
    queueSave(); renderWheel();
    pickGroup(cfg.groups.length - 1);
  }

  // ---------- drag: rows ----------
  function startRowDrag(e, row) {
    e.preventDefault();
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    row.classList.add('lift');
    const move = (ev) => {
      const siblings = Array.from(el.rows.querySelectorAll('.row')).filter((r) => r !== row);
      let before = null;
      for (const s of siblings) {
        const b = s.getBoundingClientRect();
        if (ev.clientY < b.top + b.height / 2) { before = s; break; }
      }
      if (before !== row.nextSibling) el.rows.insertBefore(row, before);
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      row.classList.remove('lift');
      const g = cfg.groups[active];
      const order = Array.from(el.rows.querySelectorAll('.row')).map((r) => Number(r.dataset.i));
      g.links = order.map((i) => g.links[i]);
      queueSave();
      renderIsland();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  }

  // ---------- drag: slices ----------
  function sliceAt(ev) {
    const r = $('wheel').getBoundingClientRect();
    const k = r.width / 440;
    const dx = (ev.clientX - (r.left + r.width / 2)) / k, dy = (ev.clientY - (r.top + r.height / 2)) / k;
    const a = ((Math.atan2(dx, -dy) * 180 / Math.PI) + 360) % 360;
    const st = step();
    const idx = Math.floor(((a + st / 2) % 360) / st);
    return idx < cfg.groups.length ? idx : -1;
  }
  el.sliceLayer.addEventListener('pointerdown', (e) => {
    const s = e.target.closest('.slice');
    if (!s || !editing) return;
    const from = Number(s.dataset.i);
    const sx = e.clientX, sy = e.clientY;
    let dragging = false, to = from;
    const move = (ev) => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
        dragging = true; s.classList.add('lift'); el.sliceLayer.appendChild(s);
      }
      if (dragging) {
        const t = sliceAt(ev);
        if (t >= 0) { to = t; el.hubSub.textContent = 'Drop on slot ' + (t + 1); }
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (dragging && to !== from) {
        const [g] = cfg.groups.splice(from, 1);
        cfg.groups.splice(to, 0, g);
        sel = to; active = -1; body.classList.remove('island-open');
        queueSave();
        renderWheel();
      } else if (dragging) {
        renderWheel();
      } else {
        pickGroup(from);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });

  // ---------- wheel hover / click (view mode) ----------
  el.sliceLayer.addEventListener('pointerover', (e) => {
    if (editing || active >= 0) return;
    const s = e.target.closest('.slice');
    if (s) { sel = Number(s.dataset.i); paintSel(); }
  });
  el.sliceLayer.addEventListener('click', (e) => {
    if (editing) return;
    const s = e.target.closest('.slice');
    if (s) pickGroup(Number(s.dataset.i));
  });

  // ---------- launching a link ----------
  function openLink(i) {
    const g = cfg.groups[active]; if (!g || busy) return;
    const l = g.links[i]; if (!l) return;
    const url = normUrl(l.url);
    if (!okUrl(url)) { toast('That link has no valid URL. Press E to fix it.'); return; }
    busy = true;
    const row = el.rows.children[i];
    if (row) row.classList.add('press');
    window.launcher.launching();
    window.launcher.openUrl(url);          // fires on the first frame
    el.pillS.textContent = host(url);
    body.classList.add('closing');
    el.pill.classList.add('show');
    setTimeout(() => { body.classList.remove('open', 'closing', 'island-open'); }, 140);
    setTimeout(() => {
      el.pill.classList.remove('show');
      setTimeout(() => { busy = false; resetView(); window.launcher.hide(); }, 230);
    }, 1250);
  }

  // ---------- projects: switcher + 3D folder picker ----------
  const lastGroupIndex = () => Math.max(0, cfg.groups.findIndex((g) => g.id === lastGroupId));
  const groupsLabel = (p) => p.groups.length + (p.groups.length === 1 ? ' group' : ' groups');

  function renderSwitcher() {
    const box = $('projChips');
    box.textContent = '';
    data.projects.forEach((p, i) => {
      const b = h('div', 'pchip' + (i === pi ? ' on' : ''));
      b.setAttribute('role', 'button');
      b.setAttribute('aria-label', p.label);
      const ic = iconSvg(p.icon, 16);
      b.appendChild(ic);
      if (editing && i === pi) {
        const inp = h('input', 'in');
        inp.value = p.label; inp.maxLength = 24; inp.spellcheck = false; inp.placeholder = 'Project';
        inp.addEventListener('input', () => { p.label = inp.value; updateHub(); queueSave(); });
        inp.addEventListener('blur', () => {
          if (!p.label.trim()) { p.label = 'Project ' + (i + 1); inp.value = p.label; updateHub(); queueSave(); }
        });
        inp.addEventListener('click', (e) => e.stopPropagation());
        b.appendChild(inp);
        ic.addEventListener('click', (e) => {
          e.stopPropagation();
          p.icon = ICON_NAMES[(ICON_NAMES.indexOf(p.icon) + 1) % ICON_NAMES.length];
          queueSave(); renderSwitcher();
        });
      } else {
        b.appendChild(document.createTextNode(p.label));
      }
      b.addEventListener('click', () => switchProject(i));
      box.appendChild(b);
    });
  }

  function renderPicker(animate) {
    const row = $('projRow');
    row.textContent = '';
    data.projects.forEach((p, i) => {
      const b = h('button', 'proj t-' + (p.tint || 'blue') + (animate === false ? '' : ' enter'));
      b.type = 'button';
      b.dataset.i = i;
      b.style.left = (i * 280) + 'px';
      b.style.setProperty('--n', i);
      b.setAttribute('aria-label', p.label);
      b.appendChild(h('span', 'pj-tab'));
      b.appendChild(h('span', 'pj-back'));
      p.groups.slice(0, 4).forEach((g, k) => {
        const c = h('span', 'pj-card');
        c.style.setProperty('--k', k);
        c.appendChild(h('b', '', g.label));
        c.appendChild(h('u'));
        c.appendChild(h('u'));
        b.appendChild(c);
      });
      const f = h('span', 'pj-flap');
      f.appendChild(iconSvg(p.icon, 34));
      f.appendChild(h('b', '', p.label));
      f.appendChild(h('small', '', groupsLabel(p)));
      b.appendChild(f);
      b.appendChild(h('kbd', 'pj-key', String(i + 1)));
      b.appendChild(h('span', 'pj-drop', 'Drop to add to ' + p.label + ' \u00b7 Files'));
      b.addEventListener('pointerenter', () => { psel = i; paintPicker(); });
      b.addEventListener('click', () => chooseProject(i));
      row.appendChild(b);
    });
    paintPicker();
  }
  function paintPicker() {
    $('projRow').querySelectorAll('.proj').forEach((b, i) => b.classList.toggle('sel', i === psel));
  }

  function enterPicker(fromWheel) {
    if (view === 'picker') return;
    if (editing) setEditing(false); else flushSave();
    pickerFromWheel = !!fromWheel;
    view = 'picker'; active = -1;
    body.classList.remove('island-open');
    body.classList.add('picker');
    psel = pi;
    renderPicker();
  }
  function leavePicker() {
    if (view !== 'picker') return;
    view = 'wheel';
    body.classList.remove('picker');
    body.classList.add('opening');
    renderSwitcher(); renderWheel();
    setTimeout(() => body.classList.remove('opening'), 240);
  }
  // folder flap opens, the others slide away, then the wheel grows out of it
  function chooseProject(i) {
    if (view !== 'picker' || busy || i < 0 || i >= data.projects.length) return;
    $('projRow').querySelectorAll('.proj').forEach((b, k) => b.classList.add(k === i ? 'opening' : 'away'));
    busy = true;
    setTimeout(() => {
      busy = false;
      if (!isOpen) return;
      pi = i; active = -1;
      sel = lastGroupIndex();
      window.launcher.setProject(data.projects[pi].id);
      view = 'wheel';
      body.classList.remove('picker');
      body.classList.add('from-folder', 'opening');
      renderSwitcher(); renderWheel();
      setTimeout(() => body.classList.remove('opening', 'from-folder'), 270);
    }, 130);
  }
  function switchProject(i) {
    if (view !== 'wheel' || busy || i === pi || i < 0 || i >= data.projects.length) return;
    pi = i; active = -1;
    body.classList.remove('island-open');
    sel = lastGroupIndex();
    window.launcher.setProject(data.projects[pi].id);
    renderSwitcher(); renderWheel();
    body.classList.add('opening');
    setTimeout(() => body.classList.remove('opening'), 240);
  }

  // ---------- open / close ----------
  function fit() {
    const s = Math.min(1, window.innerHeight / 640, window.innerWidth / 900);
    document.documentElement.style.setProperty('--s', String(s));
  }
  function resetView() {
    isOpen = false;
    active = -1; editing = false; view = 'wheel'; pickerFromWheel = false;
    body.classList.remove('open', 'closing', 'opening', 'island-open', 'editing', 'files-group', 'dropping', 'dragging', 'picker', 'from-folder');
    el.desk.classList.remove('ready');
    el.desk.style.backgroundImage = '';
  }
  function show(info) {
    if (busy) return;
    resetView();
    applyTheme(info.theme);
    fit();
    lastGroupId = info.lastGroup || '';
    const lp = data.projects.findIndex((p) => p.id === info.lastProject);
    pi = lp >= 0 ? lp : 0;
    sel = lastGroupIndex();
    renderSwitcher();
    renderWheel();
    isOpen = true;
    body.classList.add('open', 'opening');
    setTimeout(() => body.classList.remove('opening'), 240);
    // first run, or "open on project folders" in the tray: start at the folders
    if (info.openTo === 'projects' || lp < 0) enterPicker(false);
  }
  function closeAnimated() {
    if (!isOpen || busy) return;
    flushSave();
    body.classList.add('closing');
    setTimeout(() => { resetView(); window.launcher.hide(); }, 130);
  }

  function applyTheme(t) { body.dataset.theme = t === 'dark' ? 'dark' : 'light'; }
  function toggleTheme() {
    const next = body.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    window.launcher.setTheme(next);
  }

  // ---------- buttons ----------
  el.hubBtn.addEventListener('click', () => setEditing(!editing));
  $('btnAddLink').addEventListener('click', addLink);
  $('btnPickFiles').addEventListener('click', pickFiles);
  $('btnAll').addEventListener('click', () => enterPicker(true));
  $('btnAddGroup').addEventListener('click', addGroup);
  $('btnAddFiles').addEventListener('click', addFilesGroup);
  $('btnTheme').addEventListener('click', toggleTheme);
  $('btnJson').addEventListener('click', () => { flushSave(); window.launcher.openConfig(); });
  $('scrim').addEventListener('click', closeAnimated);
  $('root').addEventListener('mousedown', (e) => {
    if (e.target === $('root') || e.target === el.stage) closeAnimated();
  });

  // ---------- keyboard ----------
  window.addEventListener('keydown', (e) => {
    if (!isOpen || busy) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input') {
      if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
      return;
    }
    if (view === 'picker') {
      const np = data.projects.length, key = e.key;
      if (key === 'Escape') { e.preventDefault(); if (pickerFromWheel) leavePicker(); else closeAnimated(); return; }
      if (key === 't' || key === 'T') { e.preventDefault(); toggleTheme(); return; }
      if (/^[1-3]$/.test(key)) { e.preventDefault(); chooseProject(Number(key) - 1); return; }
      if (key === 'ArrowRight' || key === 'ArrowDown' || (key === 'Tab' && !e.shiftKey)) { e.preventDefault(); psel = (psel + 1) % np; paintPicker(); }
      else if (key === 'ArrowLeft' || key === 'ArrowUp' || (key === 'Tab' && e.shiftKey)) { e.preventDefault(); psel = (psel - 1 + np) % np; paintPicker(); }
      else if (key === 'Enter') { e.preventDefault(); chooseProject(psel); }
      return;
    }
    const n = cfg.groups.length;
    const g = cfg.groups[active];
    const k = e.key;
    if (k === 'Tab') { e.preventDefault(); const np = data.projects.length; switchProject((pi + (e.shiftKey ? -1 : 1) + np) % np); return; }
    if (k === 'p' || k === 'P') { e.preventDefault(); enterPicker(true); return; }
    if (k === 'Escape') {
      e.preventDefault();
      if (editing) setEditing(false);
      else if (active >= 0) goBack();
      else closeAnimated();
      return;
    }
    if (k === 'e' || k === 'E') { e.preventDefault(); setEditing(!editing); return; }
    if (k === 't' || k === 'T') { e.preventDefault(); toggleTheme(); return; }
    if (active < 0) {
      if (/^[1-8]$/.test(k)) { pickGroup(Number(k) - 1); return; }
      if (!n) return;
      if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % n; paintSel(); }
      else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + n) % n; paintSel(); }
      else if (k === 'Enter') { e.preventDefault(); pickGroup(sel); }
    } else if (g) {
      const m = g.links.length;
      if (k === 'Backspace' || k === 'ArrowLeft') { e.preventDefault(); goBack(); return; }
      if (editing || isFiles(g)) return;
      if (/^[1-9]$/.test(k)) { openLink(Number(k) - 1); return; }
      if (!m) return;
      if (k === 'ArrowDown') { e.preventDefault(); rowIdx = (rowIdx + 1) % m; paintRow(); scrollRow(); }
      else if (k === 'ArrowUp') { e.preventDefault(); rowIdx = (rowIdx - 1 + m) % m; paintRow(); scrollRow(); }
      else if (k === 'Enter') { e.preventDefault(); openLink(rowIdx); }
    }
  });
  function scrollRow() { const r = el.rows.children[rowIdx]; if (r) r.scrollIntoView({ block: 'nearest' }); }

  // ---------- liquid refraction (progressive; falls back to plain blur) ----------
  function makeMap(w, hh, r, bevel) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = hh;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(w, hh);
    const d = img.data;
    for (let y = 0; y < hh; y++) {
      for (let x = 0; x < w; x++) {
        const px = x + .5 - w / 2, py = y + .5 - hh / 2;
        const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (hh / 2 - r);
        const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
        const out = Math.hypot(ox, oy);
        const sd = out + Math.min(Math.max(qx, qy), 0) - r;
        const depth = -sd;
        let R = 128, G = 128;
        if (depth >= 0 && depth < bevel) {
          const mag = Math.pow(1 - depth / bevel, 2.4);
          let nx, ny;
          if (out > 0) { nx = Math.sign(px) * ox / out; ny = Math.sign(py) * oy / out; }
          else if (qx > qy) { nx = Math.sign(px); ny = 0; }
          else { nx = 0; ny = Math.sign(py); }
          R = 128 + (-nx) * mag * 127;
          G = 128 + (-ny) * mag * 127;
        }
        const o = (y * w + x) * 4;
        d[o] = R; d[o + 1] = G; d[o + 2] = 128; d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv.toDataURL('image/png');
  }
  function addRefraction(node, id, w, hh, r, bevel, scale) {
    const f = svgEl('filter', { id, filterUnits: 'userSpaceOnUse', x: 0, y: 0, width: w, height: hh, 'color-interpolation-filters': 'sRGB' });
    const im = svgEl('feImage', { x: 0, y: 0, width: w, height: hh, preserveAspectRatio: 'none', result: 'm' });
    im.setAttribute('href', makeMap(w, hh, r, bevel));
    f.appendChild(im);
    const chans = [['R', scale, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0 1'],
                   ['G', scale * .82, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 0 1'],
                   ['B', scale * .64, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 0 1']];
    chans.forEach(([c, sc, m]) => {
      f.appendChild(svgEl('feDisplacementMap', { in: 'SourceGraphic', in2: 'm', scale: sc, xChannelSelector: 'R', yChannelSelector: 'G', result: 'd' + c }));
      f.appendChild(svgEl('feColorMatrix', { in: 'd' + c, type: 'matrix', values: m, result: 'c' + c }));
    });
    f.appendChild(svgEl('feBlend', { in: 'cR', in2: 'cG', mode: 'screen', result: 'rg' }));
    f.appendChild(svgEl('feBlend', { in: 'rg', in2: 'cB', mode: 'screen', result: 'rgb' }));
    f.appendChild(svgEl('feGaussianBlur', { in: 'rgb', stdDeviation: 5 }));
    $('fdefs').appendChild(f);
    const v = `url(#${id}) saturate(190%)`;
    node.style.webkitBackdropFilter = v;
    node.style.backdropFilter = v;
  }
  function initRefraction() {
    if (!REFRACT) return;
    try {
      addRefraction($('disc'), 'rf-disc', 440, 440, 220, 46, 36);
      addRefraction($('hub'), 'rf-hub', 196, 196, 98, 34, 26);
      addRefraction($('island'), 'rf-island', 340, 436, 32, 40, 30);
    } catch (_) { /* keep the plain blur */ }
  }

  // ---------- main -> renderer events ----------
  const L = window.launcher;
  L.on('launcher:show', show);
  L.on('launcher:close', closeAnimated);
  L.on('theme:changed', applyTheme);
  L.on('desk', (url) => {
    if (!isOpen) return;
    el.desk.style.backgroundImage = `url("${url}")`;
    requestAnimationFrame(() => el.desk.classList.add('ready'));
  });
  L.on('links:changed', (next) => {
    data = next;
    pi = Math.min(pi, data.projects.length - 1);
    if (active >= cfg.groups.length) { active = -1; body.classList.remove('island-open'); }
    renderSwitcher();
    if (view === 'picker') renderPicker(false);
    renderWheel();
    if (active >= 0 && !(document.activeElement && document.activeElement.tagName === 'INPUT')) renderIsland();
    if (isOpen) toast('links.json reloaded');
  });
  L.on('drag:state', (on) => body.classList.toggle('dragging', !!on));
  L.on('links:error', (msg) => toast(String(msg).slice(0, 120), null, 6000));
  window.addEventListener('resize', fit);

  L.getState().then((s) => {
    data = s.cfg;
    lastGroupId = s.lastGroup || '';
    const lp = data.projects.findIndex((p) => p.id === s.lastProject);
    pi = lp >= 0 ? lp : 0;
    renderSwitcher();
    applyTheme(s.theme);
    fit();
    initRefraction();
  });
})();
