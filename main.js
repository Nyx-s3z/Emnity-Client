
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const { execFile, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const overlay = require('./overlay-manager');

/* =========================================================
   STORAGE
   ========================================================= */

// Keep the original data directory so existing games, apps,
// and settings survive the rebrand.
app.setPath('userData', path.join(app.getPath('appData'), 'nova-launcher'));
app.setName('Emnity Client');

const userData = app.getPath('userData');
const appsPath = path.join(userData, 'apps.json');
const gamesPath = path.join(userData, 'games.json');
const settingsPath = path.join(userData, 'settings.json');

function readJSON(file, fallback) {
    let raw;

    try {
        raw = fs.readFileSync(file, 'utf8');
    } catch {
        return fallback;
    }

    try {
        return JSON.parse(raw);
    } catch {
        try {
            fs.copyFileSync(file, file + '.corrupt');
        } catch {
            // Ignore backup errors.
        }

        return fallback;
    }
}

function writeJSON(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });

    const temp = file + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(data, null, 2));
    fs.renameSync(temp, file);
}

const readApps = () => {
    const data = readJSON(appsPath, []);
    return Array.isArray(data) ? data : [];
};

const saveApps = (apps) => writeJSON(appsPath, apps);

const DEFAULT_SETTINGS = {
    minimizeOnLaunch: true,
    overlayEnabled: true,
    menuKey: 'Tab',
    displayName: '',
    overlayWidgets: {}
};

function readSettings() {
    return { ...DEFAULT_SETTINGS, ...readJSON(settingsPath, {}) };
}

function writeSettings(patch) {
    const settings = { ...readSettings(), ...patch };
    writeJSON(settingsPath, settings);
    return settings;
}

/* =========================================================
   GAMES
   ========================================================= */

const STARTER_GAMES = [
    { placeId: '4924922222', name: 'Brookhaven RP' },
    { placeId: '2753915549', name: 'Blox Fruits' },
    { placeId: '920587237', name: 'Adopt Me!' },
    { placeId: '286090429', name: 'Arsenal' }
];

function readGames() {
    const data = readJSON(gamesPath, null);

    if (Array.isArray(data)) return data;

    const seeded = STARTER_GAMES.map((game, index) => ({
        id: crypto.randomUUID(),
        placeId: game.placeId,
        name: game.name,
        icon: null,
        universeId: null,
        favorite: false,
        lastPlayed: 0,
        playCount: 0,
        addedAt: Date.now() + index
    }));

    writeJSON(gamesPath, seeded);
    return seeded;
}

const saveGames = (games) => writeJSON(gamesPath, games);

const {
    withLive,
    parsePlaceId,
    refreshGameInfo,
    searchGames
} = require('./roblox-api');

/* =========================================================
   SHARED WINDOW AND EXIT STATE
   ========================================================= */

let mainWindow = null;
let emnityExitConfirmed = false;

function exitEmnityClient() {
    if (emnityExitConfirmed) return;

    emnityExitConfirmed = true;
    app.quit();
}

/* =========================================================
   ROBLOX ACTIVITY DETECTION
   ========================================================= */

let robloxLogTimer = null;
let activeRobloxLog = null;
let robloxLogOffset = 0;
let robloxLogBuffer = '';

const seenJoinIds = new Set();

function findLatestRobloxLog() {
    const logsDir = path.join(
        process.env.LOCALAPPDATA || '',
        'Roblox',
        'logs'
    );

    try {
        const newest = fs.readdirSync(logsDir)
            .filter(name => name.toLowerCase().endsWith('.log'))
            .map(name => {
                const file = path.join(logsDir, name);

                return {
                    file,
                    modified: fs.statSync(file).mtimeMs
                };
            })
            .sort((a, b) => b.modified - a.modified)[0];

        return newest ? newest.file : null;
    } catch {
        return null;
    }
}

