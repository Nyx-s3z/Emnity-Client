const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let apps = [];
let searchTerm = '';
let toastTimeout;

/* =========================================================
   INTRO SPLASH
   ========================================================= */

window.addEventListener('load', () => {
    setTimeout(() => {
        $('splash').classList.add('done');
        setTimeout(() => $('splash').remove(), 800);
    }, reduceMotion ? 100 : 1900);
});

/* =========================================================
   STARFIELD BACKGROUND
   ========================================================= */

(function starfield() {
    const canvas = $('stars');
    const ctx = canvas.getContext('2d');
    let width, height, dpr, stars = [], shooting = null;
    let mouseX = 0, mouseY = 0, nextShot = performance.now() + 5000;

    function resize() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const count = Math.min(220, Math.floor((width * height) / 9000));
        stars = Array.from({ length: count }, () => ({
            x: Math.random() * width,
            y: Math.random() * height,
            z: 0.25 + Math.random() * 0.75,
            phase: Math.random() * Math.PI * 2
        }));
    }

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', (event) => {
        mouseX = (event.clientX / width - 0.5);
        mouseY = (event.clientY / height - 0.5);
    });

    function frame(time) {
        ctx.clearRect(0, 0, width, height);

        for (const star of stars) {
            star.y -= 0.06 * star.z;
            if (star.y < -2) { star.y = height + 2; star.x = Math.random() * width; }

            const x = star.x - mouseX * 24 * star.z;
            const y = star.y - mouseY * 24 * star.z;
            const twinkle = 0.45 + 0.55 * Math.sin(time / 900 + star.phase);

            ctx.globalAlpha = (0.25 + star.z * 0.6) * twinkle;
            ctx.fillStyle = star.z > 0.8 ? '#cdb6ff' : '#ffffff';
            ctx.beginPath();
            ctx.arc(x, y, star.z * 1.3, 0, Math.PI * 2);
            ctx.fill();
        }

        // Occasional shooting star
        if (!shooting && time > nextShot) {
            shooting = {
                x: Math.random() * width * 0.8,
                y: Math.random() * height * 0.4,
                life: 0
            };
            nextShot = time + 6000 + Math.random() * 7000;
        }

        if (shooting) {
            shooting.life += 0.02;
            const length = 120;
            const x = shooting.x + shooting.life * 500;
            const y = shooting.y + shooting.life * 260;
            const gradient = ctx.createLinearGradient(x, y, x - length, y - length * 0.52);
            gradient.addColorStop(0, '#d9c6ff');
            gradient.addColorStop(1, 'transparent');

            ctx.globalAlpha = Math.max(0, 1 - shooting.life);
            ctx.strokeStyle = gradient;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - length, y - length * 0.52);
            ctx.stroke();

            if (shooting.life >= 1) shooting = null;
        }

        ctx.globalAlpha = 1;
        if (!document.hidden) requestAnimationFrame(frame);
    }

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) requestAnimationFrame(frame);
    });

    resize();
    if (reduceMotion) { frame(0); return; }
    requestAnimationFrame(frame);
})();

/* =========================================================
   TOASTS
   ========================================================= */

function showToast(message, type = '') {
    const toast = $('toast');
    toast.textContent = message;
    toast.className = 'toast ' + type;

    // Force reflow so the animation replays when toasts are back to back
    void toast.offsetWidth;
    toast.classList.add('show');

    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toast.classList.remove('show'), 2800);
}

/* =========================================================
   CLOCK & GREETING
   ========================================================= */

function updateClock() {
    $('clock').textContent = new Date().toLocaleTimeString([], {
        hour: 'numeric', minute: '2-digit', hour12: true
    });
}

function greetingText() {
    const hour = new Date().getHours();
    return hour < 5 ? 'Still up' :
           hour < 12 ? 'Good morning' :
           hour < 18 ? 'Good afternoon' : 'Good evening';
}

updateClock();
setInterval(updateClock, 1000);

/* =========================================================
   NAVIGATION
   ========================================================= */

const pageNames = { home: 'Home', games: 'Games', recent: 'Recent', apps: 'Apps', focus: 'Focus', settings: 'Settings' };

function moveIndicator(button) {
    $('nav-indicator').style.transform = `translateY(${button.offsetTop}px)`;
}

function navigate(page) {
    const target = $('page-' + page);
    if (!target) return;

    document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
    target.classList.add('active');

    document.querySelectorAll('.nav-item').forEach(el => {
        const active = el.dataset.page === page;
        el.classList.toggle('active', active);
        if (active) moveIndicator(el);
    });

    $('page-name').textContent = pageNames[page] || page;
    document.querySelector('.main-content').scrollTo({ top: 0 });
}

document.querySelectorAll('.nav-item').forEach(button => {
    button.addEventListener('click', () => navigate(button.dataset.page));
});

document.querySelectorAll('[data-goto]').forEach(button => {
    button.addEventListener('click', () => navigate(button.dataset.goto));
});

window.addEventListener('resize', () => {
    const active = document.querySelector('.nav-item.active');
    if (active) moveIndicator(active);
});

