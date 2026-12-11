const { BrowserWindow, screen, ipcMain, net } = require('electron');
const path = require('path');
const os = require('os');
const input = require('./input');

/* =========================================================
   CONFIG
   ========================================================= */

const MENU_KEYS = {
    Tab: 'Tab',
    ShiftRight: 'Right Shift',
    CtrlRight: 'Right Ctrl',
    Insert: 'Insert',
    F8: 'F8'
};

const BASE = {
    enabled: false, x: 0.02, y: 0.03, scale: 1,
    bg: true, shadow: true, opacity: 1, color: ''
};

const DEFAULT_WIDGETS = {
    keystrokes: { ...BASE, enabled: true, x: 0.02, y: 0.58 },
    cps:        { ...BASE, enabled: true, x: 0.02, y: 0.48 },
    ping:       { ...BASE, enabled: true, x: 0.02, y: 0.03 },
    session:    { ...BASE, x: 0.02, y: 0.10 },
    clock:      { ...BASE, x: 0.90, y: 0.03 },
    system:     { ...BASE, x: 0.02, y: 0.17 },
    battery:    { ...BASE, x: 0.90, y: 0.10 },
    custom:     { ...BASE, x: 0.45, y: 0.03, text: 'Emnity Client' },
    crosshair:  { ...BASE, x: 0.5, y: 0.5, bg: false, variant: 'cross' }
};

const VARIANTS = ['cross', 'dot', 'circle', 'plus'];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function sanitizeWidget(widget) {
    const out = {};
    if (!widget || typeof widget !== 'object') return out;

    if (typeof widget.enabled === 'boolean') out.enabled = widget.enabled;
    if (typeof widget.bg === 'boolean') out.bg = widget.bg;
    if (typeof widget.shadow === 'boolean') out.shadow = widget.shadow;
    if (Number.isFinite(widget.x)) out.x = clamp(widget.x, 0, 1);
    if (Number.isFinite(widget.y)) out.y = clamp(widget.y, 0, 1);
    if (Number.isFinite(widget.scale)) out.scale = Math.round(clamp(widget.scale, 0.5, 3) * 100) / 100;
    if (Number.isFinite(widget.opacity)) out.opacity = Math.round(clamp(widget.opacity, 0.2, 1) * 20) / 20;

    if (typeof widget.color === 'string' && (widget.color === '' || /^#[0-9a-f]{6}$/i.test(widget.color))) {
        out.color = widget.color;
    }

    if (VARIANTS.includes(widget.variant)) out.variant = widget.variant;

    if (typeof widget.text === 'string') {
        out.text = widget.text.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 40);
    }

    return out;
}

function normalizeWidgets(saved) {
    const out = {};

    for (const id of Object.keys(DEFAULT_WIDGETS)) {
        out[id] = { ...DEFAULT_WIDGETS[id], ...sanitizeWidget(saved && saved[id]) };
    }

    return out;
}

/* =========================================================
   STATE
   ========================================================= */

let api = null;          // { readSettings, writeSettings }
let cfg = {};            // cached settings (so key presses never hit the disk)
let win = null;
let mode = 'play';       // 'play' (click-through) | 'menu' | 'edit'
let foreground = '';
let robloxRunning = false;
let gameRect = null; // Roblox's client area, in screen (DIP) coordinates
let sessionStart = null;
let hooksOk = false;
let lastVisible = false;

const stats = { ping: null, cpu: 0, ram: 0 };
const ownProcess = path.basename(process.execPath, '.exe').toLowerCase();

const gameFocused = () => /^robloxplayer/i.test(foreground);

function refreshConfig() {
    cfg = api.readSettings();
}

function buildState() {
    return {
        mode,
        hooksOk,
        visible: Boolean(win && !win.isDestroyed() && win.isVisible()),
        menuKeyLabel: MENU_KEYS[cfg.menuKey] || 'Tab',
        sessionStart,
        widgets: normalizeWidgets(cfg.overlayWidgets),
        stats
    };
}

