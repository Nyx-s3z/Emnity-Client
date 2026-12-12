const $ = (id) => document.getElementById(id);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

let state = {
    mode: 'play',
    widgets: {},
    stats: {},
    sessionStart: null,
    menuKeyLabel: 'Tab',
    visible: false
};

/* =========================================================
   WIDGET DEFINITIONS (all markup here is static, no user data)
   ========================================================= */

const PALETTE = ['', '#b99cff', '#62e6a2', '#6cb6ff', '#ff8ad8', '#ffd166', '#ff7a8a'];

const WIDGETS = {
    keystrokes: {
        title: 'Keystrokes',
        desc: 'Shows WASD, Space, Shift and your mouse buttons as you press them.',
        html: `
            <div class="ks">
                <div class="ks-row"><span class="key spacer"></span><span class="key" data-key="W">W</span><span class="key spacer"></span></div>
                <div class="ks-row"><span class="key" data-key="A">A</span><span class="key" data-key="S">S</span><span class="key" data-key="D">D</span></div>
                <div class="ks-row"><span class="key half" data-key="Shift">Shift</span><span class="key half" data-key="Space">Space</span></div>
                <div class="ks-row"><span class="key half" data-key="LMB">LMB</span><span class="key half" data-key="RMB">RMB</span></div>
            </div>`
    },
    cps: {
        title: 'CPS',
        desc: 'Clicks per second, left and right mouse button.',
        html: `<div class="stat"><span class="stat-value" data-f="cps">0 | 0</span><span class="stat-label">CPS</span></div>`
    },
    ping: {
        title: 'Ping',
        desc: 'Approximate network latency to Roblox (not the in-game ping).',
        html: `<div class="stat"><span class="stat-value" data-f="ping">--</span><span class="stat-label">MS</span></div>`
    },
    session: {
        title: 'Playtime',
        desc: 'How long Roblox has been running this session.',
        html: `<div class="stat"><span class="stat-value" data-f="session">0:00</span><span class="stat-label">PLAYTIME</span></div>`
    },
    clock: {
        title: 'Clock',
        desc: 'The current time, so you never lose track.',
        html: `<div class="stat"><span class="stat-value" data-f="clock">0:00</span></div>`
    },
    system: {
        title: 'CPU / RAM',
        desc: 'How busy your processor and memory are.',
        html: `<div class="stat-col">
                   <div class="stat"><span class="stat-value" data-f="cpu">0%</span><span class="stat-label">CPU</span></div>
                   <div class="stat"><span class="stat-value" data-f="ram">0%</span><span class="stat-label">RAM</span></div>
               </div>`
    },
    battery: {
        title: 'Battery',
        desc: 'Your laptop battery level, so it never dies mid-game.',
        html: `<div class="stat"><span class="stat-value" data-f="battery">--</span><span class="stat-label" data-f="batteryLabel">BATTERY</span></div>`
    },
    custom: {
        title: 'Custom text',
        desc: 'Show any text you like, such as your name or a tag.',
        extra: 'text',
        html: `<div class="stat"><span class="stat-value" data-f="custom">Emnity Client</span></div>`
    },
    crosshair: {
        title: 'Crosshair',
        desc: 'A simple on-screen crosshair. Drag it to line it up with your game.',
        extra: 'variant',
        center: true,
        bare: true,
        noBg: true,
        shadowLabel: 'Outline',
        html: `
            <svg class="xh" viewBox="0 0 48 48" aria-hidden="true">
                <path class="xh-cross" d="M24 6v12M24 30v12M6 24h12M30 24h12"/>
                <path class="xh-plus" d="M24 8v32M8 24h32"/>
                <circle class="xh-ring" cx="24" cy="24" r="14"/>
                <circle class="xh-dot" cx="24" cy="24" r="2.5"/>
            </svg>`
    }
};

const hudEls = {};
const fieldEls = {};
const keyEls = {};
const clicks = { LMB: [], RMB: [] };
let battery = null;

/* ---------- Build HUD elements and menu cards ---------- */

function optionRows(id, def) {
    const shadowLabel = def.shadowLabel || 'Text shadow';

    const rows = [];

    if (!def.noBg) {
        rows.push(`<div class="opt"><span>Background</span>
            <label class="switch small"><input type="checkbox" data-bgtoggle="${id}"><span class="slider"></span></label></div>`);
    }

    rows.push(`<div class="opt"><span>${shadowLabel}</span>
        <label class="switch small"><input type="checkbox" data-shadowtoggle="${id}"><span class="slider"></span></label></div>`);

    rows.push(`<div class="opt"><span>Opacity</span>
        <span class="opt-range"><input type="range" min="20" max="100" step="5" data-opacity="${id}"><output data-opacity-out="${id}">100%</output></span></div>`);

    rows.push(`<div class="opt"><span>Color</span><span class="swatches">${
        PALETTE.map(color =>
            `<button class="swatch" data-color="${color}" data-widget="${id}" style="background:${color || '#ffffff'}" aria-label="Color"></button>`
        ).join('')
    }</span></div>`);

    if (def.extra === 'variant') {
        rows.push(`<div class="opt"><span>Style</span>
            <select class="select" data-variant="${id}">
                <option value="cross">Cross</option>
                <option value="plus">Plus</option>
                <option value="dot">Dot</option>
                <option value="circle">Circle</option>
            </select></div>`);
    }

    if (def.extra === 'text') {
        rows.push(`<div class="opt"><span>Text</span>
            <input class="field" type="text" maxlength="40" placeholder="Your text" data-text="${id}"></div>`);
    }

    return rows.join('');
}

