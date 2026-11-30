/* sub-store.js — where a downloaded subtitle lives, and which video it is for.
 *
 * A subtitle found online is written into the app's own storage
 * (wgt-private/megatron-subs/), never onto the stick or the share: writing
 * next to the video needs firmware that allows it, and a TV that only
 * pretends to write leaves an empty file behind (the backup feature learned
 * that the hard way, see backup.js).  The app's storage is always writable
 * and it survives restarts, so the subtitle is still there next time the
 * same episode is opened.
 *
 * Which video it belongs to is the URI the app already plays, put through
 * UsbPaths.key() so a stick that comes back as USBDriveB1 still matches its
 * own subtitle (issue #181).  The file name is a hash of that key: no path
 * length limits, no characters the TV's filesystem refuses, and one file
 * per video.
 *
 * The map in localStorage holds, per video, the real path the player needs
 * (Browser.readSubtitleText and AVPlay both want a filesystem path, not the
 * virtual 'wgt-private/…'), the name it came in as, its language and the
 * site it came from.  Losing the map only costs the link, not the file.
 *
 * ES5 on purpose, like the rest of the app. */

var SubStore = (function () {
    'use strict';

    var KEY = 'vlctv_subs_v1';
    var DIR = 'megatron-subs';

    function store() {
        try { return (typeof localStorage !== 'undefined') ? localStorage : null; } catch (e) { return null; }
    }
    function all() {
        var s = store();
        if (!s) return {};
        try { return JSON.parse(s.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function put(map) {
        var s = store();
        if (!s) return;
        try { s.setItem(KEY, JSON.stringify(map)); } catch (e) {}
    }

    /* The video's identity: the path without its mount (usb-paths.js). */
    function key(uri) {
        var u = String(uri || '');
        try { if (typeof UsbPaths !== 'undefined' && UsbPaths.key) return UsbPaths.key(u); } catch (e) {}
        return u;
    }
    /* 32-bit FNV-1a, hex, plus the key's length — a short, filesystem-safe
     * name that does not collide for two different videos. */
    function hash(s) {
        var h = 0x811c9dc5, str = String(s || '');
        for (var i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
        }
        return ('0000000' + h.toString(16)).slice(-8) + '-' + str.length;
    }
    function fileNameFor(uri) { return hash(key(uri)) + '.srt'; }

    /* The subtitle saved for this video, or null: { fullPath, name, lang,
     * provider, ts } — ready to hand to Player as an external subtitle. */
    function find(uri) {
        var e = all()[key(uri)];
        return e && e.fullPath ? e : null;
    }
    function forget(uri) {
        var map = all(), k = key(uri);
        if (!(k in map)) return;
        delete map[k];
        put(map);
    }
    function count() { return Object.keys(all()).length; }

    /* Tizen's virtual roots: the persistent one first, the temporary one as
     * a fallback for a set that refuses the first. */
    var ROOTS = ['wgt-private', 'wgt-private-tmp'];

    function writeIn(rootName, name, text, cb) {
        try {
            tizen.filesystem.resolve(rootName, function (root) {
                var dir;
                try {
                    dir = root.resolve(DIR);
                } catch (e) {
                    try { dir = root.createDirectory(DIR); }
                    catch (e2) { cb(e2); return; }
                }
                var path = String(dir.fullPath || (rootName + '/' + DIR));
                try { if (dir.fileExists && dir.fileExists(name)) dir.deleteFile(path + '/' + name); } catch (e) {}
                var f;
                try { f = dir.createFile(name); }
                catch (e) { cb(e); return; }
                f.openStream('w', function (stream) {
                    try {
                        stream.write(text);
                        stream.close();
                    } catch (e) { try { stream.close(); } catch (x) {} cb(e); return; }
                    var uri = (typeof f.toURI === 'function') ? f.toURI() : '';
                    var real = '';
                    if (uri.indexOf('file://') === 0) {
                        real = uri.slice(7);
                        try { real = decodeURIComponent(real); } catch (e) {}
                    }
                    cb(null, { file: f, uri: uri || ('file://' + path + '/' + name),
                               fullPath: real || (path + '/' + name) });
                }, function (e) { cb(e); }, 'UTF-8');
            }, function (e) { cb(e); }, 'rw');
        } catch (e) { cb(e); }
    }

    /* Save `text` as this video's subtitle.  cb(err, entry) where entry is
     * the record the player takes: { fullPath, name, lang, provider, ext }.
     * meta: { name, lang, provider }. */
    function save(uri, text, meta, cb) {
        var m = meta || {}, name = fileNameFor(uri);
        function attempt(i) {
            if (i >= ROOTS.length) { cb(new Error('the TV refused to store the subtitle')); return; }
            writeIn(ROOTS[i], name, text, function (err, got) {
                if (err || !got) { attempt(i + 1); return; }
                var entry = {
                    fullPath: got.fullPath,
                    uri:      got.uri,
                    name:     m.name || name,
                    lang:     m.lang || '',
                    provider: m.provider || '',
                    ts:       Date.now()
                };
                var map = all();
                map[key(uri)] = entry;
                put(map);
                cb(null, entry);
            });
        }
        attempt(0);
    }

    /* ── the name typed for a video (1.0.6) ────────────────────────────
     * A film the sites title differently can be searched by a typed name,
     * remembered per video.  It lived in app.js beside this store's own
     * map; both are subtitle data, so both live here now, and a backup
     * carries them together. */
    var NAME_KEY = 'vlctv_subname_v1';
    function names() {
        var s = store();
        if (!s) return {};
        try { return JSON.parse(s.getItem(NAME_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function nameFor(uri) { return names()[key(uri)] || ''; }
    function setNameFor(uri, name) {
        var s = store();
        if (!s) return;
        var m = names(), k = key(uri);
        if (name) m[k] = name; else delete m[k];
        try { s.setItem(NAME_KEY, JSON.stringify(m)); } catch (e) {}
    }

    /* For the settings screen: drop every saved subtitle file. */
    function clear(cb) {
        var map = all(), keys = Object.keys(map);
        put({});
        var left = keys.length;
        if (!left) { if (cb) cb(null, 0); return; }
        keys.forEach(function (k) {
            var e = map[k];
            try {
                if (e && e.fullPath) tizen.filesystem.resolve(e.fullPath, function (f) { try { f.parent.deleteFile(f.fullPath); } catch (x) {} }, function () {}, 'rw');
            } catch (x) {}
            if (--left === 0 && cb) cb(null, keys.length);
        });
    }

    return { KEY: KEY, NAME_KEY: NAME_KEY, key: key, hash: hash, fileNameFor: fileNameFor,
             find: find, save: save, forget: forget, count: count, clear: clear,
             nameFor: nameFor, setNameFor: setNameFor };
})();

// Ignored by the Tizen/browser build; lets Node tests drive the module.
if (typeof module !== 'undefined' && module.exports) module.exports = SubStore;