moveIndicator(document.querySelector('.nav-item.active'));

/* =========================================================
   CARD GLOW (follows the cursor) & BUTTON RIPPLE
   ========================================================= */

document.addEventListener('pointermove', (event) => {
    const card = event.target.closest('.glow-card');
    if (!card) return;

    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', (event.clientX - rect.left) + 'px');
    card.style.setProperty('--my', (event.clientY - rect.top) + 'px');
});

document.addEventListener('pointerdown', (event) => {
    const button = event.target.closest('.btn, .launch-btn, .play-mini');
    if (!button || reduceMotion) return;

    const rect = button.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const dot = document.createElement('span');

    dot.className = 'ripple';
    dot.style.width = dot.style.height = size + 'px';
    dot.style.left = (event.clientX - rect.left - size / 2) + 'px';
    dot.style.top = (event.clientY - rect.top - size / 2) + 'px';

    button.appendChild(dot);
    dot.addEventListener('animationend', () => dot.remove());
});

/* =========================================================
   COUNT-UP NUMBERS
   ========================================================= */

function countTo(element, target) {
    const start = Number(element.textContent) || 0;

    if (reduceMotion || start === target) {
        element.textContent = target;
        return;
    }

    const duration = 600;
    const began = performance.now();

    function step(now) {
        const t = Math.min((now - began) / duration, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        element.textContent = Math.round(start + (target - start) * eased);
        if (t < 1) requestAnimationFrame(step);
    }

    requestAnimationFrame(step);
}

/* =========================================================
   APPLICATION LIBRARY
   ========================================================= */

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function symbolFor(item) {
    return item.icon
        ? `<img src="${item.icon}" alt="">`
        : escapeHTML(item.name.charAt(0).toUpperCase());
}

function renderApps() {
    countTo($('app-count'), apps.length);

    if (!apps.length) {
        $('apps-container').innerHTML =
            '<div class="empty-state">No apps yet. Click + Add application, or drop an .exe onto this window.</div>';
        return;
    }

    const filtered = apps.filter(item => item.name.toLowerCase().includes(searchTerm));

    if (!filtered.length) {
        $('apps-container').innerHTML = '<div class="empty-state">No apps match your search.</div>';
        return;
    }

    $('apps-container').innerHTML = filtered.map((item, index) => `
        <div class="app-card glow-card" style="--i:${index}" data-card="${escapeHTML(item.id)}">
            <div class="app-card-top"><div class="app-symbol">${symbolFor(item)}</div></div>
            <div class="app-name">${escapeHTML(item.name)}</div>
            <div class="app-path" title="${escapeHTML(item.path)}">${escapeHTML(item.path)}</div>
            <div class="app-card-actions">
                <button class="launch-btn" data-launch="${escapeHTML(item.id)}">Launch</button>
                <button class="remove-btn" data-remove="${escapeHTML(item.id)}">Remove</button>
            </div>
        </div>`).join('');
}

async function loadApps() {
    try {
        apps = await window.nova.getApps();
        renderApps();
    } catch {
        showToast('Could not load your applications.', 'error');
    }
}

async function handleAddResult(result) {
    if (!result || result.canceled) return;

    if (result.error) {
        showToast(result.error, 'error');
        return;
    }

    await loadApps();
    showToast('Application added.', 'success');
}

$('add-app').addEventListener('click', async () => {
    try {
        await handleAddResult(await window.nova.addApp());
    } catch {
        showToast('Could not add application.', 'error');
    }
});

$('search').addEventListener('input', (event) => {
    searchTerm = event.target.value.trim().toLowerCase();
    renderApps();
});

document.addEventListener('click', async (event) => {
    const launchButton = event.target.closest('[data-launch]');
    const removeButton = event.target.closest('[data-remove]');

    if (launchButton) {
        launchButton.disabled = true;
        launchButton.textContent = 'Launching...';

        try {
            const result = await window.nova.launchApp(launchButton.dataset.launch);
            if (result.error) showToast(result.error, 'error');
            else showToast('Application launched.', 'success');
        } catch {
            showToast('Could not launch application.', 'error');
        }

        setTimeout(() => {
            launchButton.disabled = false;
            launchButton.textContent = 'Launch';
        }, 900);
    }

    if (removeButton) {
        const id = removeButton.dataset.remove;
        const card = document.querySelector(`[data-card="${CSS.escape(id)}"]`);

        if (card) {
            card.classList.add('removing');
            await new Promise(resolve => setTimeout(resolve, 330));
        }

        const result = await window.nova.removeApp(id);

        if (result.success) {
            await loadApps();
            showToast('Application removed.');
        }
    }
});

loadApps();

/* =========================================================
   DRAG & DROP .EXE FILES
   ========================================================= */

let dragDepth = 0;

window.addEventListener('dragenter', (event) => {
    event.preventDefault();
    dragDepth++;
    $('drop-zone').classList.add('show');
});

window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) $('drop-zone').classList.remove('show');
});

window.addEventListener('dragover', (event) => event.preventDefault());

