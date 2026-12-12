const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
    getState: () => ipcRenderer.invoke('overlay:get-state'),
    setMode: (mode) => ipcRenderer.invoke('overlay:set-mode', mode),
    updateWidgets: (patch) => ipcRenderer.invoke('overlay:update-widgets', patch),
    resetWidgets: () => ipcRenderer.invoke('overlay:reset-widgets'),

    onState: (callback) => ipcRenderer.on('overlay:state', (event, data) => callback(data)),
    onInput: (callback) => ipcRenderer.on('overlay:input', (event, data) => callback(data)),
    onStats: (callback) => ipcRenderer.on('overlay:stats', (event, data) => callback(data))
});
contextBridge.exposeInMainWorld('overlayExtra', {
    saveProfile: (slot) => ipcRenderer.invoke('overlay:profile-save', slot),
    loadProfile: (slot) => ipcRenderer.invoke('overlay:profile-load', slot)
});