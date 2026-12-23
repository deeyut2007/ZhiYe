const { contextBridge, ipcRenderer } = require('electron')
const api = { save: (doc) => ipcRenderer.sendSync('save', doc) }
for (const name of [
  'choose',
  'example',
  'all',
  'create',
  'load',
  'delete',
  'export',
])
  api[name] = (...args) => ipcRenderer.invoke(name, ...args)
contextBridge.exposeInMainWorld('study', api)