window.addEventListener('drop', async (event) => {
    event.preventDefault();
    dragDepth = 0;
    $('drop-zone').classList.remove('show');

    const files = [...event.dataTransfer.files];
    if (!files.length) return;

    for (const file of files) {
        try {
            await handleAddResult(await window.nova.addAppFromFile(file));
        } catch {
            showToast('Could not add that file.', 'error');
        }
    }
});

/* =========================================================
   GAMES
   ========================================================= */

let games = [];
let selectedId = null;

try { selectedId = localStorage.getItem('nova.selected'); } catch { /* ignore */ }

function formatCount(value) {
    if (typeof value !== 'number') return null;
    if (value >= 1e9) return (value / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (value >= 1e6) return (value / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (value >= 1e3) return (value / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(value);
}

function sortedGames() {
    return [...games].sort((a, b) =>
        (b.favorite - a.favorite) ||
        ((b.lastPlayed || 0) - (a.lastPlayed || 0)) ||
        ((a.addedAt || 0) - (b.addedAt || 0))
    );
}

function selectedGame() {
    return games.find(game => game.id === selectedId) ||
           sortedGames().find(game => game.lastPlayed) ||
           sortedGames()[0] || null;
}

function gameCard(game, index, recent) {
    const live = formatCount(game.playing);
    const cover = game.icon
        ? `<img src="${escapeHTML(game.icon)}" alt="">`
        : escapeHTML(game.name.charAt(0).toUpperCase());
    const isSelected = selectedGame() && selectedGame().id === game.id;

    return `
        <div class="game-card glow-card ${isSelected ? 'selected' : ''}" style="--i:${index}"
             data-game="${escapeHTML(game.id)}">
            <div class="game-cover">
                ${cover}
                ${live ? `<div class="game-live"><i></i>${live} playing</div>` : ''}
                <button class="game-fav ${game.favorite ? 'on' : ''}" data-fav="${escapeHTML(game.id)}"
                        aria-label="Favorite">
                    <svg viewBox="0 0 24 24"><path d="M12 2l3 6.9 7.5.7-5.7 5 1.7 7.4L12 18l-6.5 4 1.7-7.4-5.7-5 7.5-.7z"/></svg>
                </button>
            </div>
            <div class="game-body">
                <div class="game-name" title="${escapeHTML(game.name)}">${escapeHTML(game.name)}</div>
                ${recent === true ? `<div class="game-meta">${escapeHTML(metaText(game))}</div>` : ''}
                <div class="game-actions">
                    <button class="play-mini" data-play="${escapeHTML(game.id)}">Play</button>
                    ${recent === true
                        ? `<button class="game-remove" data-forget="${escapeHTML(game.id)}">Forget</button>`
                        : `<button class="game-remove" data-remove-game="${escapeHTML(game.id)}">Remove</button>`}
                </div>
            </div>
        </div>`;
}

function timeAgo(timestamp) {
    const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (seconds < 60) return 'just now';

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;

    return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function metaText(game) {
    const count = game.playCount || 0;
    return 'Played ' + timeAgo(game.lastPlayed) +
        (count ? ` · ${count} launch${count === 1 ? '' : 'es'}` : '');
}

function renderRecent() {
    const list = games
        .filter(game => game.lastPlayed)
        .sort((a, b) => b.lastPlayed - a.lastPlayed);

    $('clear-recent').hidden = !list.length;

    $('recent-container').innerHTML = list.length
        ? list.map((game, index) => gameCard(game, index, true)).join('')
        : '<div class="empty-state">Nothing here yet. Games you play in Roblox will show up here.</div>'; 
}

setInterval(renderRecent, 60000);

let displayName = '';

const ROBLOX_CDN = /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i;
const PLAY_ICON = '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>';
const STAR_ICON = '<svg viewBox="0 0 24 24"><path d="M12 2l3 6.9 7.5.7-5.7 5 1.7 7.4L12 18l-6.5 4 1.7-7.4-5.7-5 7.5-.7z"/></svg>';

// Blurred artwork behind tiles and the banner (only Roblox image hosts are allowed)
function setCovers(root) {
    root.querySelectorAll('[data-cover]').forEach(el => {
        const url = el.dataset.cover;
        if (ROBLOX_CDN.test(url)) el.style.backgroundImage = `url("${url}")`;
    });
}

function miniIcon(game) {
    return game.icon
        ? `<img src="${escapeHTML(game.icon)}" alt="">`
        : escapeHTML(game.name.charAt(0).toUpperCase());
}

function homeTile(game, index, kind) {
    const live = formatCount(game.playing);
    const selected = selectedGame() && selectedGame().id === game.id;

    const meta = kind === 'recent' && game.lastPlayed
        ? `Played ${timeAgo(game.lastPlayed)}`
        : (live ? `<span class="live">${live} playing</span>` : 'In your library');

    return `
        <div class="tile glow-card ${selected ? 'selected' : ''}" style="--i:${index}" data-game="${escapeHTML(game.id)}">
            <div class="tile-bg" data-cover="${escapeHTML(game.icon || '')}"></div>
            <div class="tile-shade"></div>
            <div class="tile-icon">${miniIcon(game)}</div>
            <button class="tile-fav ${game.favorite ? 'on' : ''}" data-fav="${escapeHTML(game.id)}" aria-label="Favorite">${STAR_ICON}</button>
            <div class="tile-info">
                <div class="tile-name" title="${escapeHTML(game.name)}">${escapeHTML(game.name)}</div>
                <div class="tile-meta">${meta}</div>
            </div>
            <button class="tile-play" data-play="${escapeHTML(game.id)}" aria-label="Play ${escapeHTML(game.name)}">${PLAY_ICON}</button>
        </div>`;
}

function renderHome() {
    const recent = games
        .filter(game => game.lastPlayed)
        .sort((a, b) => b.lastPlayed - a.lastPlayed)
        .slice(0, 6);

    const favorites = games
        .filter(game => game.favorite)
        .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0))
        .slice(0, 6);

    $('home-recent-count').textContent = recent.length ? `(${recent.length})` : '';
    $('home-favorites-count').textContent = favorites.length ? `(${favorites.length})` : '';

    $('home-recent').innerHTML = recent.length
        ? recent.map((game, index) => homeTile(game, index, 'recent')).join('')
        : '<div class="empty-state">Nothing here yet. Press play on a game and it shows up here.</div>';

    $('home-favorites').innerHTML = favorites.length
        ? favorites.map((game, index) => homeTile(game, index, 'favorite')).join('')
        : '<div class="empty-state">Tap the star on a game to pin it here.</div>';

    setCovers($('home-recent'));
    setCovers($('home-favorites'));

    renderSide();
}

function renderSide() {
    const mostPlayed = games
        .filter(game => game.playCount)
        .sort((a, b) => b.playCount - a.playCount)
        .slice(0, 5);

    $('most-played').innerHTML = mostPlayed.length
        ? mostPlayed.map(game => `
            <div class="mini-row" data-game="${escapeHTML(game.id)}">
                <div class="mini-icon">${miniIcon(game)}</div>
                <div class="mini-text">
                    <div class="mini-name">${escapeHTML(game.name)}</div>
                    <div class="mini-sub">${game.playCount} launch${game.playCount === 1 ? '' : 'es'}</div>
                </div>
                <button class="tile-play" style="position:static;width:30px;height:30px" data-play="${escapeHTML(game.id)}" aria-label="Play">${PLAY_ICON}</button>
            </div>`).join('')
        : '<div class="side-empty">Play a few games and your most played show up here.</div>';

    $('stat-games').textContent = games.filter(game => !game.autoDetected).length;
    $('stat-favorites').textContent = games.filter(game => game.favorite).length;
    $('stat-launches').textContent = games.reduce((sum, game) => sum + (game.playCount || 0), 0);
}

function renderLaunchMenu() {
    const list = sortedGames().slice(0, 10);
    const current = selectedGame();

    $('launch-menu').innerHTML = list.length
        ? list.map(game => `
            <button class="launch-option ${current && current.id === game.id ? 'current' : ''}" data-pick="${escapeHTML(game.id)}">
                <span class="mini-icon">${miniIcon(game)}</span>
                <span>${escapeHTML(game.name)}</span>
            </button>`).join('')
        : '<div class="side-empty" style="padding:10px">Add a game in the Games tab first.</div>';
}

function closeLaunchMenu() {
    $('launch-menu').hidden = true;
}

$('hero-caret').addEventListener('click', () => {
    const menu = $('launch-menu');

    if (menu.hidden) renderLaunchMenu();
    menu.hidden = !menu.hidden;
});

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeLaunchMenu();
});

