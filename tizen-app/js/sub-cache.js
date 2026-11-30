/* sub-cache.js — the answer to one subtitle search, kept for a day.
 *
 * Both sites issue free keys with daily limits, and SubDL additionally
 * retries a title up to three times.  Re-opening the same film in one
 * evening used to spend that quota again and wait the whole chain out; the
 * scored, deduped candidate list is therefore kept per video and language
 * (1.0.6, proposals §4.1).
 *
 * Keyed like the subtitle store (SubStore.key: the path without its mount)
 * plus the language, because the sites answer differently per language.  A
 * search that comes back from here is the same shape the caller gets from
 * SubSearch.search, so autoPick and the popup behave identically.
 *
 * TTL 24 hours (release lists barely change intraday), 50 entries, oldest
 * evicted.  The `vlctv_` prefix is Tessel-era debt shared by every stored
 * key; renaming it would orphan people's settings on upgrade.
 */
var SubCache = (function () {
    'use strict';

    var KEY = 'vlctv_subcache_v1';
    var TTL = 24 * 60 * 60 * 1000;
    var MAX = 50;

    function store() {
        try { return (typeof localStorage !== 'undefined') ? localStorage : null; } catch (e) { return null; }
    }
    function all() {
        var s = store();
        if (!s) return {};
        try { return JSON.parse(s.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function put_all(map) {
        var s = store();
        if (!s) return;
        try { s.setItem(KEY, JSON.stringify(map)); } catch (e) {}
    }
    function entryKey(videoKey, lang) { return String(videoKey || '') + '|' + String(lang || ''); }

    /* { list, notes, at } or null.  `now` is injectable for the tests. */
    function get(videoKey, lang, now) {
        var m = all(), k = entryKey(videoKey, lang), e = m[k];
        if (!e || !e.at) return null;
        var t = (typeof now === 'number') ? now : Date.now();
        if (t - e.at > TTL) { delete m[k]; put_all(m); return null; }
        return { list: e.list || [], notes: e.notes || [], at: e.at };
    }
    function put(videoKey, lang, list, notes, now) {
        var m = all(), k = entryKey(videoKey, lang);
        m[k] = { at: (typeof now === 'number') ? now : Date.now(),
                 list: list || [], notes: notes || [] };
        var keys = Object.keys(m);
        if (keys.length > MAX) {
            keys.sort(function (a, b) { return (m[a].at || 0) - (m[b].at || 0); });
            keys.slice(0, keys.length - MAX).forEach(function (x) { delete m[x]; });
        }
        put_all(m);
    }
    function clear() {
        var s = store();
        if (!s) return;
        try { s.removeItem(KEY); } catch (e) {}
    }
    function count() { return Object.keys(all()).length; }

    return { KEY: KEY, TTL: TTL, MAX: MAX, entryKey: entryKey,
             get: get, put: put, clear: clear, count: count };
})();

// Ignored by the Tizen/browser build; lets Node tests drive the module.
if (typeof module !== 'undefined' && module.exports) module.exports = SubCache;
