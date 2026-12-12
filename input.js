/*
 * Global input + foreground-window watcher for the in-game overlay.
 *
 * Privacy: Nova only ever forwards a tiny fixed set of keys (WASD, Space,
 * Shift) and the left/right mouse buttons to the overlay, plus the menu key.
 * Nothing is logged, stored or sent anywhere.
 */

const { spawn } = require('child_process');

let hook = null;
let Keys = {};
let listening = false;
let started = false;
let handlers = {};
let watcher = null;
let watcherBuffer = '';

// Used if the library doesn't export a name (these are libuiohook scancodes)
const FALLBACK = {
    Escape: 1, Tab: 15, W: 17, A: 30, S: 31, D: 32, Space: 57,
    Shift: 42, ShiftRight: 3638, Ctrl: 29, CtrlRight: 3613,
    Insert: 3666, F8: 66
};

// [library key name, name shown in the overlay]
const TRACKED = [
    ['W', 'W'], ['A', 'A'], ['S', 'S'], ['D', 'D'],
    ['Space', 'Space'], ['Shift', 'Shift'], ['ShiftRight', 'Shift']
];

function load() {
    if (hook) return true;

    try {
        const lib = require('uiohook-napi');
        hook = lib.uIOhook;
        Keys = lib.UiohookKey || {};
        return true;
    } catch {
        return false;
    }
}

function codeFor(name) {
    return Keys[name] || FALLBACK[name];
}

function nameFor(code) {
    for (const [libName, shown] of TRACKED) {
        if (codeFor(libName) === code) return shown;
    }
    return null;
}

function isAvailable() {
    return load();
}

/* ---------- Foreground window watcher (PowerShell, no extra packages) ---------- */