function renderHero() {
    const game = selectedGame();
    const name = displayName || 'Player';

    $('greeting').textContent = `${greetingText()}, ${name}`;

    const icon = $('hero-icon');
    const chips = $('hero-chips');
    const subIcon = $('hero-sub-icon');
    const live = $('hero-live');
        const recentGame = games
        .filter(item => item.lastPlayed)
        .sort((a, b) => b.lastPlayed - a.lastPlayed)[0] || null;
    // The big button always launches Roblox itself
    $('hero-play-label').textContent = 'LAUNCH GAME';

    // Show the most recently played game underneath
    $('hero-sub').textContent = recentGame
        ? recentGame.name
        : 'No recent games';

    if (recentGame && recentGame.icon) {
        subIcon.src = recentGame.icon;
        subIcon.hidden = false;
    } else {
        subIcon.hidden = true;
    }
    if (!game) {
        $('hero-play-label').textContent = 'LAUNCH GAME';
        $('hero-sub').textContent = 'Choose a game';
        $('hero-name').textContent = 'No game selected';
        subIcon.hidden = true;
        icon.textContent = 'N';
        chips.innerHTML = '';
        live.hidden = true;
        $('hero-bg').style.backgroundImage = '';
        $('hero-floats').innerHTML = '';
        $('hero-fav').hidden = true;
        return;
    }

    $('hero-play-label').textContent = 'LAUNCH GAME';
    $('hero-sub').textContent = game.name;
    $('hero-name').textContent = game.name;
    $('hero-fav').hidden = false;
    $('hero-fav').dataset.fav = game.id;
    $('hero-fav').classList.toggle('on', Boolean(game.favorite));
    $('hero-fav-label').textContent = game.favorite ? 'Favorited' : 'Favorite';

    if (game.icon) {
        icon.innerHTML = `<img src="${escapeHTML(game.icon)}" alt="">`;
        subIcon.src = game.icon;
        subIcon.hidden = false;
    } else {
        icon.textContent = game.name.charAt(0).toUpperCase();
        subIcon.hidden = true;
    }

    // Blurred artwork behind the banner
    const bg = $('hero-bg');
    bg.dataset.cover = game.icon || '';
    bg.style.backgroundImage = '';
    setCovers($('hero'));

    // A few floating icons from the rest of your library
    const others = sortedGames().filter(item => item.id !== game.id && item.icon && ROBLOX_CDN.test(item.icon)).slice(0, 3);
    $('hero-floats').innerHTML = others
        .map((item, index) => `<img class="float-icon f${index + 1}" src="${escapeHTML(item.icon)}" alt="">`)
        .join('');

    const players = typeof game.playing === 'number' ? game.playing : null;
    live.hidden = players === null;
    if (players !== null) {
        live.innerHTML = `<i></i><span>${players.toLocaleString()} playing now</span>`;
    }

    const visits = formatCount(game.visits);

    chips.innerHTML =
        (visits ? `<span class="chip">${visits} visits</span>` : '') +
        (game.lastPlayed ? `<span class="chip">Played ${timeAgo(game.lastPlayed)}</span>` : '');
}

