/* storage-info.js — how full the USB drive is, for the storage card in the
 * file browser.
 *
 * The TV reports every storage unit (internal, external) with its total
 * capacity and its free space through tizen.systeminfo — the same numbers
 * Samsung's own storage screen shows.  A web app has no other way to ask.
 *
 * Only one external drive is described at a time: with two plugged in the
 * TV doesn't say which unit belongs to which folder, and a wrong number is
 * worse than no number, so the card stays hidden instead of guessing.
 *
 * ES5 on purpose, like the rest of the app. */

var StorageInfo = (function () {
    'use strict';

    var CACHE_MS   = 20000;   // the card is redrawn per folder; ask once in a while
    var TIMEOUT_MS = 1500;    // a system call that never answers must not hold the list
    var cache = null, cacheAt = 0;

    function api() {
        return (typeof tizen !== 'undefined' && tizen.systeminfo) ? tizen.systeminfo : null;
    }

    /* { total, free, used } in bytes from the STORAGE property, or null when
     * the TV won't say, reports no external unit, or reports more than one. */
    function pick(units) {
        var ext = [];
        (units || []).forEach(function (u) {
            if (u && /EXTERNAL/i.test(String(u.type || ''))) ext.push(u);
        });
        if (ext.length !== 1) return null;
        var total = Number(ext[0].capacity), free = Number(ext[0].availableCapacity);
        if (!(total > 0) || !(free >= 0) || free > total) return null;
        return { total: total, free: free, used: total - free };
    }

    /* cb({ total, free, used }), or cb(null) when there is nothing to show. */
    function get(cb) {
        var a = api();
        if (!a || typeof a.getPropertyValue !== 'function') { cb(null); return; }
        var now = Date.now();
        if (cache && now - cacheAt < CACHE_MS) { cb(cache); return; }
        var done = false;
        var timer = setTimeout(function () { finish(null); }, TIMEOUT_MS);
        function finish(v) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            cb(v);
        }
        try {
            a.getPropertyValue('STORAGE', function (units) {
                var info = pick(units);
                cache = info; cacheAt = Date.now();
                finish(info);
            }, function () { finish(null); });
        } catch (e) { finish(null); }
    }

    return { get: get, pick: pick };
})();

// Ignored by the Tizen/browser build; lets Node tests require these helpers.
if (typeof module !== 'undefined' && module.exports) module.exports = StorageInfo;