for (const [id, def] of Object.entries(WIDGETS)) {
    const el = document.createElement('div');
    el.className = 'hud' + (def.center ? ' center' : '') + (def.bare ? ' bare' : '');
    el.dataset.id = id;
    el.innerHTML = `
        <div class="hud-tools">
            <span class="hud-name">${def.title}</span>
            ${def.noBg ? '' : '<button class="hud-opt" data-bg="' + id + '">Background</button>'}
            <button class="hud-opt" data-shadow="${id}">${def.shadowLabel || 'Shadow'}</button>
        </div>
        <div class="hud-body">${def.html}</div>
        <div class="hud-handle"></div>`;

    $('huds').appendChild(el);
    hudEls[id] = el;

    el.querySelectorAll('[data-f]').forEach(field => { fieldEls[field.dataset.f] = field; });
    el.querySelectorAll('[data-key]').forEach(key => {
        (keyEls[key.dataset.key] = keyEls[key.dataset.key] || []).push(key);
    });

    const card = document.createElement('div');
    card.className = 'mod-card';
    card.dataset.card = id;
    card.innerHTML = `
        <div class="mod-top">
            <span class="mod-name">${def.title}</span>
            <label class="switch"><input type="checkbox" data-enable="${id}"><span class="slider"></span></label>
        </div>
        <p class="mod-desc">${def.desc}</p>
        <details class="mod-more">
            <summary>Customize</summary>
            <div class="mod-opts">${optionRows(id, def)}</div>
        </details>`;

    $('mod-grid').appendChild(card);
}

/* =========================================================
   LAYOUT
   ========================================================= */

function limits(el, def, scale) {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const sw = w * scale;
    const sh = h * scale;

    if (def.center) {
        return {
            minL: sw / 2 - w / 2, maxL: innerWidth - sw / 2 - w / 2,
            minT: sh / 2 - h / 2, maxT: innerHeight - sh / 2 - h / 2
        };
    }

    return { minL: 0, maxL: Math.max(0, innerWidth - sw), minT: 0, maxT: Math.max(0, innerHeight - sh) };
}

function clampBox(value, min, max) {
    return clamp(value, min, Math.max(min, max));
}

function placeHud(id) {
    const el = hudEls[id];
    const cfg = state.widgets[id];
    const def = WIDGETS[id];
    if (!el || !cfg) return;

    const lim = limits(el, def, cfg.scale);
    const left = cfg.x * innerWidth - (def.center ? el.offsetWidth / 2 : 0);
    const top = cfg.y * innerHeight - (def.center ? el.offsetHeight / 2 : 0);

    el.style.left = clampBox(left, lim.minL, lim.maxL) + 'px';
    el.style.top = clampBox(top, lim.minT, lim.maxT) + 'px';
}

function setIfIdle(input, value) {
    if (input && document.activeElement !== input && input.value !== value) input.value = value;
}

function applyState() {
    document.body.dataset.mode = state.mode;
    $('menu-key').textContent = state.menuKeyLabel;

    let anyBackground = false;
    let anyShadow = false;

    for (const id of Object.keys(WIDGETS)) {
        const cfg = state.widgets[id];
        if (!cfg) continue;

        const def = WIDGETS[id];
        const el = hudEls[id];

        el.style.display = cfg.enabled ? '' : 'none';
        el.style.setProperty('--scale', cfg.scale);
        el.style.setProperty('--opacity', cfg.opacity);
        el.style.setProperty('--color', cfg.color || '#ffffff');
        el.classList.toggle('nobg', !cfg.bg);
        el.classList.toggle('noshadow', !cfg.shadow);
        if (cfg.variant) el.dataset.variant = cfg.variant;

        placeHud(id);

        const card = document.querySelector(`[data-card="${id}"]`);
        card.classList.toggle('on', cfg.enabled);
        card.querySelector('[data-enable]').checked = cfg.enabled;
        card.querySelector('[data-shadowtoggle]').checked = cfg.shadow;

        const bgToggle = card.querySelector('[data-bgtoggle]');
        if (bgToggle) bgToggle.checked = cfg.bg;

        const range = card.querySelector('[data-opacity]');
        const percent = Math.round(cfg.opacity * 100);
        if (document.activeElement !== range) range.value = percent;
        card.querySelector('[data-opacity-out]').textContent = percent + '%';

        card.querySelectorAll('.swatch').forEach(swatch => {
            swatch.classList.toggle('selected', swatch.dataset.color === (cfg.color || ''));
        });

        setIfIdle(card.querySelector('[data-variant]'), cfg.variant);
        setIfIdle(card.querySelector('[data-text]'), cfg.text || '');

        if (!def.noBg && cfg.bg) anyBackground = true;
        if (cfg.shadow) anyShadow = true;
    }

    $('bg-all').textContent = 'Backgrounds: ' + (anyBackground ? 'On' : 'Off');
    $('shadow-all').textContent = 'Text shadows: ' + (anyShadow ? 'On' : 'Off');
    renderFields();
}