function renderGames() {
    const list = sortedGames();

    const libraryGames = list.filter(game => !game.autoDetected);

    $('games-container').innerHTML = libraryGames.length
        ? libraryGames.map((game, index) => gameCard(game, index, false)).join('')
        : '<div class="empty-state">No games yet. Paste a Roblox game link above to add one.</div>';

    renderRecent();
    renderHome();
    if (searchState === 'done') renderResults();
    renderHero();
}

async function loadGames() {
    try {
        games = await window.nova.getGames();
        renderGames();

        // Fetch names, icons and live player counts in the background
        games = await window.nova.refreshGames();
        renderGames();
    } catch {
        showToast('Could not load your games.', 'error');
    }
}

// Refresh the UI when the main process detects a Roblox session from its log.
window.nova.onGamesUpdated(async () => {
    try {
        games = await window.nova.getGames();
        renderGames();
    } catch { /* keep the current UI if a refresh fails */ }
});

async function playGame(id) {
    const game = games.find(item => item.id === id);
    if (!game) {
        showToast('That game could not be found in your library.', 'error');
        return;
    }

    // Save the selection without rerendering the cards before the click finishes.
    selectedId = id;
    try { localStorage.setItem('nova.selected', id); } catch { /* ignore */ }

    try {
        const result = await window.nova.launchGame(id);

        if (result.error) showToast(result.error, 'error');
        else showToast(`Launching ${game.name}...`, 'success');
    } catch {
        showToast('Could not launch the game.', 'error');
    }

    // The main process updates recent-play data after a successful launch.
    try {
        games = await window.nova.getGames();
        renderGames();
    } catch {
        // Keep the current cards visible if refreshing the library fails.
    }
}

function selectGame(id) {
    selectedId = id;
    try { localStorage.setItem('nova.selected', id); } catch { /* ignore */ }
    renderGames();
}

$('hero-play').addEventListener('click', async () => {
    const button = $('hero-play');
    const game = selectedGame();

    button.classList.add('loading');

    if (game) {
        await playGame(game.id);
    } else {
        try {
            const result = await window.nova.launchRoblox();
            if (result.error) showToast(result.error, 'error');
            else showToast('Roblox is starting.', 'success');
        } catch {
            showToast('Could not launch Roblox.', 'error');
        }
    }

    setTimeout(() => button.classList.remove('loading'), 1800);
});

/* ---------- Search ---------- */

let results = [];
let searchState = 'idle'; // idle | loading | done | error
let searchQuery = '';
let searchMessage = '';
let searchSeq = 0;
let searchTimer = null;

function looksLikeLink(text) {
    return /^\d{3,}$/.test(text) ||
        /roblox\.com\/(?:[a-z-]+\/)?games\/\d+/i.test(text) ||
        /placeId=\d+/i.test(text);
}

