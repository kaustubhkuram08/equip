'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const CHANNELS_IN = new Set([
  'launcher:show',
  'launcher:close',
  'links:changed',
  'links:error',
  'theme:changed',
  'desk',
  'drag:state'
]);

contextBridge.exposeInMainWorld('launcher', {
  getState: () => ipcRenderer.invoke('state:get'),
  saveLinks: (cfg) => ipcRenderer.invoke('links:save', cfg),
  openUrl: (url) => ipcRenderer.invoke('url:open', url),
  launching: () => ipcRenderer.send('launching'),
  hide: () => ipcRenderer.send('hide'),
  openConfig: () => ipcRenderer.send('config:open'),
  setTheme: (theme) => ipcRenderer.send('theme:set', theme),
  setLast: (id) => ipcRenderer.send('last:set', id),
  setProject: (id) => ipcRenderer.send('project:set', id),
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch (_) { return ''; } },
  resolveFiles: (paths) => ipcRenderer.invoke('files:resolve', paths),
  checkFiles: (paths) => ipcRenderer.invoke('files:check', paths),
  pickFiles: () => ipcRenderer.invoke('files:pick'),
  dragFile: (p) => ipcRenderer.send('drag:start', p),
  on: (channel, fn) => {
    if (!CHANNELS_IN.has(channel)) return;
    ipcRenderer.on(channel, (_event, ...args) => fn(...args));
  }
});