function clearInputs() {
    document.querySelectorAll('.key.down').forEach(key => key.classList.remove('down'));
    clicks.LMB.length = 0;
    clicks.RMB.length = 0;
}

window.overlay.onState((next) => {
    const changedScreen = next.mode !== state.mode || next.visible !== state.visible;

    // Don't let an incoming snapshot overwrite edits that haven't been saved yet
    if (Object.keys(pending).length) delete next.widgets;
    if (next.mode === 'play') flush();

    state = { ...state, ...next };

    if (changedScreen) clearInputs();
    applyState();
});

window.overlay.onStats((stats) => {
    state.stats = stats;
    renderFields();
});

window.overlay.onInput(({ kind, name, down }) => {
    (keyEls[name] || []).forEach(key => key.classList.toggle('down', down));

    if (kind === 'mouse' && down && clicks[name]) {
        clicks[name].push(performance.now());
    }
});

window.addEventListener('resize', applyState);

/* =========================================================
   LIVE VALUES
   ========================================================= */

if (navigator.getBattery) {
    navigator.getBattery().then((b) => {
        battery = b;
        b.addEventListener('levelchange', renderFields);
        b.addEventListener('chargingchange', renderFields);
        renderFields();
    }).catch(() => { /* not available */ });
}

function cps(name) {
    const now = performance.now();
    const list = clicks[name];

    while (list.length && now - list[0] > 1000) list.shift();
    return list.length;
}