function renderResults() {
    const wrap = $('search-results-wrap');
    wrap.hidden = searchState === 'idle';
    if (searchState === 'idle') return;

    $('search-title').textContent = searchState === 'loading'
        ? `Searching for "${searchQuery}"...`
        : `Results for "${searchQuery}"`;

    const grid = $('search-results');

    if (searchState === 'loading') {
        grid.innerHTML = '<div class="result-card skeleton"></div>'.repeat(6);
        return;
    }

    if (searchState === 'error') {
        grid.innerHTML = `<div class="empty-state">${escapeHTML(searchMessage)}</div>`;
        return;
    }

    if (!results.length) {
        grid.innerHTML = '<div class="empty-state">No games found. Try different words.</div>';
        return;
    }

    grid.innerHTML = results.map((item, index) => {
        const added = games.some(game => game.placeId === item.placeId);
        const live = formatCount(item.playing);

        const stats =
            (live ? `<span class="live">${live} playing</span>` : '') +
            (item.rating != null ? `<span>${item.rating}% liked</span>` : '');

        const icon = item.icon
            ? `<img src="${escapeHTML(item.icon)}" alt="">`
            : escapeHTML(item.name.charAt(0).toUpperCase());

        return `
            <div class="result-card" style="--i:${index}">
                <div class="result-icon">${icon}</div>
                <div class="result-info">
                    <div class="result-name" title="${escapeHTML(item.name)}">${escapeHTML(item.name)}</div>
                    <div class="result-meta">${stats}</div>
                </div>
                <button class="btn ${added ? 'ghost' : 'primary'} result-add"
                        data-add="${escapeHTML(item.placeId)}" ${added ? 'disabled' : ''}>
                    ${added ? 'Added' : 'Add'}
                </button>
            </div>`;
    }).join('');
}

async function runSearch(query) {
    const seq = ++searchSeq;

    searchQuery = query;
    searchState = 'loading';
    renderResults();

    try {
        const response = await window.nova.searchGames(query);
        if (seq !== searchSeq) return; // a newer search replaced this one

        if (response.error) {
            searchState = 'error';
            searchMessage = response.error;
        } else {
            searchState = 'done';
            results = response.results;
        }
    } catch {
        if (seq !== searchSeq) return;
        searchState = 'error';
        searchMessage = 'Search failed. Try again.';
    }

    renderResults();
}

function resetSearch() {
    searchSeq++;
    clearTimeout(searchTimer);
    searchState = 'idle';
    results = [];
    renderResults();
}

function clearGameInput() {
    $('game-input').value = '';
    $('search-clear').hidden = true;
    $('add-game').textContent = 'Search';
    resetSearch();
    $('game-input').focus();
}

// Adds a game from a search result, a pasted link, or a place ID
async function addGame(value, button) {
    button.classList.add('loading');
    let added = false;

    try {
        const result = await window.nova.addGame(value);

        if (result.error) {
            showToast(result.error, 'error');
        } else {
            added = true;
            games = await window.nova.getGames();
            selectedId = result.game.id;
            try { localStorage.setItem('nova.selected', selectedId); } catch { /* ignore */ }
            renderGames();
            showToast(`Added ${result.game.name}.`, 'success');
        }
    } catch {
        showToast('Could not add that game.', 'error');
    }

    button.classList.remove('loading');
    return added;
}

async function submitGameInput() {
    const input = $('game-input');
    const value = input.value.trim();

    if (!value) { input.focus(); return; }

    if (looksLikeLink(value)) {
        if (await addGame(value, $('add-game'))) clearGameInput();
    } else if (value.length >= 2) {
        clearTimeout(searchTimer);
        runSearch(value);
    }
}

$('game-input').addEventListener('input', (event) => {
    const value = event.target.value.trim();

    clearTimeout(searchTimer);
    $('search-clear').hidden = !value;
    $('add-game').textContent = looksLikeLink(value) ? 'Add game' : 'Search';

    if (!value || looksLikeLink(value)) { resetSearch(); return; }
    if (value.length < 2) return;

    searchTimer = setTimeout(() => runSearch(value), 450);
});

$('game-input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') submitGameInput();
    if (event.key === 'Escape') clearGameInput();
});

$('add-game').addEventListener('click', submitGameInput);
$('search-clear').addEventListener('click', clearGameInput);

$('clear-recent').addEventListener('click', async () => {
    await window.nova.clearRecent();
    games = await window.nova.getGames();
    renderGames();
    showToast('Recent history cleared.');
});

document.addEventListener('click', async (event) => {
    const playButton = event.target.closest('[data-play]');
    const favButton = event.target.closest('[data-fav]');
    const removeButton = event.target.closest('[data-remove-game]');
    const addButton = event.target.closest('[data-add]');
    const pickButton = event.target.closest('[data-pick]');

    if (!event.target.closest('#launch-split')) closeLaunchMenu();

    if (pickButton) {
        selectGame(pickButton.dataset.pick);
        closeLaunchMenu();
        return;
    }

    const forgetButton = event.target.closest('[data-forget]');
    const card = event.target.closest('[data-game]');

    if (addButton) {
        await addGame(addButton.dataset.add, addButton);
        return;
    }

    if (forgetButton) {
        await window.nova.forgetRecent(forgetButton.dataset.forget);
        games = await window.nova.getGames();
        renderGames();
        return;
    }

    if (playButton) {
        event.preventDefault();
        event.stopPropagation();
        await playGame(playButton.dataset.play);
        return;
    }

    if (favButton) {
        await window.nova.toggleFavorite(favButton.dataset.fav);
        games = await window.nova.getGames();
        renderGames();
        return;
    }

    if (removeButton) {
        const id = removeButton.dataset.removeGame;

        document.querySelectorAll(`[data-game="${CSS.escape(id)}"]`)
            .forEach(el => el.classList.add('removing'));
        await new Promise(resolve => setTimeout(resolve, 330));

        await window.nova.removeGame(id);
        if (selectedId === id) selectedId = null;
        games = await window.nova.getGames();
        renderGames();
        showToast('Game removed.');
        return;
    }

    if (card) selectGame(card.dataset.game);
});

