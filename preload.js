const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('nova', {
    // Apps
    getApps: () => ipcRenderer.invoke('nova:get-apps'),
    addApp: () => ipcRenderer.invoke('nova:add-app'),
    addAppFromFile: (file) =>
        ipcRenderer.invoke('nova:add-app-path', webUtils.getPathForFile(file)),
    launchApp: (id) => ipcRenderer.invoke('nova:launch-app', id),
    removeApp: (id) => ipcRenderer.invoke('nova:remove-app', id),

    // Roblox & games
    launchRoblox: () => ipcRenderer.invoke('nova:launch-roblox'),
    getGames: () => ipcRenderer.invoke('nova:get-games'),
    refreshGames: () => ipcRenderer.invoke('nova:refresh-games'),
    addGame: (input) => ipcRenderer.invoke('nova:add-game', input),
    removeGame: (id) => ipcRenderer.invoke('nova:remove-game', id),
    toggleFavorite: (id) => ipcRenderer.invoke('nova:toggle-favorite', id),
    launchGame: (id) => ipcRenderer.invoke('nova:launch-game', id),
    searchGames: (query) => ipcRenderer.invoke('nova:search-games', query),
    forgetRecent: (id) => ipcRenderer.invoke('nova:forget-recent', id),
    clearRecent: () => ipcRenderer.invoke('nova:clear-recent'),
    onGamesUpdated: (callback) => {
        if (typeof callback !== 'function') return;
        ipcRenderer.on('nova:games-updated', () => callback());
    },

    // Settings & status
    getSettings: () => ipcRenderer.invoke('nova:get-settings'),
    setSettings: (patch) => ipcRenderer.invoke('nova:set-settings', patch),
    getStatus: () => ipcRenderer.invoke('nova:get-status'),
    previewOverlay: () => ipcRenderer.invoke('nova:preview-overlay')
});

contextBridge.exposeInMainWorld('emnityExit', {
    onExitRequested: (callback) => {
        if (typeof callback !== 'function') return;
        ipcRenderer.on('nova:show-exit-modal', callback);
    },
    exitApp: () => ipcRenderer.invoke('nova:exit-app')
});