async function recordDetectedRobloxGame(placeId, joinId) {
    if (!/^\d{3,}$/.test(placeId) || seenJoinIds.has(joinId)) return;

    seenJoinIds.add(joinId);

    if (seenJoinIds.size > 500) {
        seenJoinIds.delete(seenJoinIds.values().next().value);
    }

    const games = readGames();
    let game = games.find(item => item.placeId === placeId);

    if (!game) {
        game = {
            id: crypto.randomUUID(),
            placeId,
            name: `Roblox Game ${placeId}`,
            icon: null,
            universeId: null,
            favorite: false,
            lastPlayed: 0,
            playCount: 0,
            addedAt: Date.now(),
            autoDetected: true
        };

        games.push(game);
    }

    game.lastPlayed = Date.now();
    game.playCount = (game.playCount || 0) + 1;

    try {
        await refreshGameInfo([game]);
    } catch {
        // Keep the detected place ID.
    }
    mergeDuplicateGames(games);
    saveGames(games);

    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('nova:games-updated');
    }
}

function processRobloxLogLine(line) {
    const match = line.match(/! Joining game ['"]([^'"]+)['"] place (\d+)/i);

    if (!match) return;

    const joinId = `${match[1]}:${match[2]}`;
    void recordDetectedRobloxGame(match[2], joinId);
}

function pollRobloxLogs() {
    const latest = findLatestRobloxLog();

    if (!latest) return;

    try {
        const stat = fs.statSync(latest);

        if (latest !== activeRobloxLog) {
            activeRobloxLog = latest;
            robloxLogOffset = 0;
            robloxLogBuffer = '';
        }

        if (stat.size < robloxLogOffset) {
            robloxLogOffset = 0;
            robloxLogBuffer = '';
        }

        const bytesToRead = stat.size - robloxLogOffset;

        if (bytesToRead <= 0) return;

        const fd = fs.openSync(latest, 'r');

        try {
            const chunk = Buffer.alloc(bytesToRead);

            const bytesRead = fs.readSync(
                fd,
                chunk,
                0,
                bytesToRead,
                robloxLogOffset
            );

            robloxLogOffset += bytesRead;
            robloxLogBuffer += chunk
                .subarray(0, bytesRead)
                .toString('utf8');
        } finally {
            fs.closeSync(fd);
        }

        const lines = robloxLogBuffer.split(/\r?\n/);
        robloxLogBuffer = lines.pop() || '';

        for (const line of lines) {
            processRobloxLogLine(line);
        }
    } catch {
        // Roblox may rotate or close the log while we're reading.
    }
}

function startRobloxLogWatcher() {
    if (robloxLogTimer || process.platform !== 'win32') return;

    // Skip old history on startup.
    activeRobloxLog = findLatestRobloxLog();

    if (activeRobloxLog) {
        try {
            robloxLogOffset = fs.statSync(activeRobloxLog).size;
        } catch {
            robloxLogOffset = 0;
        }
    }

    robloxLogTimer = setInterval(pollRobloxLogs, 1000);
}

function stopRobloxLogWatcher() {
    if (robloxLogTimer) {
        clearInterval(robloxLogTimer);
    }

    robloxLogTimer = null;
}

/* =========================================================
   ROBLOX LAUNCHING
   ========================================================= */

function protocolRegistered(name) {
    return new Promise(resolve => {
        execFile(
            'reg',
            ['query', `HKEY_CLASSES_ROOT\\${name}`],
            error => resolve(!error)
        );
    });
}

function findRobloxPlayer() {
    const localAppData = process.env.LOCALAPPDATA;

    if (!localAppData) return null;

    const versions = path.join(localAppData, 'Roblox', 'Versions');

    try {
        for (const dir of fs.readdirSync(versions)) {
            const candidate = path.join(
                versions,
                dir,
                'RobloxPlayerBeta.exe'
            );

            if (fs.existsSync(candidate)) return candidate;
        }
    } catch {
        // Roblox may not be installed this way.
    }

    return null;
}

async function launchRoblox() {
    if (await protocolRegistered('roblox')) {
        await shell.openExternal('roblox://');
        return { success: true };
    }

    const player = findRobloxPlayer();

    if (player) {
        const child = spawn(player, [], {
            detached: true,
            stdio: 'ignore'
        });

        child.unref();

        return { success: true };
    }

    return { error: 'Roblox does not appear to be installed.' };
}

