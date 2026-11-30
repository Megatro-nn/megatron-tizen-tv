/* storage-info.js — how full the USB drive is, for the storage card in the
 * file browser.
 *
 * The TV reports every storage unit (internal, the USB drive) with its total
 * capacity and its free space through tizen.systeminfo — the same numbers
 * Samsung's own storage screen shows.  A web app has no other way to ask.
 *
 * A Samsung TV does not call a USB drive "EXTERNAL": its units say USB_DEVICE,
 * USB_HOST or MMC (EXTERNAL is the phone Tizen name).  Matching only EXTERNAL
 * hid the card on every TV (Ahmed, 1.0.4), so the type is read for any of
 * those names and isRemovable is the backstop.
 *
 * One card, one drive: with two plugged in the TV doesn't say which unit
 * belongs to which folder, so the biggest one is described rather than
 * nothing at all.  When the TV gives no size, the card still appears and says
 * so — a missing box reads as a broken app (Ahmed, 1.0.4).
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

    /* A unit the user can unplug.  A Samsung TV says USB_DEVICE, USB_HOST or
     * MMC; EXTERNAL and SD_CARD are what other Tizen builds say. */
    var REMOVABLE_RE = /USB|MMC|EXTERNAL|SD_CARD|REMOVABLE/i;
    function isRemovable(u) {
        if (!u) return false;
        if (u.isRemovable === true || u.isRemoveable === true) return true;
        return REMOVABLE_RE.test(String(u.type || ''));
    }

    /* { total, free, used } for one unit, or null when its numbers make no
     * sense (0 capacity, free larger than the drive). */
    function sizeOf(u) {
        var total = Number(u && u.capacity), free = Number(u && u.availableCapacity);
        if (!(total > 0) || !(free >= 0) || free > total) return null;
        return { total: total, free: free, used: total - free };
    }

    /* { total, free, used } from the STORAGE property, { unknown: true } when
     * a drive is there but the TV gave no usable size, or null when no
     * removable unit was reported at all. */
    function pick(units) {
        var drives = (units || []).filter(isRemovable);
        if (!drives.length) return null;
        var sized = drives.map(function (u) { return sizeOf(u); })
                          .filter(function (s) { return !!s; })
                          .sort(function (a, b) { return b.total - a.total; });
        return sized.length ? sized[0] : { unknown: true };
    }

    /* cb(info) as pick() returns it. */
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
                // Some firmware hands back the property object itself.
                var list = units && units.units ? units.units : units;
                var info = pick(list);
                cache = info; cacheAt = Date.now();
                finish(info);
            }, function () { finish(null); });
        } catch (e) { finish(null); }
    }

    return { get: get, pick: pick, isRemovable: isRemovable };
})();

// Ignored by the Tizen/browser build; lets Node tests require these helpers.
if (typeof module !== 'undefined' && module.exports) module.exports = StorageInfo;