function formatDuration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;

    return hours
        ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
        : `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function setField(name, value) {
    const el = fieldEls[name];
    if (el && el.textContent !== value) el.textContent = value;
}

function renderFields() {
    const stats = state.stats || {};
    const custom = state.widgets.custom;

    setField('cps', `${cps('LMB')} | ${cps('RMB')}`);
    setField('ping', stats.ping == null ? '--' : String(stats.ping));
    setField('cpu', (stats.cpu || 0) + '%');
    setField('ram', (stats.ram || 0) + '%');
    setField('clock', new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    setField('session', state.sessionStart ? formatDuration(Date.now() - state.sessionStart) : '0:00');
    setField('battery', battery ? Math.round(battery.level * 100) + '%' : '--');
    setField('batteryLabel', battery && battery.charging ? 'CHARGING' : 'BATTERY');
    setField('custom', custom && custom.text ? custom.text : 'Emnity Client');
}

setInterval(renderFields, 150);

/* =========================================================
   SAVING (edits apply instantly, disk writes are batched)
   ========================================================= */

let pending = {};
let saveTimer = null;

function flush() {
    clearTimeout(saveTimer);
    saveTimer = null;

    if (!Object.keys(pending).length) return;

    const patch = pending;
    pending = {};
    window.overlay.updateWidgets(patch);
}

function update(patch) {
    for (const [id, values] of Object.entries(patch)) {
        state.widgets[id] = { ...state.widgets[id], ...values };
        pending[id] = { ...pending[id], ...values };
    }

    applyState();

    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 250);
}

function setMode(mode) {
    flush();
    window.overlay.setMode(mode);
}

/* =========================================================
   MOD MENU
   ========================================================= */

document.addEventListener('change', (event) => {
    const enable = event.target.closest('[data-enable]');
    const bg = event.target.closest('[data-bgtoggle]');
    const shadow = event.target.closest('[data-shadowtoggle]');
    const variant = event.target.closest('[data-variant]');

    if (enable) update({ [enable.dataset.enable]: { enabled: enable.checked } });
    if (bg) update({ [bg.dataset.bgtoggle]: { bg: bg.checked } });
    if (shadow) update({ [shadow.dataset.shadowtoggle]: { shadow: shadow.checked } });
    if (variant) update({ [variant.dataset.variant]: { variant: variant.value } });
});

document.addEventListener('input', (event) => {
    const opacity = event.target.closest('[data-opacity]');
    const text = event.target.closest('[data-text]');

    if (opacity) update({ [opacity.dataset.opacity]: { opacity: Number(opacity.value) / 100 } });
    if (text) update({ [text.dataset.text]: { text: text.value } });
});

document.addEventListener('click', (event) => {
    const swatch = event.target.closest('.swatch');

    if (swatch) update({ [swatch.dataset.widget]: { color: swatch.dataset.color } });
});

$('menu-close').addEventListener('click', () => setMode('play'));
$('edit-hud').addEventListener('click', () => setMode('edit'));
$('edit-done').addEventListener('click', () => setMode('menu'));

// Clicking the empty space around the menu closes it
$('menu').addEventListener('click', (event) => {
    if (event.target === $('menu')) setMode('play');
});

$('bg-all').addEventListener('click', () => {
    const ids = Object.keys(WIDGETS).filter(id => !WIDGETS[id].noBg);
    const anyOn = ids.some(id => state.widgets[id].bg);
    const patch = {};

    ids.forEach(id => { patch[id] = { bg: !anyOn }; });
    update(patch);
});

$('shadow-all').addEventListener('click', () => {
    const ids = Object.keys(WIDGETS);
    const anyOn = ids.some(id => state.widgets[id].shadow);
    const patch = {};

    ids.forEach(id => { patch[id] = { shadow: !anyOn }; });
    update(patch);
});

let resetTimer = null;

function disarmReset() {
    clearTimeout(resetTimer);
    resetTimer = null;
    $('reset-layout').textContent = 'Reset layout';
    $('reset-layout').classList.remove('armed');
}

$('reset-layout').addEventListener('click', async () => {
    if (!resetTimer) {
        $('reset-layout').textContent = 'Click again to confirm';
        $('reset-layout').classList.add('armed');
        resetTimer = setTimeout(disarmReset, 3000);
        return;
    }

    disarmReset();
    pending = {};
    clearTimeout(saveTimer);

    const next = await window.overlay.resetWidgets();

    if (next) {
        state = { ...state, ...next };
        applyState();
    }
});

/* =========================================================
   HUD EDITOR (drag to move, corner or wheel to resize)
   ========================================================= */

let drag = null;
let wheelTimer = null;

document.addEventListener('pointerdown', (event) => {
    if (state.mode !== 'edit') return;
    if (event.target.closest('.hud-opt')) return;

    const hud = event.target.closest('.hud');
    if (!hud) return;

    const id = hud.dataset.id;

    hud.setPointerCapture(event.pointerId);

    drag = {
        id,
        hud,
        def: WIDGETS[id],
        resize: Boolean(event.target.closest('.hud-handle')),
        startX: event.clientX,
        startY: event.clientY,
        left: hud.offsetLeft,
        top: hud.offsetTop,
        scale: state.widgets[id].scale,
        baseWidth: hud.offsetWidth
    };

    event.preventDefault();
});

document.addEventListener('pointermove', (event) => {
    if (!drag) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;

    if (drag.resize) {
        // A center-anchored widget grows in both directions, so the corner moves at half speed
        const width = drag.baseWidth * drag.scale + dx * (drag.def.center ? 2 : 1);
        drag.nextScale = Math.round(clamp(width / drag.baseWidth, 0.5, 3) * 100) / 100;
        drag.hud.style.setProperty('--scale', drag.nextScale);
        return;
    }

    const lim = limits(drag.hud, drag.def, drag.scale);

    drag.hud.style.left = clampBox(drag.left + dx, lim.minL, lim.maxL) + 'px';
    drag.hud.style.top = clampBox(drag.top + dy, lim.minT, lim.maxT) + 'px';
});

function endDrag() {
    if (!drag) return;

    const { id, hud, def, resize, nextScale } = drag;
    drag = null;

    if (resize) {
        if (nextScale) update({ [id]: { scale: nextScale } });
        return;
    }

    const offsetX = def.center ? hud.offsetWidth / 2 : 0;
    const offsetY = def.center ? hud.offsetHeight / 2 : 0;

    update({ [id]: {
        x: (hud.offsetLeft + offsetX) / innerWidth,
        y: (hud.offsetTop + offsetY) / innerHeight
    } });
}

document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);

// Mouse wheel over a widget also resizes it
document.addEventListener('wheel', (event) => {
    if (state.mode !== 'edit') return;

    const hud = event.target.closest('.hud');
    if (!hud) return;

    const id = hud.dataset.id;
    const current = state.widgets[id].scale;
    const next = Math.round(clamp(current + (event.deltaY < 0 ? 0.05 : -0.05), 0.5, 3) * 100) / 100;

    state.widgets[id].scale = next;
    hud.style.setProperty('--scale', next);

    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => update({ [id]: { scale: next } }), 300);
}, { passive: true });

// Per-widget toggles shown above each widget in the editor
document.addEventListener('click', (event) => {
    if (state.mode !== 'edit') return;

    const bg = event.target.closest('[data-bg]');
    const shadow = event.target.closest('[data-shadow]');

    if (bg) update({ [bg.dataset.bg]: { bg: !state.widgets[bg.dataset.bg].bg } });
    if (shadow) update({ [shadow.dataset.shadow]: { shadow: !state.widgets[shadow.dataset.shadow].shadow } });
});

/* =========================================================
   START
   ========================================================= */

window.overlay.getState().then((initial) => {
    if (initial) {
        state = { ...state, ...initial };
        applyState();
    }
});
/* ===== EXTRA WIDGETS: click stats, ping graph, notes ===== */

const EXTRA = {
    clicks: {
        title: 'Click stats',
        desc: 'Peak and average CPS for left and right click.',
        html: `<div class="stat-col">
                <div class="stat"><span class="stat-value" data-f="cpsPeak">0 | 0</span><span class="stat-label">PEAK</span></div>
                <div class="stat"><span class="stat-value" data-f="cpsAvg">0 | 0</span><span class="stat-label">AVG</span></div>
            </div>`
    },
    pinggraph: {
        title: 'Ping graph',
        desc: 'A small line graph of your recent ping.',
        html: `<svg viewBox="0 0 120 36" width="120" height="36" aria-hidden="true">
                <polyline points="" fill="none" stroke-width="2" style="stroke:var(--color)"/>
            </svg>`
    },
    notes: {
        title: 'Notes',
        desc: 'Pin a short note on screen.',
        extra: 'text',
        html: `<div class="stat"><span class="stat-value" data-f="notes">Notes</span></div>`
    }
};

function buildWidget(id, def) {
    const el = document.createElement('div');
    el.className = 'hud' + (def.center ? ' center' : '') + (def.bare ? ' bare' : '');
    el.dataset.id = id;
    el.innerHTML = `
        <div class="hud-tools">
            <span class="hud-name">${def.title}</span>
            ${def.noBg ? '' : '<button class="hud-opt" data-bg="' + id + '">Background</button>'}
            <button class="hud-opt" data-shadow="${id}">${def.shadowLabel || 'Shadow'}</button>
        </div>
        <div class="hud-body">${def.html}</div>
        <div class="hud-handle"></div>`;

    $('huds').appendChild(el);
    hudEls[id] = el;
    el.querySelectorAll('[data-f]').forEach(f => { fieldEls[f.dataset.f] = f; });

    const card = document.createElement('div');
    card.className = 'mod-card';
    card.dataset.card = id;
    card.innerHTML = `
        <div class="mod-top">
            <span class="mod-name">${def.title}</span>
            <label class="switch"><input type="checkbox" data-enable="${id}"><span class="slider"></span></label>
        </div>
        <p class="mod-desc">${def.desc}</p>
        <details class="mod-more">
            <summary>Customize</summary>
            <div class="mod-opts">${optionRows(id, def)}</div>
        </details>`;
    $('mod-grid').appendChild(card);
}

for (const [id, def] of Object.entries(EXTRA)) {
    WIDGETS[id] = def;
    buildWidget(id, def);
}

const clickStats = { peakL: 0, peakR: 0, sumL: 0, sumR: 0, nL: 0, nR: 0, idle: 0 };
const pingHistory = [];

setInterval(() => {
    const l = cps('LMB');
    const r = cps('RMB');

    if (l || r) {
        clickStats.idle = 0;
        clickStats.peakL = Math.max(clickStats.peakL, l);
        clickStats.peakR = Math.max(clickStats.peakR, r);
        if (l) { clickStats.sumL += l; clickStats.nL++; }
        if (r) { clickStats.sumR += r; clickStats.nR++; }
    } else if (++clickStats.idle > 66) {
        Object.assign(clickStats, { peakL: 0, peakR: 0, sumL: 0, sumR: 0, nL: 0, nR: 0 });
    }

    const avgL = clickStats.nL ? (clickStats.sumL / clickStats.nL).toFixed(1) : '0';
    const avgR = clickStats.nR ? (clickStats.sumR / clickStats.nR).toFixed(1) : '0';

    setField('cpsPeak', `${clickStats.peakL} | ${clickStats.peakR}`);
    setField('cpsAvg', `${avgL} | ${avgR}`);
    setField('notes', (state.widgets.notes && state.widgets.notes.text) || 'Notes');
}, 150);

setInterval(() => {
    const ping = state.stats && state.stats.ping;
    if (typeof ping === 'number') pingHistory.push(ping);
    while (pingHistory.length > 30) pingHistory.shift();

    const line = hudEls.pinggraph && hudEls.pinggraph.querySelector('polyline');
    if (!line || pingHistory.length < 2) return;

    const max = Math.max(100, ...pingHistory);
    line.setAttribute('points', pingHistory
        .map((value, i) => `${(i / 29) * 120},${34 - (value / max) * 32}`)
        .join(' '));
}, 2500);

applyState();
/* ===== BATCH 2: roblox usage, crosshair options, profiles ===== */

const EXTRA2 = {
    robloxstats: {
        title: 'Roblox usage',
        desc: 'CPU and RAM used by the Roblox process.',
        html: `<div class="stat-col">
                <div class="stat"><span class="stat-value" data-f="rbxCpu">--</span><span class="stat-label">RBX CPU</span></div>
                <div class="stat"><span class="stat-value" data-f="rbxRam">--</span><span class="stat-label">RBX RAM</span></div>
            </div>`
    }
};

for (const [id, def] of Object.entries(EXTRA2)) {
    WIDGETS[id] = def;
    buildWidget(id, def);
}

setInterval(() => {
    const s = state.stats || {};
    setField('rbxCpu', s.robloxCpu == null ? '--' : s.robloxCpu + '%');
    setField('rbxRam', s.robloxRam == null
        ? '--'
        : (s.robloxRam >= 1024 ? (s.robloxRam / 1024).toFixed(1) + ' GB' : s.robloxRam + ' MB'));
}, 500);

/* ---------- Crosshair options ---------- */

const xhOpts = document.querySelector('[data-card="crosshair"] .mod-opts');
const xh = hudEls.crosshair.querySelector('.xh');

xhOpts.querySelector('[data-variant]').insertAdjacentHTML('beforeend',
    '<option value="tcross">T-cross</option><option value="xshape">X shape</option>');

xhOpts.insertAdjacentHTML('beforeend', `
    <div class="opt"><span>Gap</span>
        <span class="opt-range"><input type="range" min="0" max="16" step="1" data-xgap><output data-xgap-out>6</output></span></div>
    <div class="opt"><span>Thickness</span>
        <span class="opt-range"><input type="range" min="1" max="6" step="0.5" data-xthick><output data-xthick-out>2.5</output></span></div>
    <div class="opt"><span>Flash on click</span>
        <label class="switch small"><input type="checkbox" data-xflash><span class="slider"></span></label></div>`);

xh.insertAdjacentHTML('beforeend', '<path class="xh-t"/><path class="xh-x"/>');

function drawCrosshair() {
    const cfg = state.widgets.crosshair;
    if (!cfg) return;

    const g = Number.isFinite(cfg.gap) ? cfg.gap : 6;
    const t = Number.isFinite(cfg.thickness) ? cfg.thickness : 2.5;
    const a = 24 - g;
    const b = 24 + g;
    const o = 12;

    const top = `M24 ${a - o}v${o}`;
    const bottom = `M24 ${b}v${o}`;
    const left = `M${a - o} 24h${o}`;
    const right = `M${b} 24h${o}`;

    const d = Math.round(g * 0.7);
    const s = 8;
    const xShape =
        `M${24 - d - s} ${24 - d - s}l${s} ${s}` +
        `M${24 + d + s} ${24 - d - s}l${-s} ${s}` +
        `M${24 - d - s} ${24 + d + s}l${s} ${-s}` +
        `M${24 + d + s} ${24 + d + s}l${-s} ${-s}`;

    xh.querySelector('.xh-cross').setAttribute('d', top + bottom + left + right);
    xh.querySelector('.xh-t').setAttribute('d', bottom + left + right);
    xh.querySelector('.xh-x').setAttribute('d', xShape);
    xh.querySelectorAll('path, circle').forEach(el => { el.style.strokeWidth = t; });

    const gap = xhOpts.querySelector('[data-xgap]');
    const thick = xhOpts.querySelector('[data-xthick]');
    if (document.activeElement !== gap) gap.value = g;
    if (document.activeElement !== thick) thick.value = t;
    xhOpts.querySelector('[data-xgap-out]').textContent = g;
    xhOpts.querySelector('[data-xthick-out]').textContent = t;
    xhOpts.querySelector('[data-xflash]').checked = Boolean(cfg.flash);
}

const applyStateBase = applyState;
applyState = function () {
    applyStateBase();
    drawCrosshair();
};

document.addEventListener('input', (event) => {
    const gap = event.target.closest('[data-xgap]');
    const thick = event.target.closest('[data-xthick]');

    if (gap) update({ crosshair: { gap: Number(gap.value) } });
    if (thick) update({ crosshair: { thickness: Number(thick.value) } });
});

document.addEventListener('change', (event) => {
    const flash = event.target.closest('[data-xflash]');
    if (flash) update({ crosshair: { flash: flash.checked } });
});

let lastFlashClick = 0;

(function flashLoop() {
    const cfg = state.widgets.crosshair;
    const list = clicks.LMB;
    const last = list.length ? list[list.length - 1] : 0;

    if (cfg && cfg.flash && last && last !== lastFlashClick) {
        lastFlashClick = last;
        xh.classList.add('flash');
        setTimeout(() => xh.classList.remove('flash'), 90);
    }

    requestAnimationFrame(flashLoop);
})();

/* ---------- Profiles ---------- */

const profileRow = document.createElement('div');
profileRow.className = 'menu-actions';
profileRow.innerHTML =
    '<span class="menu-hint" style="margin:0">Profiles</span>' +
    [1, 2, 3].map(n => `<button class="menu-btn" data-pload="${n}">Load ${n}</button>`).join('') +
    [1, 2, 3].map(n => `<button class="menu-btn" data-psave="${n}">Save ${n}</button>`).join('');

document.querySelector('.menu-actions').after(profileRow);

profileRow.addEventListener('click', async (event) => {
    const load = event.target.closest('[data-pload]');
    const save = event.target.closest('[data-psave]');
    const button = load || save;
    if (!button) return;

    const original = button.textContent;
    let result;

    if (save) {
        flush();
        result = await window.overlayExtra.saveProfile(Number(save.dataset.psave));
    } else {
        result = await window.overlayExtra.loadProfile(Number(load.dataset.pload));

        if (result && result.state) {
            pending = {};
            clearTimeout(saveTimer);
            state = { ...state, ...result.state };
            applyState();
        }
    }

    button.textContent = result && result.success
        ? (save ? 'Saved!' : 'Loaded!')
        : (result && result.error) || 'Error';

    setTimeout(() => { button.textContent = original; }, 1200);
});

applyState();
/* ===== PROFILES v2: names, pencil rename, auto-save ===== */

profileRow.remove();

const PROFILE_SLOTS = [1, 2, 3];
const PENCIL = '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

const profileStore = {
    get(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
    }
};

let profileNames = profileStore.get('emnity.profileNames', {});
let activeProfile = profileStore.get('emnity.activeProfile', null);
if (!PROFILE_SLOTS.includes(activeProfile)) activeProfile = null;
let renamingProfile = null;

const profileStyle = document.createElement('style');
profileStyle.textContent = `
.profiles { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 22px; flex: 0 0 auto; }
.profiles-label { font-size: 12px; font-weight: 700; color: #8a889d; }
.profiles-hint { margin-left: auto; font-size: 12px; color: #8a889d; }
.profile { display: flex; align-items: stretch; border: 1px solid #ffffff1c; border-radius: 10px; background: #ffffff0a; overflow: hidden; }
.profile.active { border-color: #a57aff; background: rgba(139, 92, 246, .18); }
.profile-name { font: inherit; font-size: 13px; font-weight: 700; color: #e6dcff; background: none; border: 0; padding: 10px 14px; cursor: pointer; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.profile-name:hover { background: #ffffff12; }
.profile-edit { display: grid; place-items: center; width: 34px; border: 0; border-left: 1px solid #ffffff14; background: none; color: #b99cff; cursor: pointer; }
.profile-edit:hover { background: #ffffff12; color: #fff; }
.profile-edit svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.profile .field { width: 140px; border: 0; border-radius: 0; padding: 10px 12px; }
`;
document.head.appendChild(profileStyle);

const profilesEl = document.createElement('div');
profilesEl.className = 'profiles';
document.querySelector('.menu-actions').after(profilesEl);

function profileName(n) {
    return profileNames[n] || `Profile ${n}`;
}

function commitRename(n, value) {
    if (renamingProfile !== n) return;
    renamingProfile = null;

    const clean = String(value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20);
    if (clean) profileNames[n] = clean; else delete profileNames[n];

    profileStore.set('emnity.profileNames', profileNames);
    renderProfiles();
}

function renderProfiles() {
    profilesEl.textContent = '';

    const label = document.createElement('span');
    label.className = 'profiles-label';
    label.textContent = 'Profiles';
    profilesEl.appendChild(label);

    for (const n of PROFILE_SLOTS) {
        const box = document.createElement('div');
        box.className = 'profile' + (activeProfile === n ? ' active' : '');

        if (renamingProfile === n) {
            const input = document.createElement('input');
            input.className = 'field';
            input.maxLength = 20;
            input.value = profileName(n);

            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') commitRename(n, input.value);
            });
            input.addEventListener('blur', () => commitRename(n, input.value));

            box.appendChild(input);
            setTimeout(() => { input.focus(); input.select(); }, 0);
        } else {
            const pick = document.createElement('button');
            pick.className = 'profile-name';
            pick.dataset.pselect = n;
            pick.textContent = profileName(n);

            const edit = document.createElement('button');
            edit.className = 'profile-edit';
            edit.dataset.pedit = n;
            edit.setAttribute('aria-label', 'Rename profile');
            edit.innerHTML = PENCIL;

            box.append(pick, edit);
        }

        profilesEl.appendChild(box);
    }

    const hint = document.createElement('span');
    hint.className = 'profiles-hint';
    hint.textContent = activeProfile
        ? `Auto-saving to ${profileName(activeProfile)}`
        : 'Pick a profile to start auto-saving';
    profilesEl.appendChild(hint);
}

async function selectProfile(n) {
    flush();

    const result = await window.overlayExtra.loadProfile(n);

    if (result && result.state) {
        pending = {};
        clearTimeout(saveTimer);
        state = { ...state, ...result.state };
        applyState();
    } else if (result && result.error === 'Empty slot') {
        // A new profile starts from your current layout
        await window.overlayExtra.saveProfile(n);
    } else {
        return;
    }

    activeProfile = n;
    profileStore.set('emnity.activeProfile', n);
    renderProfiles();
}

profilesEl.addEventListener('click', (event) => {
    const pick = event.target.closest('[data-pselect]');
    const edit = event.target.closest('[data-pedit]');

    if (pick) selectProfile(Number(pick.dataset.pselect));

    if (edit) {
        renamingProfile = Number(edit.dataset.pedit);
        renderProfiles();
    }
});

// Auto-save: whenever edits are written, copy them into the active profile
const flushBase = flush;
flush = function () {
    const hadEdits = Object.keys(pending).length > 0;
    flushBase();

    if (hadEdits && activeProfile) {
        window.overlayExtra.saveProfile(activeProfile);
    }
};

renderProfiles();
/* ===== EXTRA KEYS MOD ===== */

const EXTRA3 = {
    extrakeys: {
        title: 'Extra keys',
        desc: 'Ctrl, E, Q, R, F and number keys 1-5. Can connect to your WASD on any side.',
        html: `
            <div class="ks">
                <div class="ks-row">
                    <span class="key mini" data-key="Ctrl">Ctrl</span><span class="key mini" data-key="E">E</span>
                    <span class="key mini" data-key="Q">Q</span><span class="key mini" data-key="R">R</span>
                    <span class="key mini" data-key="F">F</span>
                </div>
                <div class="ks-row">
                    <span class="key mini" data-key="1">1</span><span class="key mini" data-key="2">2</span>
                    <span class="key mini" data-key="3">3</span><span class="key mini" data-key="4">4</span>
                    <span class="key mini" data-key="5">5</span>
                </div>
            </div>`
    }
};

for (const [id, def] of Object.entries(EXTRA3)) {
    WIDGETS[id] = def;
    buildWidget(id, def);
}

hudEls.extrakeys.querySelectorAll('[data-key]').forEach(key => {
    (keyEls[key.dataset.key] = keyEls[key.dataset.key] || []).push(key);
});

const ekStyle = document.createElement('style');
ekStyle.textContent = `
.hud .key.mini { width: 34px; height: 34px; font-size: 11px; }
.hud[data-attach="top"] .hud-body { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
.hud[data-attach="bottom"] .hud-body { border-top-left-radius: 0; border-top-right-radius: 0; }
.hud[data-attach="left"] .hud-body { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.hud[data-attach="right"] .hud-body { border-top-left-radius: 0; border-bottom-left-radius: 0; }
.hud[data-join="top"] .hud-body { border-top-left-radius: 0; border-top-right-radius: 0; }
.hud[data-join="bottom"] .hud-body { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
.hud[data-join="left"] .hud-body { border-top-left-radius: 0; border-bottom-left-radius: 0; }
.hud[data-join="right"] .hud-body { border-top-right-radius: 0; border-bottom-right-radius: 0; }
`;
document.head.appendChild(ekStyle);

document.querySelector('[data-card="extrakeys"] .mod-opts').insertAdjacentHTML('beforeend', `
    <div class="opt"><span>Connect to WASD</span>
        <select class="select" data-ekattach>
            <option value="none">Off (free placement)</option>
            <option value="top">Above WASD</option>
            <option value="bottom">Below WASD</option>
            <option value="left">Left of WASD</option>
            <option value="right">Right of WASD</option>
        </select></div>`);

document.addEventListener('change', (event) => {
    const select = event.target.closest('[data-ekattach]');
    if (select) update({ extrakeys: { attach: select.value } });
});

function attachExtraKeys() {
    const ek = hudEls.extrakeys;
    const ks = hudEls.keystrokes;
    const ec = state.widgets.extrakeys;
    const kc = state.widgets.keystrokes;
    if (!ek || !ks || !ec || !kc) return;

    const side = ec.attach || 'none';
    const joined = side !== 'none' && ec.enabled && kc.enabled;

    ek.dataset.attach = joined ? side : 'none';
    ks.dataset.join = joined ? side : 'none';
    if (!joined) return;

    const s = parseFloat(ks.style.getPropertyValue('--scale')) || kc.scale || 1;
    ek.style.setProperty('--scale', s);

    const kw = ks.offsetWidth * s;
    const kh = ks.offsetHeight * s;
    const ew = ek.offsetWidth * s;
    const eh = ek.offsetHeight * s;
    const kl = ks.offsetLeft;
    const kt = ks.offsetTop;

    let left = kl;
    let top = kt;

    if (side === 'top') { left = kl + (kw - ew) / 2; top = kt - eh; }
    if (side === 'bottom') { left = kl + (kw - ew) / 2; top = kt + kh; }
    if (side === 'left') { left = kl - ew; top = kt + (kh - eh) / 2; }
    if (side === 'right') { left = kl + kw; top = kt + (kh - eh) / 2; }

    ek.style.left = Math.round(clampBox(left, 0, innerWidth - ew)) + 'px';
    ek.style.top = Math.round(clampBox(top, 0, innerHeight - eh)) + 'px';
}

const placeHudBeforeEk = placeHud;
placeHud = function (id) {
    placeHudBeforeEk(id);
    if (id === 'extrakeys' || id === 'keystrokes') attachExtraKeys();
};

const applyStateBeforeEk = applyState;
applyState = function () {
    applyStateBeforeEk();

    const cfg = state.widgets.extrakeys;
    if (cfg) setIfIdle(document.querySelector('[data-ekattach]'), cfg.attach || 'none');
    attachExtraKeys();
};

// Extra keys follow the WASD while you drag or resize it
document.addEventListener('pointermove', () => {
    if (drag && drag.id === 'keystrokes') attachExtraKeys();
});

// While connected, the extra keys can't be dragged or resized on their own
function ekIsJoined(event) {
    const hud = event.target.closest && event.target.closest('.hud');
    return state.mode === 'edit' && hud && hud.dataset.id === 'extrakeys'
        && hud.dataset.attach && hud.dataset.attach !== 'none';
}

window.addEventListener('pointerdown', (event) => {
    if (ekIsJoined(event) && !event.target.closest('.hud-opt')) event.stopImmediatePropagation();
}, true);

window.addEventListener('wheel', (event) => {
    if (ekIsJoined(event)) event.stopImmediatePropagation();
}, true);

applyState();