async function launchGame(placeId) {
    if (!(await protocolRegistered('roblox'))) {
        return { error: 'Roblox does not appear to be installed.' };
    }

    await shell.openExternal(
        `roblox://experiences/start?placeId=${placeId}`
    );

    return { success: true };
}

/* =========================================================
   APPS
   ========================================================= */

const iconCache = new Map();

async function getIcon(filePath) {
    if (iconCache.has(filePath)) {
        return iconCache.get(filePath);
    }

    try {
        const image = await app.getFileIcon(filePath, {
            size: 'large'
        });

        const url = image.isEmpty() ? null : image.toDataURL();

        iconCache.set(filePath, url);
        return url;
    } catch {
        return null;
    }
}

function addAppFromPath(filePath) {
    if (
        typeof filePath !== 'string' ||
        !filePath.toLowerCase().endsWith('.exe')
    ) {
        return { error: 'Only .exe applications can be added.' };
    }

    if (!fs.existsSync(filePath)) {
        return { error: 'That file could not be found.' };
    }

    const apps = readApps();

    if (
        apps.some(
            item => item.path.toLowerCase() === filePath.toLowerCase()
        )
    ) {
        return {
            error: 'This application is already in your library.'
        };
    }

    const newApp = {
        id: crypto.randomUUID(),
        name: path.parse(filePath).name,
        path: filePath
    };

    apps.push(newApp);
    saveApps(apps);

    return { success: true, app: newApp };
}

/* =========================================================
   WINDOW
   ========================================================= */

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1240,
        height: 820,
        minWidth: 960,
        minHeight: 680,
        title: 'Emnity Client',
        icon: path.join(__dirname, 'src', 'assets', 'emnity-icon.png'),
        backgroundColor: '#07070d',
        autoHideMenuBar: true,
        show: false,

        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    // Show the window when ready.
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    // Clicking the native Windows X button.
    mainWindow.on('close', event => {
        if (emnityExitConfirmed) return;

        event.preventDefault();
        exitEmnityClient();
    });

    // Emergency shortcut: Ctrl + Shift + Q.
    mainWindow.webContents.on('before-input-event', (event, input) => {
        if (
            input.type === 'keyDown' &&
            input.control &&
            input.shift &&
            input.key.toLowerCase() === 'q'
        ) {
            event.preventDefault();
            exitEmnityClient();
        }
    });

    mainWindow.webContents.setWindowOpenHandler(() => ({
        action: 'deny'
    }));

    mainWindow.webContents.on('will-navigate', event => {
        event.preventDefault();
    });

    mainWindow.loadFile(
        path.join(__dirname, 'src', 'launcher.html')
    );

    mainWindow.on('closed', () => {
        mainWindow = null;

        if (process.platform !== 'darwin') {
            app.quit();
        }
    });
}

function minimizeIfWanted() {
    if (readSettings().minimizeOnLaunch && mainWindow) {
        mainWindow.minimize();
    }
}

/* =========================================================
   IPC
   ========================================================= */

// ----- Exit

ipcMain.handle('nova:exit-app', () => {
    exitEmnityClient();
    return { success: true };
});

// ----- Apps

ipcMain.handle('nova:get-apps', async () => {
    const apps = readApps();

    return Promise.all(
        apps.map(async item => ({
            ...item,
            icon: await getIcon(item.path)
        }))
    );
});

ipcMain.handle('nova:add-app', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Choose an application',
        properties: ['openFile'],
        filters: [
            {
                name: 'Windows Applications',
                extensions: ['exe']
            }
        ]
    });

    if (result.canceled || !result.filePaths.length) {
        return { canceled: true };
    }

    return addAppFromPath(result.filePaths[0]);
});

ipcMain.handle('nova:add-app-path', (event, filePath) => {
    return addAppFromPath(filePath);
});

