/* 1.0.6 test 9: an episode search is about one episode.
 *
 * A search for E01 came back with E05 and E06 in the list: the episode was
 * only checked on rows that arrived as a season-pack listing, and the name
 * comparison threw the episode marker away as a release tag.  A pack that
 * held no file for the episode silently handed over a neighbour's.
 *
 * The network is a fake here, as in sub-search.test.js: what is tested is
 * what the app does with the answers, not the sites themselves. */

'use strict';

var test   = require('node:test');
var assert = require('assert');
var zlib   = require('zlib');

global.TextDecode = require('../../tizen-app/js/text-decode.js');
global.ZipRead = require('../../tizen-app/js/zip-read.js');
var SubSearch = require('../../tizen-app/js/sub-search.js');

function buf(str) { return Buffer.from(str, 'utf8'); }

function makeZip(files) {
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
        var raw = Buffer.isBuffer(f.data) ? f.data : buf(f.data);
        var body = zlib.deflateRawSync(raw);
        var name = buf(f.name);
        var local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(8, 8);
        local.writeUInt32LE(body.length, 18);
        local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(name.length, 26);
        parts.push(local, name, body);
        var cd = Buffer.alloc(46);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(8, 10);
        cd.writeUInt32LE(body.length, 20);
        cd.writeUInt32LE(raw.length, 24);
        cd.writeUInt16LE(name.length, 28);
        cd.writeUInt32LE(offset, 42);
        central.push(cd, name);
        offset += local.length + name.length + body.length;
    });
    var cdBuf = Buffer.concat(central);
    var end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(cdBuf.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat(parts.concat([cdBuf, end]));
}

function fakeHttp(routes) {
    return {
        get: function (url, opts, cb) {
            var key = Object.keys(routes).filter(function (p) { return url.indexOf(p) === 0; })[0];
            var r = key ? routes[key] : new Error('no route for ' + url);
            setTimeout(function () {
                if (r instanceof Error) { cb(r); return; }
                cb(null, r.bytes ? { bytes: r.bytes } : { text: JSON.stringify(r) });
            }, 0);
        }
    };
}

var FILE = 'Show.Name.S01E01.1080p.WEB-DL.mkv';

/* ── the name ──────────────────────────────────────────────────────── */

test('an episode written without a season is still an episode', function () {
    var bare = SubSearch.parse('Show.Name.E05.mkv');
    assert.strictEqual(bare.isTv, true);
    assert.strictEqual(bare.season, 0);
    assert.strictEqual(bare.episode, 5);
    assert.strictEqual(bare.title, 'Show Name');

    var ep = SubSearch.parse('Show.Name.Episode.5.mkv');
    assert.strictEqual(ep.isTv, true);
    assert.strictEqual(ep.episode, 5);

    var spelled = SubSearch.parse('Show Name Season 1 Episode 5.mkv');
    assert.strictEqual(spelled.isTv, true);
    assert.strictEqual(spelled.season, 1);
    assert.strictEqual(spelled.episode, 5);
    assert.strictEqual(spelled.title, 'Show Name');

    // A film stays a film.
    var film = SubSearch.parse('Inception.2010.1080p.mkv');
    assert.strictEqual(film.isTv, false);
    assert.strictEqual(film.episodeUnknown, false);
});

test('a name that says it is an episode without saying which one is flagged', function () {
    assert.strictEqual(SubSearch.parse('Show.Name.S01.1080p.mkv').episodeUnknown, true);
    assert.strictEqual(SubSearch.parse('Show.Name.Episode.mkv').episodeUnknown, true);
    assert.strictEqual(SubSearch.parse('Show.Name.S01E01.mkv').episodeUnknown, false);
});

test('the request drops a season it does not know', function () {
    var url = SubSearch.subdlUrl('K', SubSearch.parse('Show.Name.E05.mkv'), 'EN', false);
    assert.ok(url.indexOf('episode_number=5') > 0, url);
    assert.ok(url.indexOf('season_number') < 0, url);
});

/* ── the answers ───────────────────────────────────────────────────── */

test('a search for E01 does not list E05 or E06', function (t, done) {
    SubSearch.setHttp(fakeHttp({
        'https://api.subdl.com/api/v1/subtitles?api_key=K&file_name': { status: true, subtitles: [
            { release_name: 'Show.Name.S01E05.1080p.WEB-DL', language: 'EN', url: '/subtitle/1-5.zip' },
            { release_name: 'Show.Name.S01E01.1080p.WEB-DL', language: 'EN', url: '/subtitle/1-1.zip' },
            { release_name: 'Show.Name.S01E06.1080p.WEB-DL', language: 'EN', url: '/subtitle/1-6.zip' },
            { release_name: 'Show.Name.PACK', language: 'EN', url: '/subtitle/1-pack.zip' }
        ] }
    }));
    SubSearch.search({ name: FILE, lang: 'en', subdlKey: 'K' }, function (err, list) {
        assert.ifError(err);
        var names = list.map(function (c) { return c.release; });
        assert.deepStrictEqual(names.sort(), ['Show.Name.PACK', 'Show.Name.S01E01.1080p.WEB-DL']);
        done();
    });
});

