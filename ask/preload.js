'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const on = (ch, fn) => {
  const h = (_e, ...a) => fn(...a);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('equipAsk', {
  state: () => ipcRenderer.invoke('ask:state'),
  begin: () => ipcRenderer.invoke('ask:begin'),
  listen: () => ipcRenderer.invoke('ask:listen'),
  finish: () => ipcRenderer.invoke('ask:finish'),
  send: (wavBuffer) => ipcRenderer.invoke('ask:send', wavBuffer),
  hide: () => ipcRenderer.invoke('ask:hide'),
  setKey: (key) => ipcRenderer.invoke('ask:set-key', key),
  copy: (text) => ipcRenderer.invoke('ask:copy', text),
  mouse: (over) => ipcRenderer.send('ask:mouse', !!over),
  onReady: (fn) => on('ask:ready', fn),
  onStart: (fn) => on('ask:start', fn),
  onStop: (fn) => on('ask:stop', fn),
  onBackdrop: (fn) => on('ask:backdrop', fn),
  onProgress: (fn) => on('ask:progress', fn),
  onChunk: (fn) => on('ask:chunk', fn),
  onNeedKey: (fn) => on('ask:need-key', fn),
  onReset: (fn) => on('ask:reset', fn),
  actGo: () => ipcRenderer.invoke('ask:act-go'),
  actStop: () => ipcRenderer.invoke('ask:act-stop'),
  confirm: (ok) => ipcRenderer.invoke('ask:confirm', !!ok),
  consent: (ok) => ipcRenderer.invoke('ask:consent-answer', !!ok),
  showInstead: () => ipcRenderer.invoke('ask:show-instead'),
  onPlan: (fn) => on('ask:plan', fn),
  onStep: (fn) => on('ask:step', fn),
  onConfirm: (fn) => on('ask:confirm', fn),
  onShown: (fn) => on('ask:shown', fn),
  onDone: (fn) => on('ask:done', fn),
  onStopped: (fn) => on('ask:stopped', fn),
  onFail: (fn) => on('ask:fail', fn),
  onConsent: (fn) => on('ask:consent', fn),
  onSpeak: (fn) => on('ask:speak', fn),
  onSpeakStop: (fn) => on('ask:speak-stop', fn),
  speakEnd: (id) => ipcRenderer.send('ask:speak-end', id)
});