function send(channel, data) {
    if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

function broadcast() {
    send('overlay:state', buildState());
}

/* =========================================================
   WINDOW
   ========================================================= */

// The overlay sits exactly on top of the Roblox window when we know where it is,
// and covers the main display otherwise (for example when previewing without Roblox)
function targetBounds() {
    return robloxRunning && gameRect ? gameRect : screen.getPrimaryDisplay().bounds;
}

function sameBounds(a, b) {
    return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function placeWindow() {
    if (!win || win.isDestroyed()) return;

    const next = targetBounds();
    if (!sameBounds(win.getBounds(), next)) win.setBounds(next);
}

function ensureWindow() {
    if (win && !win.isDestroyed()) return win;

    const { x, y, width, height } = targetBounds();

    win = new BrowserWindow({
        x, y, width, height,
        transparent: true,
        frame: false,
        resizable: false,
        movable: false,
        skipTaskbar: true,
        hasShadow: false,
        focusable: false,
        fullscreenable: false,
        alwaysOnTop: true,
        show: false,
        backgroundColor: '#00000000',
        webPreferences: {
            preload: path.join(__dirname, 'overlay-preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true, { forward: true });
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());

    win.loadFile(path.join(__dirname, 'src', 'overlay.html'));
    win.on('closed', () => { win = null; });

    return win;
}

// Show the overlay only while it is wanted: Roblox is the active window,
// or the menu / editor is open.
function sync() {
    const wanted = Boolean(cfg.overlayEnabled) && (mode !== 'play' || gameFocused());

    if (wanted) {
        ensureWindow();
        if (!win.isVisible()) win.showInactive();
    } else if (win && !win.isDestroyed() && win.isVisible()) {
        win.hide();
    }

    const visible = Boolean(win && !win.isDestroyed() && win.isVisible());
    const changed = visible !== lastVisible;
    lastVisible = visible;

    if (changed) broadcast();
}

function setMode(next) {
    if (!['play', 'menu', 'edit'].includes(next)) return;
    if (!cfg.overlayEnabled && next !== 'play') return;

    const wasInteractive = mode !== 'play';
    mode = next;

    if (mode !== 'play') {
        ensureWindow();
        if (!win.isVisible()) win.showInactive();

        // Interactive: the cursor can click the menu, and Roblox lets go of the mouse
        win.setFocusable(true);
        win.setIgnoreMouseEvents(false);
        win.focus();
    } else if (wasInteractive && win && !win.isDestroyed()) {
        // Back to click-through, and hand focus back to the game
        win.setIgnoreMouseEvents(true, { forward: true });
        win.blur();
        win.setFocusable(false);
    }

    sync();
    broadcast();
}

/* =========================================================
   INPUT
   ========================================================= */

function onKey(code, down) {
    // Menu key and Escape work anywhere the overlay is relevant
    if (down && code === input.codeFor(cfg.menuKey) && (gameFocused() || mode !== 'play')) {
        setMode(mode === 'play' ? 'menu' : 'play');
        return;
    }

    if (down && code === input.codeFor('Escape') && mode !== 'play') {
        setMode(mode === 'edit' ? 'menu' : 'play');
        return;
    }

    // Nothing is processed unless the overlay is actually on screen
    if (!lastVisible) return;

    const name = input.nameFor(code);
    if (name) send('overlay:input', { kind: 'key', name, down });
}

function onMouse(button, down) {
    if (!lastVisible) return;

    const name = button === 1 ? 'LMB' : button === 2 ? 'RMB' : null;
    if (name) send('overlay:input', { kind: 'mouse', name, down });
}

function onForeground({ name, robloxRunning: running, rect, minimized }) {
    foreground = name;
    robloxRunning = running;

    // Roblox reports pixels; Electron wants DPI-independent units
    gameRect = rect && !minimized ? screen.screenToDipRect(null, rect) : null;

    let sessionChanged = false;

    if (running && !sessionStart) { sessionStart = Date.now(); sessionChanged = true; }
    if (!running && sessionStart) { sessionStart = null; sessionChanged = true; }

    // Clicked away from the game (alt-tab etc.) while the menu was open
    if (mode !== 'play' && !gameFocused() && name.toLowerCase() !== ownProcess) {
        setMode('play');
        return;
    }

    placeWindow();
    sync();
    if (sessionChanged) broadcast();
}

function startInput() {
    hooksOk = input.start({ onKey, onMouse, onForeground });
}

/* =========================================================
   STATS (CPU, RAM and an approximate ping)
   ========================================================= */

let lastCpu = os.cpus().map(cpu => ({ ...cpu.times }));

function cpuUsage() {
    const now = os.cpus();
    let idle = 0;
    let total = 0;

    now.forEach((cpu, index) => {
        const previous = lastCpu[index] || cpu.times;

        for (const key of Object.keys(cpu.times)) {
            total += cpu.times[key] - (previous[key] || 0);
        }

        idle += cpu.times.idle - (previous.idle || 0);
    });

    lastCpu = now.map(cpu => ({ ...cpu.times }));
    return total ? Math.round(100 * (1 - idle / total)) : 0;
}

async function measurePing() {
    try {
        const started = performance.now();
        await net.fetch('https://www.roblox.com/', {
            method: 'HEAD',
            cache: 'no-store',
            signal: AbortSignal.timeout(3000)
        });
        return Math.round(performance.now() - started);
    } catch {
        return null;
    }
}

let statsBusy = false;
let statsTimer = null;
let lastPing = 0;

async function tickStats() {
    if (statsBusy || !win || win.isDestroyed() || !win.isVisible()) return;
    statsBusy = true;

    try {
        stats.cpu = cpuUsage();
        stats.ram = Math.round(100 * (1 - os.freemem() / os.totalmem()));

        const widgets = normalizeWidgets(cfg.overlayWidgets);

        if (widgets.ping.enabled && Date.now() - lastPing > 5000) {
            lastPing = Date.now();
            stats.ping = await measurePing();
        }

        send('overlay:stats', stats);
    } finally {
        statsBusy = false;
    }
}

/* =========================================================
   PUBLIC API
   ========================================================= */

function fromOverlay(event) {
    return Boolean(win && !win.isDestroyed() && event.sender === win.webContents);
}

function updateWidgets(patch) {
    const merged = normalizeWidgets(cfg.overlayWidgets);

    for (const id of Object.keys(DEFAULT_WIDGETS)) {
        if (patch && patch[id]) merged[id] = { ...merged[id], ...sanitizeWidget(patch[id]) };
    }

    cfg = api.writeSettings({ overlayWidgets: merged });
    return buildState();
}

function resetWidgets() {
    cfg = api.writeSettings({ overlayWidgets: {} });
    broadcast();
    return buildState();
}

function init(options) {
    api = options;
    refreshConfig();

    ipcMain.handle('overlay:get-state', (event) => fromOverlay(event) ? buildState() : null);

    ipcMain.handle('overlay:set-mode', (event, next) => {
        if (fromOverlay(event)) setMode(next);
        return { success: true };
    });

    ipcMain.handle('overlay:update-widgets', (event, patch) => {
        return fromOverlay(event) ? updateWidgets(patch) : null;
    });

    ipcMain.handle('overlay:reset-widgets', (event) => {
        return fromOverlay(event) ? resetWidgets() : null;
    });

    screen.on('display-metrics-changed', placeWindow);

    if (cfg.overlayEnabled) {
        ensureWindow();
        startInput();
    }

    statsTimer = setInterval(tickStats, 2500);
}

function onSettingsChanged() {
    refreshConfig();

    if (cfg.overlayEnabled) {
        ensureWindow();
        startInput();
    } else {
        if (mode !== 'play') setMode('play');
        input.stop();
        sync();
    }

    broadcast();
}

// Opens the mod menu right now (used by the "Open mod menu" button)
function preview() {
    refreshConfig();

    if (!cfg.overlayEnabled) return { error: 'Turn on the in-game overlay first.' };

    startInput();
    setMode('menu');
    return { success: true };
}

function status() {
    return {
        inputAvailable: input.isAvailable(),
        menuKeyLabel: MENU_KEYS[cfg.menuKey] || 'Tab'
    };
}

function shutdown() {
    input.stop();

    if (statsTimer) {
        clearInterval(statsTimer);
        statsTimer = null;
    }

    screen.removeListener('display-metrics-changed', placeWindow);

    if (win && !win.isDestroyed()) {
        const overlayWindow = win;
        win = null;
        overlayWindow.close();
    }
}
module.exports = {
    init, shutdown, preview, status, onSettingsChanged,
    MENU_KEYS, normalizeWidgets
};