// Keep player counts fresh while the launcher is open
setInterval(async () => {
    if (document.hidden) return;
    try { games = await window.nova.refreshGames(); renderGames(); } catch { /* ignore */ }
}, 90000);

loadGames();

/* =========================================================
   SETTINGS & ROBLOX STATUS
   ========================================================= */

async function loadSettings() {
    try {
        const settings = await window.nova.getSettings();
        $('set-minimize').checked = settings.minimizeOnLaunch;

        displayName = settings.displayName || '';
        $('set-name').value = displayName;
        renderHero();

        $('set-overlay').checked = settings.overlayEnabled;
        $('set-menukey').value = settings.menuKey;

        const status = await window.nova.getStatus();
        const pill = $('roblox-pill');

        if (status.overlay && !status.overlay.inputAvailable) {
            $('overlay-status-text').textContent =
                'Key and mouse tracking is not installed. Run "npm install" in the project folder, then restart Emnity Client.';
        }

        pill.classList.toggle('warn', !status.robloxInstalled);
        $('roblox-pill-text').textContent = status.robloxInstalled ? 'Roblox detected' : 'Roblox not found';
        $('roblox-status-text').textContent = status.robloxInstalled
            ? 'Installed and ready to launch.'
            : 'Not found. Install Roblox from roblox.com, then reopen Emnity Client.';
    } catch {
        $('roblox-pill-text').textContent = 'Status unavailable';
    }
}

$('set-minimize').addEventListener('change', (event) => {
    window.nova.setSettings({ minimizeOnLaunch: event.target.checked });
});

$('set-name').addEventListener('change', async (event) => {
    const settings = await window.nova.setSettings({ displayName: event.target.value });
    displayName = settings.displayName || '';
    event.target.value = displayName;
    renderHero();
});

$('set-overlay').addEventListener('change', (event) => {
    window.nova.setSettings({ overlayEnabled: event.target.checked });
});

$('set-menukey').addEventListener('change', (event) => {
    window.nova.setSettings({ menuKey: event.target.value });
});

$('overlay-preview').addEventListener('click', async () => {
    try {
        const result = await window.nova.previewOverlay();

        if (result.error) showToast(result.error, 'error');
        else showToast('Mod menu opened. Press Esc to close it.', 'success');
    } catch {
        showToast('Could not open the mod menu.', 'error');
    }
});

loadSettings();

/* =========================================================
   FOCUS TIMER
   ========================================================= */

const RING_LENGTH = 2 * Math.PI * 115;

let selectedMinutes = 25;
let remainingSeconds = selectedMinutes * 60;
let timerInterval = null;
let running = false;

function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    return String(minutes).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

function updateTimerDisplay() {
    $('timer-display').textContent = formatTime(remainingSeconds);

    const progress = 1 - remainingSeconds / (selectedMinutes * 60);
    $('ring-progress').style.strokeDashoffset = RING_LENGTH * (1 - progress);
    document.title = running ? `${formatTime(remainingSeconds)} - Emnity Client` : 'Emnity Client';
}

function setFocusState(status, description, label) {
    $('focus-status').textContent = status;
    $('focus-description').textContent = description;
    $('timer-label').textContent = label;
}

function stopTimer() {
    clearInterval(timerInterval);
    timerInterval = null;
    running = false;
    $('focus-card').classList.remove('running');
    $('timer-start').textContent = 'Start session';
}

function resetTimer() {
    stopTimer();
    remainingSeconds = selectedMinutes * 60;
    $('focus-card').classList.remove('complete');
    setFocusState('Ready', 'Your next session is waiting.', 'Ready to focus');
    updateTimerDisplay();
}

function burst() {
    if (reduceMotion) return;

    const card = $('focus-card');
    const rect = card.getBoundingClientRect();

    for (let i = 0; i < 36; i++) {
        const piece = document.createElement('span');
        const angle = (Math.PI * 2 * i) / 36;
        const distance = 120 + Math.random() * 140;

        piece.style.cssText = `
            position:fixed; left:${rect.left + rect.width / 2}px; top:${rect.top + 170}px;
            width:7px; height:7px; border-radius:50%; z-index:70; pointer-events:none;
            background:${i % 2 ? '#b99cff' : '#62e6a2'};`;
        document.body.appendChild(piece);

        piece.animate([
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
            { transform: `translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance}px) scale(0)`, opacity: 0 }
        ], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.22,1,.36,1)' })
            .onfinish = () => piece.remove();
    }
}