test('SubSource rows for another episode are dropped too', function (t, done) {
    SubSearch.setHttp(fakeHttp({
        'https://api.subsource.net/api/v1/movies/search': { success: true, data: [
            { movieId: 7, type: 'series', title: 'Show Name', season: 1 }
        ] },
        'https://api.subsource.net/api/v1/subtitles?movieId=7': { success: true, data: [
            { subtitleId: 42, language: 'english', releaseInfo: ['Show.Name.S01E01.720p'] },
            { subtitleId: 43, language: 'english', releaseInfo: ['Show.Name.S01E05.720p'] }
        ] }
    }));
    SubSearch.search({ name: FILE, lang: 'en', subsourceKey: 'K2' }, function (err, list) {
        assert.ifError(err);
        assert.strictEqual(list.length, 1, JSON.stringify(list.map(function (c) { return c.release; })));
        assert.strictEqual(list[0].release, 'Show.Name.S01E01.720p');
        done();
    });
});

test('the episode playing is picked over a row that names none', function () {
    var q = SubSearch.parse(FILE);
    var list = [
        { provider: 'subdl', release: 'Show.Name.PACK', lang: 'EN', score: 0.95 },
        { provider: 'subdl', release: 'Show.Name.S01E01.1080p.WEB-DL', lang: 'EN', score: 1 }
    ];
    var one = SubSearch.autoPick(list, q);
    assert.ok(one, 'one clear match');
    assert.strictEqual(one.release, 'Show.Name.S01E01.1080p.WEB-DL');
});

test('two certain matches are the viewer\'s choice', function () {
    var q = SubSearch.parse(FILE);
    var list = [
        { provider: 'subdl', release: 'Show.Name.S01E01.1080p.WEB-DL', lang: 'EN', score: 1 },
        { provider: 'subsource', release: 'Show.Name.S01E01.720p', lang: 'EN', score: 1 }
    ];
    assert.strictEqual(SubSearch.autoPick(list, q), null);
});

/* ── the pack ──────────────────────────────────────────────────────── */

test('a pack without this episode says so instead of taking a neighbour', function (t, done) {
    var zip = makeZip([
        { name: 'Show.Name.S01E05.srt', data: '1\n00:00:01,000 --> 00:00:02,000\nEPISODE FIVE\n' },
        { name: 'Show.Name.S01E06.srt', data: '1\n00:00:01,000 --> 00:00:02,000\nEPISODE SIX\n' }
    ]);
    SubSearch.setHttp(fakeHttp({ 'https://dl.subdl.com/p.zip': { bytes: zip } }));
    SubSearch.download({ provider: 'subdl', url: 'https://dl.subdl.com/p.zip', name: 'p.zip', ext: 'srt', pack: true },
        { name: FILE, lang: 'en' }, function (err, got) {
            assert.ok(err, 'refused, not a neighbour');
            assert.strictEqual(err.message, 'noepisode');
            assert.strictEqual(got, undefined);
            done();
        });
});

test('a pack that names no episode is still usable', function (t, done) {
    var zip = makeZip([
        { name: 'English.srt', data: '1\n00:00:01,000 --> 00:00:02,000\nonly file\n' }
    ]);
    SubSearch.setHttp(fakeHttp({ 'https://dl.subdl.com/q.zip': { bytes: zip } }));
    SubSearch.download({ provider: 'subdl', url: 'https://dl.subdl.com/q.zip', name: 'q.zip', ext: 'srt', pack: true },
        { name: FILE, lang: 'en' }, function (err, got) {
            assert.ifError(err);
            assert.strictEqual(got.name, 'English.srt');
            done();
        });
});

test('a pack with this episode still gives that episode', function (t, done) {
    var zip = makeZip([
        { name: 'Show.Name.S01E05.srt', data: '1\n00:00:01,000 --> 00:00:02,000\nEPISODE FIVE\n' },
        { name: 'Show.Name.S01E01.srt', data: '1\n00:00:01,000 --> 00:00:02,000\nEPISODE ONE\n' }
    ]);
    SubSearch.setHttp(fakeHttp({ 'https://dl.subdl.com/r.zip': { bytes: zip } }));
    SubSearch.download({ provider: 'subdl', url: 'https://dl.subdl.com/r.zip', name: 'r.zip', ext: 'srt', pack: true },
        { name: FILE, lang: 'en' }, function (err, got) {
            assert.ifError(err);
            assert.strictEqual(got.name, 'Show.Name.S01E01.srt');
            done();
        });
});