ipcMain.handle('nova:launch-app', async (event, id) => {
    const selected = readApps().find(item => item.id === id);

    if (!selected || !fs.existsSync(selected.path)) {
        return {
            error: 'Application could not be found. It may have been moved.'
        };
    }

    const error = await shell.openPath(selected.path);

    return error ? { error } : { success: true };
});

ipcMain.handle('nova:remove-app', (event, id) => {
    saveApps(readApps().filter(item => item.id !== id));
    return { success: true };
});

// ----- Roblox and games

ipcMain.handle('nova:launch-roblox', async () => {
    try {
        const result = await launchRoblox();

        if (result.success) {
            minimizeIfWanted();
        }

        return result;
    } catch (error) {
        return {
            error: error.message || 'Roblox could not be launched.'
        };
    }
});

ipcMain.handle('nova:get-games', () => {
    return withLive(readGames());
});

ipcMain.handle('nova:refresh-games', async () => {
    const games = readGames();

    try {
        await refreshGameInfo(games);
        saveGames(games);
    } catch {
        // Offline: keep existing game information.
    }

    return withLive(games);
});

ipcMain.handle('nova:add-game', async (event, input) => {
    const placeId = parsePlaceId(input);

    if (!placeId) {
        return {
            error: 'Paste a Roblox game link or a place ID (numbers only).'
        };
    }

    const games = readGames();

    const existing = games.find(game => game.placeId === placeId);

    if (existing) {
        if (existing.autoDetected) {
            existing.autoDetected = false;
            saveGames(games);

            return {
                success: true,
                game: withLive([existing])[0]
            };
        }

        return { error: 'That game is already in your library.' };
    }

    const game = {
        id: crypto.randomUUID(),
        placeId,
        name: 'Game ' + placeId,
        icon: null,
        universeId: null,
        favorite: false,
        lastPlayed: 0,
        playCount: 0,
        addedAt: Date.now()
    };

    try {
        await refreshGameInfo([game]);
    } catch {
        // Handled below.
    }

    if (!game.universeId) {
        return {
            error: "Couldn't find that game. Check the link and your internet connection."
        };
    }

    games.push(game);
    saveGames(games);

    return {
        success: true,
        game: withLive([game])[0]
    };
});

ipcMain.handle('nova:remove-game', (event, id) => {
    saveGames(readGames().filter(game => game.id !== id));
    return { success: true };
});

ipcMain.handle('nova:toggle-favorite', (event, id) => {
    const games = readGames();
    const game = games.find(item => item.id === id);

    if (game) {
        game.favorite = !game.favorite;
    }

    saveGames(games);

    return { success: true };
});

ipcMain.handle('nova:search-games', async (event, query) => {
    try {
        return await searchGames(query);
    } catch {
        return {
            error: "Search isn't available right now. Check your connection, or paste a game link instead."
        };
    }
});

ipcMain.handle('nova:forget-recent', (event, id) => {
    const games = readGames();
    const game = games.find(item => item.id === id);

    if (game) {
        game.lastPlayed = 0;
    }

    saveGames(games);

    return { success: true };
});

ipcMain.handle('nova:clear-recent', () => {
    const games = readGames();

    games.forEach(game => {
        game.lastPlayed = 0;
    });

    saveGames(games);

    return { success: true };
});

ipcMain.handle('nova:launch-game', async (event, id) => {
    const games = readGames();
    const game = games.find(item => item.id === id);

    if (!game) {
        return {
            error: 'That game is no longer in your library.'
        };
    }

    try {
        const result = await launchGame(game.placeId);

        if (result.success) {
            game.lastPlayed = Date.now();
            game.playCount = (game.playCount || 0) + 1;

            saveGames(games);
            minimizeIfWanted();
        }

        return result;
    } catch (error) {
        return {
            error: error.message || 'Could not launch the game.'
        };
    }
});

// ----- Settings and status

ipcMain.handle('nova:get-settings', () => {
    return readSettings();
});