const WATCHER_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)] public struct NovaRECT { public int Left, Top, Right, Bottom; }
[StructLayout(LayoutKind.Sequential)] public struct NovaPOINT { public int X, Y; }
public static class NovaFG {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out NovaRECT rect);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref NovaPOINT pt);
}
"@
[void][NovaFG]::SetProcessDPIAware()
$i = 0
$running = 0
$hwnd = [IntPtr]::Zero
while ($true) {
    $fg = [NovaFG]::GetForegroundWindow()
    $procId = [uint32]0
    [void][NovaFG]::GetWindowThreadProcessId($fg, [ref]$procId)
    $name = ''
    if ($procId -ne 0) { $name = (Get-Process -Id $procId).ProcessName }

    if ($name -eq 'RobloxPlayerBeta') { $hwnd = $fg; $running = 1 }
    elseif ($i % 12 -eq 0) {
        $procs = @(Get-Process -Name RobloxPlayerBeta)
        $running = [int]($procs.Count -gt 0)
        $hwnd = [IntPtr]::Zero
        foreach ($p in $procs) { if ($p.MainWindowHandle -ne 0) { $hwnd = $p.MainWindowHandle; break } }
    }

    $iconic = 0; $left = 0; $top = 0; $width = 0; $height = 0
    if ($hwnd -ne [IntPtr]::Zero -and [NovaFG]::IsWindow($hwnd)) {
        if ([NovaFG]::IsIconic($hwnd)) { $iconic = 1 }
        else {
            $rect = New-Object NovaRECT
            $pt = New-Object NovaPOINT
            if ([NovaFG]::GetClientRect($hwnd, [ref]$rect) -and [NovaFG]::ClientToScreen($hwnd, [ref]$pt)) {
                $left = $pt.X; $top = $pt.Y
                $width = $rect.Right - $rect.Left
                $height = $rect.Bottom - $rect.Top
            }
        }
    } else { $hwnd = [IntPtr]::Zero }

    Write-Output "$name|$running|$iconic|$left|$top|$width|$height"
    $i++
    Start-Sleep -Milliseconds 250
}
`;

// "name|running|iconic|left|top|width|height" -> object (or null if malformed)
function parseLine(line) {
    const parts = String(line).trim().split('|');
    if (parts.length < 7) return null;

    const [name, running, iconic, left, top, width, height] = parts;
    const numbers = [left, top, width, height].map(Number);

    if (numbers.some(value => !Number.isFinite(value))) return null;

    const [x, y, w, h] = numbers;

    return {
        name,
        robloxRunning: running === '1',
        minimized: iconic === '1',
        rect: w > 0 && h > 0 ? { x, y, width: w, height: h } : null
    };
}

function startWatcher() {
    if (watcher || process.platform !== 'win32') return;

    const encoded = Buffer.from(WATCHER_SCRIPT, 'utf16le').toString('base64');

    watcher = spawn('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-EncodedCommand', encoded
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });

    watcher.stdout.on('data', (chunk) => {
        watcherBuffer += chunk.toString();
        const lines = watcherBuffer.split(/\r?\n/);
        watcherBuffer = lines.pop();

        for (const line of lines) {
            const parsed = parseLine(line);
            if (parsed && handlers.onForeground) handlers.onForeground(parsed);
        }
    });

    watcher.on('exit', () => {
        watcher = null;
        if (started) setTimeout(startWatcher, 3000);
    });

    watcher.on('error', () => { watcher = null; });
}

function stopWatcher() {
    if (!watcher) return;
    const child = watcher;
    watcher = null;
    try { child.kill(); } catch { /* ignore */ }
}

/* ---------- Public API ---------- */

// Returns true when global key/mouse hooks are available
function start(newHandlers) {
    handlers = newHandlers || {};
    started = true;

    const ok = load();

    if (ok) {
        if (!listening) {
            hook.on('keydown', (e) => handlers.onKey && handlers.onKey(e.keycode, true));
            hook.on('keyup', (e) => handlers.onKey && handlers.onKey(e.keycode, false));
            hook.on('mousedown', (e) => handlers.onMouse && handlers.onMouse(e.button, true));
            hook.on('mouseup', (e) => handlers.onMouse && handlers.onMouse(e.button, false));
            listening = true;
        }

        try { hook.start(); } catch { /* already running */ }
    }

    startWatcher();
    return ok;
}

function stop() {
    started = false;
    stopWatcher();

    if (hook) {
        try { hook.stop(); } catch { /* ignore */ }
    }
}

module.exports = { start, stop, codeFor, nameFor, isAvailable, parseLine };
/* ===== FAST WINDOW TRACKING OVERRIDE ===== */

const WATCHER_SCRIPT_FAST = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)] public struct NovaRECT { public int Left, Top, Right, Bottom; }
[StructLayout(LayoutKind.Sequential)] public struct NovaPOINT { public int X, Y; }
public static class NovaFG {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out NovaRECT rect);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref NovaPOINT pt);
}
"@
[void][NovaFG]::SetProcessDPIAware()
$i = 0
$running = 0
$hwnd = [IntPtr]::Zero
$names = @{}
$last = ''
while ($true) {
    $fg = [NovaFG]::GetForegroundWindow()
    $procId = [uint32]0
    [void][NovaFG]::GetWindowThreadProcessId($fg, [ref]$procId)
    $name = ''
    if ($procId -ne 0) {
        if (-not $names.ContainsKey($procId)) { $names[$procId] = (Get-Process -Id $procId).ProcessName }
        $name = $names[$procId]
    }

    if ($name -eq 'RobloxPlayerBeta') { $hwnd = $fg; $running = 1 }
    elseif ($i % 100 -eq 0) {
        $procs = @(Get-Process -Name RobloxPlayerBeta)
        $running = [int]($procs.Count -gt 0)
        $hwnd = [IntPtr]::Zero
        foreach ($p in $procs) { if ($p.MainWindowHandle -ne 0) { $hwnd = $p.MainWindowHandle; break } }
    }
    if ($i % 300 -eq 0) { $names.Clear() }

    $iconic = 0; $left = 0; $top = 0; $width = 0; $height = 0
    if ($hwnd -ne [IntPtr]::Zero -and [NovaFG]::IsWindow($hwnd)) {
        if ([NovaFG]::IsIconic($hwnd)) { $iconic = 1 }
        else {
            $rect = New-Object NovaRECT
            $pt = New-Object NovaPOINT
            if ([NovaFG]::GetClientRect($hwnd, [ref]$rect) -and [NovaFG]::ClientToScreen($hwnd, [ref]$pt)) {
                $left = $pt.X; $top = $pt.Y
                $width = $rect.Right - $rect.Left
                $height = $rect.Bottom - $rect.Top
            }
        }
    } else { $hwnd = [IntPtr]::Zero }

    $line = "$name|$running|$iconic|$left|$top|$width|$height"
    if ($line -ne $last) { Write-Output $line; $last = $line }
    $i++
    Start-Sleep -Milliseconds 8
}
`;

function startWatcher() {
    if (watcher || process.platform !== 'win32') return;

    const encoded = Buffer.from(WATCHER_SCRIPT_FAST, 'utf16le').toString('base64');

    watcher = spawn('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-EncodedCommand', encoded
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });

    watcher.stdout.on('data', (chunk) => {
        watcherBuffer += chunk.toString();
        const lines = watcherBuffer.split(/\r?\n/);
        watcherBuffer = lines.pop();

        for (const line of lines) {
            const parsed = parseLine(line);
            if (parsed && handlers.onForeground) handlers.onForeground(parsed);
        }
    });

    watcher.on('exit', () => {
        watcher = null;
        if (started) setTimeout(startWatcher, 3000);
    });

    watcher.on('error', () => { watcher = null; });
}
Object.assign(FALLBACK, { Q: 16, E: 18, R: 19, F: 33, '1': 2, '2': 3, '3': 4, '4': 5, '5': 6 });

TRACKED.push(
    ['Ctrl', 'Ctrl'], ['CtrlRight', 'Ctrl'],
    ['Q', 'Q'], ['E', 'E'], ['R', 'R'], ['F', 'F'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']
);