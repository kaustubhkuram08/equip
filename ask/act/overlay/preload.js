'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const OK = new Set(['ov:point', 'ov:pulse', 'ov:glow', 'ov:clear']);
contextBridge.exposeInMainWorld('equipOv', { on: (ch, fn) => { if (OK.has(ch)) ipcRenderer.on(ch, (_e, p) => fn(p)); } });
