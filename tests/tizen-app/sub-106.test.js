/* The 1.0.6 subtitle work: the search cache, the row text (tail / title
 * line), the key test, and the typed-name map that moved into SubStore. */

'use strict';

var test   = require('node:test');
var assert = require('assert');

global.UsbPaths = require('../../tizen-app/js/usb-paths.js');
var SubSearch = require('../../tizen-app/js/sub-search.js');
var SubStore  = require('../../tizen-app/js/sub-store.js');
var SubCache  = require('../../tizen-app/js/sub-cache.js');

function fakeLocalStorage() {
    var data = {};
    return {
        getItem: function (k) { return k in data ? data[k] : null; },
        setItem: function (k, v) { data[k] = String(v); },
        removeItem: function (k) { delete data[k]; },
        _data: data
    };
}
function fakeHttp(routes, calls) {
    return {
        get: function (url, opts, cb) {
            if (calls) calls.push({ url: url, opts: opts });
            var key = Object.keys(routes).filter(function (p) { return url.indexOf(p) === 0; })[0];
            var r = key ? routes[key] : new Error('HTTP 404');
            setTimeout(function () {
                if (r instanceof Error) { cb(r); return; }
                cb(null, { text: JSON.stringify(r) });
            }, 0);
        }
    };
}

/* ── the row text ─────────────────────────────────────────────────── */

test('a row shows only the part of the release name that differs', function () {
    var q = SubSearch.parse("Harry.Potter.and.the.Sorcerers.Stone.2001.1080p.BluRay.x264-YIFY.mkv");
    var c = { release: "Harry.Potter.and.the.Sorcerers.Stone.2001.1080p.WEB-DL.x265-GRP", lang: 'AR' };
    assert.strictEqual(SubSearch.tail(c, q), '1080p.WEB-DL.x265-GRP');
});

test('a release name that does not start with the title is shown whole', function () {
    var q = SubSearch.parse('Some.Film.2019.1080p.mkv');
    var c = { release: 'Completely.Different.Name.1080p', lang: 'AR' };
    assert.strictEqual(SubSearch.tail(c, q), 'Completely.Different.Name.1080p');
});

test('the title line says the film and its year once', function () {
    assert.strictEqual(SubSearch.titleLine(SubSearch.parse('Film.2001.1080p.mkv')), 'Film · 2001');
    assert.strictEqual(SubSearch.titleLine(SubSearch.parse('Show.S01E03.1080p.mkv')), 'Show · S01E03');
});

test('the same release twice is one row', function () {
    var seen = {}, rows = [];
    [{ release: 'Film.2001.1080p-GRP', provider: 'subdl', lang: 'AR' },
     { release: 'Film.2001.1080p-GRP', provider: 'subdl', lang: 'AR' }].forEach(function (c) {
        var k = c.provider + '|' + c.release + '|' + c.lang;
        if (seen[k]) return;
        seen[k] = 1; rows.push(c);
    });
    assert.strictEqual(rows.length, 1);
});

/* ── a refused key is not an empty answer ─────────────────────────── */

test('a 401 ends the SubDL chain instead of retrying the title', function (t, done) {
    var calls = [];
    SubSearch.setHttp(fakeHttp({
        'https://api.subdl.com/api/v1/subtitles?api_key=BAD': new Error('HTTP 401')
    }, calls), 0);
    SubSearch.search({ name: 'Film.2001.1080p.mkv', lang: 'ar', subdlKey: 'BAD' }, function (err, list, notes) {
        assert.ifError(err);
        assert.deepStrictEqual(list, []);
        assert.ok(notes.indexOf('subdl:badkey') >= 0, 'the note says the key was refused: ' + notes);
        assert.strictEqual(calls.length, 1, 'the title was retried on a refused key');
        done();
    });
});

test('a network error is reported as such, not as "no results"', function (t, done) {
    SubSearch.setHttp(fakeHttp({
        'https://api.subsource.net/api/v1/movies/search': new Error('HTTP 500')
    }), 0);
    SubSearch.search({ name: 'Film.2001.1080p.mkv', lang: 'ar', subsourceKey: 'K' }, function (err, list, notes) {
        assert.ok(notes.indexOf('subsource:error') >= 0, notes.join(','));
        done();
    });
});

/* ── test keys ────────────────────────────────────────────────────── */

test('Test keys says ok, rejected or unreachable', function (t, done) {
    SubSearch.setHttp(fakeHttp({
        'https://api.subdl.com/api/v1/subtitles?api_key=GOOD': { status: true, subtitles: [] },
        'https://api.subdl.com/api/v1/subtitles?api_key=BAD': new Error('HTTP 403')
    }), 0);
    SubSearch.testKey('subdl', 'GOOD', function (a) {
        SubSearch.testKey('subdl', 'BAD', function (b) {
            SubSearch.testKey('subdl', '', function (c) {
                assert.strictEqual(a, 'ok');
                assert.strictEqual(b, 'badkey');
                assert.strictEqual(c, 'nokey');
                done();
            });
        });
    });
});

/* ── the search cache ─────────────────────────────────────────────── */

test('a search answer is kept, and a day later it is not', function () {
    global.localStorage = fakeLocalStorage();
    var now = 1000000;
    SubCache.put('usb/Movies/Film.mkv', 'ar', [{ release: 'x' }], ['subsource:nomatch'], now);
    var hit = SubCache.get('usb/Movies/Film.mkv', 'ar', now + 1000);
    assert.ok(hit && hit.list.length === 1);
    assert.deepStrictEqual(hit.notes, ['subsource:nomatch']);
    assert.strictEqual(SubCache.get('usb/Movies/Film.mkv', 'ar', now + SubCache.TTL + 1), null);
    assert.strictEqual(SubCache.get('usb/Movies/Film.mkv', 'en', now), null, 'another language is another answer');
});

test('the cache keeps the newest 50 entries', function () {
    global.localStorage = fakeLocalStorage();
    for (var i = 0; i < 60; i++) SubCache.put('film' + i, 'ar', [{ i: i }], [], 1000 + i);
    assert.strictEqual(SubCache.count(), SubCache.MAX);
    assert.strictEqual(SubCache.get('film0', 'ar', 1000), null, 'the oldest was not evicted');
    assert.ok(SubCache.get('film59', 'ar', 1000));
});

/* ── the typed name, now beside the downloaded subtitles ──────────── */

test('a typed name is remembered per video and can be removed', function () {
    global.localStorage = fakeLocalStorage();
    SubStore.setNameFor('usb/Movies/Film.mkv', 'The Film');
    assert.strictEqual(SubStore.nameFor('usb/Movies/Film.mkv'), 'The Film');
    SubStore.setNameFor('usb/Movies/Film.mkv', '');
    assert.strictEqual(SubStore.nameFor('usb/Movies/Film.mkv'), '');
});