ipcMain.handle('nova:set-settings', (event, patch) => {
    const settings = readSettings();

    if (patch && typeof patch.minimizeOnLaunch === 'boolean') {
        settings.minimizeOnLaunch = patch.minimizeOnLaunch;
    }

    if (patch && typeof patch.displayName === 'string') {
        settings.displayName = patch.displayName
            .replace(/[\u0000-\u001f\u007f]/g, '')
            .trim()
            .slice(0, 20);
    }

    if (patch && typeof patch.overlayEnabled === 'boolean') {
        settings.overlayEnabled = patch.overlayEnabled;
    }

    if (
        patch &&
        Object.keys(overlay.MENU_KEYS).includes(patch.menuKey)
    ) {
        settings.menuKey = patch.menuKey;
    }

    writeJSON(settingsPath, settings);
    overlay.onSettingsChanged();

    return settings;
});

ipcMain.handle('nova:preview-overlay', () => {
    return overlay.preview();
});

ipcMain.handle('nova:get-status', async () => ({
    robloxInstalled:
        (await protocolRegistered('roblox')) ||
        Boolean(findRobloxPlayer()),

    overlay: overlay.status()
}));

/* =========================================================
   LIFECYCLE
   ========================================================= */

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (!mainWindow) return;

        if (mainWindow.isMinimized()) {
            mainWindow.restore();
        }

        mainWindow.focus();
    });

    app.whenReady().then(() => {
        createWindow();

        startRobloxLogWatcher();

        overlay.init({
            readSettings,
            writeSettings
        });

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) {
                createWindow();
            }
        });
    });
}

// Clean up background tasks and overlay when the app exits.
app.on('will-quit', () => {
    stopRobloxLogWatcher();
    overlay.shutdown();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

/* =========================================================
   STARTUP DIAGNOSTICS
   ========================================================= */

app.on('ready', () => {
    console.log('[Emnity] Electron ready');
});

app.on('browser-window-created', (event, window) => {
    console.log('[Emnity] Window created:', window.id);

    window.on('ready-to-show', () => {
        console.log('[Emnity] Window ready to show');
    });

    window.webContents.on(
        'did-fail-load',
        (event, code, description) => {
            console.error(
                '[Emnity] Page failed to load:',
                code,
                description
            );
        }
    );

    window.webContents.on('render-process-gone', (event, details) => {
        console.error('[Emnity] Renderer exited:', details);
    });
});

process.on('uncaughtException', error => {
    console.error('[Emnity] Uncaught exception:', error);

    dialog.showErrorBox(
        'Emnity Client Error',
        error.stack || error.message
    );
});

process.on('unhandledRejection', error => {
    console.error('[Emnity] Unhandled rejection:', error);
});
/* =========================================================
   FORCE EXIT OVERRIDE
   ========================================================= */

function exitEmnityClient() {
    if (emnityExitConfirmed) return;

    emnityExitConfirmed = true;

    try { stopRobloxLogWatcher(); } catch {}
    try { overlay.shutdown(); } catch {}

    app.quit();

    // Hard exit if anything is still holding the process open.
    setTimeout(() => app.exit(0), 1500);
}

// Safety net: if quitting starts by any route, force-end the process shortly after.
app.on('will-quit', () => {
    setTimeout(() => app.exit(0), 1500);
});
// Folds auto-detected games into the library entry for the same experience
function mergeDuplicateGames(games) {
    const byUniverse = new Map();
    let changed = false;

    for (const game of [...games]) {
        if (!game.universeId) continue;

        const key = String(game.universeId);
        const keep = byUniverse.get(key);

        if (!keep) { byUniverse.set(key, game); continue; }
        if (!keep.autoDetected && !game.autoDetected) continue;

        const [winner, loser] = keep.autoDetected && !game.autoDetected ? [game, keep] : [keep, game];

        winner.lastPlayed = Math.max(winner.lastPlayed || 0, loser.lastPlayed || 0);
        winner.playCount = (winner.playCount || 0) + (loser.playCount || 0);
        winner.favorite = Boolean(winner.favorite || loser.favorite);

        games.splice(games.indexOf(loser), 1);
        byUniverse.set(key, winner);
        changed = true;
    }

    return changed;
}