function completeSession() {
    stopTimer();
    $('focus-card').classList.add('complete');
    setFocusState('Completed', 'Great work. Your session is complete.', 'Session complete');
    document.title = 'Emnity Client';
    burst();
    showToast('Focus session complete.', 'success');
}

$('timer-start').addEventListener('click', () => {
    if (running) {
        stopTimer();
        setFocusState('Paused', 'Your focus session is paused.', 'Paused');
        $('timer-start').textContent = 'Resume session';
        return;
    }

    if (remainingSeconds <= 0) resetTimer();

    running = true;
    $('focus-card').classList.remove('complete');
    $('focus-card').classList.add('running');
    $('timer-start').textContent = 'Pause session';
    setFocusState('Active', 'You are currently focusing.', 'Focus in progress');

    // Based on the clock, not on counting ticks, so it stays accurate
    // even if the window is minimized and the interval gets throttled.
    const endAt = Date.now() + remainingSeconds * 1000;

    timerInterval = setInterval(() => {
        remainingSeconds = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
        updateTimerDisplay();
        if (remainingSeconds <= 0) completeSession();
    }, 250);
});

$('timer-reset').addEventListener('click', () => {
    resetTimer();
    showToast('Timer reset.');
});

document.querySelectorAll('[data-minutes]').forEach(button => {
    button.addEventListener('click', () => {
        if (running) {
            showToast('Pause your session before changing the length.');
            return;
        }

        selectedMinutes = Number(button.dataset.minutes);

        document.querySelectorAll('[data-minutes]').forEach(item => {
            item.classList.toggle('active', item === button);
        });

        resetTimer();
    });
});

updateTimerDisplay();
/* =========================================================
   HOME BUTTON: LAUNCH ROBLOX, SHOW MOST RECENT GAME
   ========================================================= */

// Keep the original hero rendering, then update its subtitle.
const originalRenderHero = renderHero;

renderHero = function () {
    originalRenderHero();
    // Find the most recently played game
    const recentGame = games
        .filter(game => game.lastPlayed)
        .sort((a, b) => b.lastPlayed - a.lastPlayed)[0] || null;
    const recent = games
        .filter(game => game.lastPlayed)
        .sort((a, b) => b.lastPlayed - a.lastPlayed)[0];

    $('hero-play-label').textContent = 'LAUNCH GAME';

    $('hero-sub').textContent = recent
        ? recent.name
        : 'No recent games';

    const icon = $('hero-sub-icon');

    if (recent && recent.icon) {
        icon.src = recent.icon;
        icon.hidden = false;
    } else {
        icon.hidden = true;
    }
};

// Override the original button action.
// This button now launches Roblox itself, NOT a selected experience.
$('hero-play').addEventListener('click', async (event) => {
    event.stopImmediatePropagation();

    const button = $('hero-play');
    button.classList.add('loading');

    try {
        const result = await window.nova.launchRoblox();

        if (result.error) {
            showToast(result.error, 'error');
        } else {
            showToast('Roblox is starting.', 'success');
        }
    } catch {
        showToast('Could not launch Roblox.', 'error');
    }

    setTimeout(() => button.classList.remove('loading'), 1800);
}, true);
/* =====================================================
   NOVA: CUSTOM HOME LAUNCH BUTTON
   ===================================================== */

// Preserve the existing hero rendering

// Update the subtitle after the original hero renders
renderHero = function () {
    originalRenderHero();

    const recentGame = [...games]
        .filter(game => game.lastPlayed)
        .sort((a, b) => b.lastPlayed - a.lastPlayed)[0];

    $('hero-play-label').textContent = 'LAUNCH GAME';

    const subIcon = $('hero-sub-icon');

    if (recentGame) {
        $('hero-sub').textContent = recentGame.name;

        if (recentGame.icon) {
            subIcon.src = recentGame.icon;
            subIcon.hidden = false;
        } else {
            subIcon.hidden = true;
        }
    } else {
        $('hero-sub').textContent = 'No recent games';
        subIcon.hidden = true;
    }
};

// Intercept the big green button before its original click handler

// Refresh the button with the new rendering
renderHero();

// ===== EMNITY UI EXIT CONFIRMATION =====

const exitModal = $('exit-modal');
const exitCancel = $('exit-cancel');
const exitConfirm = $('exit-confirm');

window.emnityExit.onExitRequested(() => {
    exitModal.hidden = false;
    exitConfirm.disabled = false;
    exitConfirm.textContent = 'Exit Emnity';
    exitCancel.focus();
});

function cancelExit() {
    exitModal.hidden = true;
}

exitCancel.addEventListener('click', cancelExit);

exitConfirm.addEventListener('click', async () => {
    exitConfirm.disabled = true;
    exitConfirm.textContent = 'Closing...';

    try {
        await window.emnityExit.exitApp();
    } catch (error) {
        exitConfirm.disabled = false;
        exitConfirm.textContent = 'Exit Emnity';
        showToast('Could not close Emnity Client.', 'error');
    }
});

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !exitModal.hidden) {
        cancelExit();
    }
});

exitModal.querySelector('.exit-modal-backdrop')
    .addEventListener('click', cancelExit);
