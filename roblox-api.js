/*
 * Talks to Roblox's public web endpoints (no login needed) for game
 * names, icons, live player counts and search.
 */

const { net } = require('electron');
const crypto = require('crypto');

// Live stats (players online etc.) are kept in memory only
const liveStats = new Map();

function withLive(games) {
    return games.map(game => ({ ...game, ...(liveStats.get(game.placeId) || {}) }));
}

function parsePlaceId(input) {
    const text = String(input || '').trim();

    if (/^\d{3,}$/.test(text)) return text;

    const match =
        text.match(/roblox\.com\/(?:[a-z-]+\/)?games\/(\d+)/i) ||
        text.match(/placeId=(\d+)/i);

    return match ? match[1] : null;
}

async function fetchJSON(url) {
    const response = await net.fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
}

async function getUniverseId(placeId) {
    const data = await fetchJSON(
        `https://apis.roblox.com/universes/v1/places/${placeId}/universe`
    );
    return data && data.universeId ? String(data.universeId) : null;
}

const iconsUrl = (list, size) =>
    `https://thumbnails.roblox.com/v1/games/icons?universeIds=${list}&returnPolicy=PlaceHolder&size=${size}&format=Png&isCircular=false`;

// Updates names, icons and live stats for the given games
async function refreshGameInfo(games) {
    await Promise.all(games.map(async (game) => {
        if (game.universeId) return;
        try { game.universeId = await getUniverseId(game.placeId); } catch { /* offline */ }
    }));

    const ids = [...new Set(games.map(game => game.universeId).filter(Boolean))];
    if (!ids.length) return;

    const list = ids.join(',');

    const [details, icons] = await Promise.allSettled([
        fetchJSON(`https://games.roblox.com/v1/games?universeIds=${list}`),
        fetchJSON(iconsUrl(list, '256x256'))
    ]);

    const detailMap = new Map();
    if (details.status === 'fulfilled') {
        for (const item of details.value.data || []) detailMap.set(String(item.id), item);
    }

    const iconMap = new Map();
    if (icons.status === 'fulfilled') {
        for (const item of icons.value.data || []) iconMap.set(String(item.targetId), item.imageUrl);
    }

    for (const game of games) {
        const info = detailMap.get(game.universeId);
        const icon = iconMap.get(game.universeId);

        if (info) {
            game.name = info.name || game.name;
            liveStats.set(game.placeId, { playing: info.playing, visits: info.visits });
        }

        if (icon) game.icon = icon;
    }
}

/* ---------- Search ---------- */

async function searchGames(query) {
    const text = String(query || '').trim().slice(0, 60);
    if (text.length < 2) return { results: [] };

    const data = await fetchJSON(
        'https://apis.roblox.com/search-api/omni-search?searchQuery=' +
        encodeURIComponent(text) +
        '&sessionId=' + crypto.randomUUID() +
        '&pageType=all'
    );

    // Entries may be games directly, or groups that hold a "contents" list
    const universeIds = [];

    for (const entry of data.searchResults || []) {
        const items = Array.isArray(entry.contents) ? entry.contents : [entry];

        for (const item of items) {
            if (!item || (item.contentType && item.contentType !== 'Game')) continue;

            const id = String(item.universeId || '');
            if (/^\d+$/.test(id) && !universeIds.includes(id)) universeIds.push(id);
        }
    }

    const ids = universeIds.slice(0, 12);
    if (!ids.length) return { results: [] };

    const list = ids.join(',');

    const [details, votes, icons] = await Promise.allSettled([
        fetchJSON(`https://games.roblox.com/v1/games?universeIds=${list}`),
        fetchJSON(`https://games.roblox.com/v1/games/votes?universeIds=${list}`),
        fetchJSON(iconsUrl(list, '150x150'))
    ]);

    if (details.status !== 'fulfilled') throw details.reason;

    const detailMap = new Map((details.value.data || []).map(item => [String(item.id), item]));

    const voteMap = new Map();
    if (votes.status === 'fulfilled') {
        for (const item of votes.value.data || []) voteMap.set(String(item.id), item);
    }

    const iconMap = new Map();
    if (icons.status === 'fulfilled') {
        for (const item of icons.value.data || []) iconMap.set(String(item.targetId), item.imageUrl);
    }

    const results = [];

    for (const id of ids) {
        const info = detailMap.get(id);
        if (!info || !info.rootPlaceId) continue;

        const vote = voteMap.get(id);
        const total = vote ? (vote.upVotes || 0) + (vote.downVotes || 0) : 0;

        results.push({
            universeId: id,
            placeId: String(info.rootPlaceId),
            name: String(info.name || 'Untitled').slice(0, 100),
            playing: typeof info.playing === 'number' ? info.playing : null,
            rating: total > 0 ? Math.round(100 * vote.upVotes / total) : null,
            icon: iconMap.get(id) || null
        });
    }

    return { results };
}

module.exports = { withLive, parsePlaceId, refreshGameInfo, searchGames };
