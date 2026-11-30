/* sub-search.js: reading a release name, the two sites' answers, the
 * ranking, and the two calls the player makes.
 *
 * The network is swapped for a fake, so what is tested is the mapping —
 * a real search needs real API keys and is checked on the TV. */

'use strict';

var test   = require('node:test');
var assert = require('assert');
var zlib   = require('zlib');
var path   = require('path');

// The module looks these up as globals, the way the app has them.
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

test('a release name gives a title, a year and an episode', function () {
    var tv = SubSearch.parse('Breaking.Bad.S01E02.1080p.BluRay.x264-GRP.mkv');
    assert.strictEqual(tv.isTv, true);
    assert.strictEqual(tv.season, 1);
    assert.strictEqual(tv.episode, 2);
    assert.strictEqual(tv.title, 'Breaking Bad');

    var movie = SubSearch.parse('Inception.2010.1080p.BluRay.x264.mkv');
    assert.strictEqual(movie.isTv, false);
    assert.strictEqual(movie.year, 2010);
    assert.strictEqual(movie.title, 'Inception');

    // 1920x1080 is a picture size, not an episode, and not a year.
    var plain = SubSearch.parse('My.Home.Video.1920x1080.mp4');
    assert.strictEqual(plain.isTv, false);
    assert.strictEqual(plain.title, 'My Home Video');
    assert.strictEqual(plain.year, 0);

    var alt = SubSearch.parse('The.Wire.1x02.DVDRip.avi');
    assert.strictEqual(alt.isTv, true);
    assert.strictEqual(alt.season, 1);
    assert.strictEqual(alt.episode, 2);
    assert.strictEqual(alt.title, 'The Wire');

    // A path, not just a name.
    assert.strictEqual(SubSearch.parse('/media/Shows/Film.2019.mkv').title, 'Film');
});

test('each site gets the language in the form it uses, or nothing', function () {
    assert.strictEqual(SubSearch.subdlLang('ar'), 'AR');
    assert.strictEqual(SubSearch.subdlLang('pt-BR'), 'PT-BR');
    assert.strictEqual(SubSearch.subdlLang('zh'), 'ZH-HANS');
    assert.strictEqual(SubSearch.subdlLang('xx'), '');
    assert.strictEqual(SubSearch.ssLang('ar'), 'arabic');
    assert.strictEqual(SubSearch.ssLang('en-GB'), 'english');
    assert.strictEqual(SubSearch.ssLang('xx'), '');
});

test('the SubDL request asks for the file name, the episode and the language', function () {
    var q = SubSearch.parse('Show.S02E05.720p.mkv');
    var url = SubSearch.subdlUrl('KEY', q, 'AR', false);
    assert.ok(url.indexOf('https://api.subdl.com/api/v1/subtitles?api_key=KEY') === 0, url);
    assert.ok(url.indexOf('file_name=Show.S02E05.720p.mkv') > 0, url);
    assert.ok(url.indexOf('type=tv') > 0 && url.indexOf('season_number=2') > 0 &&
              url.indexOf('episode_number=5') > 0, url);
    assert.ok(url.indexOf('languages=AR') > 0 && url.indexOf('unpack=1') > 0, url);

    var byTitle = SubSearch.subdlUrl('KEY', SubSearch.parse('Inception.2010.1080p.mkv'), 'EN', true);
    assert.ok(byTitle.indexOf('film_name=Inception') > 0, byTitle);
    assert.ok(byTitle.indexOf('year=2010') > 0 && byTitle.indexOf('type=movie') > 0, byTitle);
});

test('a SubDL pack is broken into one candidate per episode file', function () {
    var json = {
        status: true,
        subtitles: [{
            release_name: 'Show.S01.1080p.WEB-DL', name: 'Show.S01.zip',
            url: '/subtitle/3197651-3213944.zip', language: 'AR',
            unpack_files: [
                { file_n_id: 'f1', name: 'Show.S01E01.srt', season: 1, episode: 1, language: 'AR', format: 'srt', url: '/subtitle/3197651/f1' },
                { file_n_id: 'f2', name: 'Show.S01E02.srt', season: 1, episode: 2, language: 'AR', format: 'srt', url: '/subtitle/3197651/f2' }
            ]
        }]
    };
    var list = SubSearch.mapSubdl(json, SubSearch.parse('Show.S01E02.mkv'), 'AR');
    assert.strictEqual(list.length, 1, 'only the episode that is playing');
    assert.strictEqual(list[0].url, 'https://dl.subdl.com/subtitle/3197651/f2');
    assert.strictEqual(list[0].lang, 'AR');
    assert.strictEqual(list[0].pack, false);

    // A pack without the listing stays one candidate, marked as a pack.
    var pack = SubSearch.mapSubdl({ status: true, subtitles: [
        { release_name: 'Film.2019.BluRay', name: 'Film.zip', url: '/subtitle/1-2.zip', language: 'EN' }] },
        SubSearch.parse('Film.2019.mkv'), 'EN');
    assert.strictEqual(pack.length, 1);
    assert.strictEqual(pack[0].pack, true);
    assert.strictEqual(pack[0].url, 'https://dl.subdl.com/subtitle/1-2.zip');

    assert.throws(function () { SubSearch.mapSubdl({ status: false, error: 'bad key' }, {}, 'AR'); }, /bad key/);
});

test('the shapes the live APIs really return', function () {
    // SubDL marks single-episode files with episode 0, which is "unknown",
    // not "episode zero" — the file must survive the episode filter.
    var dl = SubSearch.mapSubdl({ status: true, subtitles: [{
        release_name: 'Breaking.Bad.S01.1080p', name: 'S01.zip', url: '/subtitle/1-2.zip', language: 'AR',
        unpack_files: [{ file_n_id: 'f1', name: 'Breaking.Bad.S01E02.srt', season: 0, episode: 0,
                         language: 'AR', format: 'srt', url: '/subtitle/x/f1?api_key=K' }]
    }] }, SubSearch.parse('Breaking.Bad.S01E02.mkv'), 'AR');
    assert.strictEqual(dl.length, 1);
    assert.strictEqual(dl[0].url, 'https://dl.subdl.com/subtitle/x/f1?api_key=K');

    // SubSource calls a show 'tvseries' in the answer to a series search.
    var movie = SubSearch.mapSsMovies({ success: true, data: [
        { movieId: 3, type: 'tvseries', title: 'Breaking Bad', season: 0, releaseYear: 2008 }
    ] }, SubSearch.parse('Breaking.Bad.S01E02.mkv'));
    assert.strictEqual(movie && movie.movieId, 3);
});

test('SubSource: the right show, then its subtitles in the wanted language', function () {
    var q = SubSearch.parse('Show.S02E05.720p.mkv');
    var movies = { success: true, data: [
        { movieId: 1, type: 'series', title: 'Show', season: 2 },
        { movieId: 2, type: 'series', title: 'Another Show', season: 2 }
    ] };
    var movie = SubSearch.mapSsMovies(movies, q);
    assert.strictEqual(movie.movieId, 1);

    var subsUrl = SubSearch.ssSubsUrl(movie.movieId, 'arabic', q);
    assert.ok(subsUrl.indexOf('/subtitles?movieId=1') > 0, subsUrl);
    assert.ok(subsUrl.indexOf('language=arabic') > 0 && subsUrl.indexOf('limit=100') > 0, subsUrl);
    assert.ok(subsUrl.indexOf('seasonNumber=2') > 0 && subsUrl.indexOf('episodeNumber=5') > 0, subsUrl);

    var subs = SubSearch.mapSsSubs({ success: true, data: [
        { subtitleId: 6789, language: 'arabic', releaseInfo: ['Show.S02E05.1080p'] }
    ] }, q, 'ar');
    assert.strictEqual(subs.length, 1);
    assert.strictEqual(subs[0].url, 'https://api.subsource.net/api/v1/subtitles/6789/download');
    assert.strictEqual(subs[0].pack, true);

    // A film with the wrong year is a remake, not this file.
    var filmQ = SubSearch.parse('Inception.2010.1080p.mkv');
    var film = SubSearch.mapSsMovies({ success: true, data: [
        { movieId: 9, type: 'movie', title: 'Inception', releaseYear: 2024 }
    ] }, filmQ);
    assert.strictEqual(film, null);
});

test('ranking: the release that carries the file name wins, one clear match is auto-picked', function () {
    var video = 'Show.S01E02.1080p.WEB-DL.mkv';
    var list = SubSearch.score([
        { provider: 'subsource', release: 'Something.Else.2020', lang: 'AR' },
        { provider: 'subdl', release: 'Show.S01E02.1080p.WEB-DL', lang: 'AR' },
        { provider: 'subdl', release: 'Show.S01E02.720p.HDTV', lang: 'AR' }
    ], video);
    assert.strictEqual(list[0].release, 'Show.S01E02.1080p.WEB-DL');
    assert.ok(list[0].score >= SubSearch.STRONG);
    // Two names carry every word of the file's own: the viewer picks.
    assert.strictEqual(SubSearch.autoPick(list), null);

    var one = SubSearch.score([{ provider: 'subdl', release: 'Show.S01E02.1080p.WEB-DL', lang: 'AR' }], video);
    assert.strictEqual(SubSearch.autoPick(one).release, 'Show.S01E02.1080p.WEB-DL');

    var weak = SubSearch.score([{ provider: 'subdl', release: 'Unrelated.Film.1999', lang: 'AR' }], video);
    assert.strictEqual(SubSearch.autoPick(weak), null);
    assert.strictEqual(SubSearch.label(one[0]), '[AR] Show.S01E02.1080p.WEB-DL · SubDL');
});

/* A fake network: routes is { urlPrefix: { text } | { bytes } | Error }. */
function fakeHttp(routes, calls) {
    return {
        get: function (url, opts, cb) {
            if (calls) calls.push({ url: url, opts: opts });
            var key = Object.keys(routes).filter(function (p) { return url.indexOf(p) === 0; })[0];
            var r = key ? routes[key] : new Error('no route for ' + url);
            setTimeout(function () {
                if (r instanceof Error) { cb(r); return; }
                cb(null, r.bytes ? { bytes: r.bytes } : { text: JSON.stringify(r) });
            }, 0);
        }
    };
}

test('search asks both sites, keeps only the wanted language, and says what failed', function (t, done) {
    var calls = [];
    SubSearch.setHttp(fakeHttp({
        'https://api.subdl.com/api/v1/subtitles?api_key=K1&file_name': { status: true, subtitles: [
            { release_name: 'Show.S01E02.1080p.WEB-DL', name: 'a.srt', url: '/subtitle/1-2.zip', language: 'AR' }
        ] },
        'https://api.subsource.net/api/v1/movies/search': { success: true, data: [
            { movieId: 7, type: 'series', title: 'Show', season: 1 }
        ] },
        'https://api.subsource.net/api/v1/subtitles?movieId=7': { success: true, data: [
            { subtitleId: 42, language: 'arabic', releaseInfo: ['Show.S01E02.720p'] },
            { subtitleId: 43, language: 'english', releaseInfo: ['Show.S01E02.720p'] }
        ] }
    }, calls), 0);

    SubSearch.search({ name: 'Show.S01E02.1080p.WEB-DL.mkv', lang: 'ar', subdlKey: 'K1', subsourceKey: 'K2' },
        function (err, list, notes) {
            assert.ifError(err);
            assert.deepStrictEqual(notes, []);
            assert.strictEqual(list.length, 2, 'one SubDL file, one SubSource file (not the English one)');
            assert.strictEqual(list[0].provider, 'subdl');
            assert.strictEqual(list[0].release, 'Show.S01E02.1080p.WEB-DL');
            assert.ok(list[1].release.indexOf('720p') > 0);
            // The SubSource calls carry the key as its own header.
            var ssCall = calls.filter(function (c) { return c.url.indexOf('movies/search') > 0; })[0];
            assert.strictEqual(ssCall.opts.headers['X-API-Key'], 'K2');
            done();
        });
});

test('search without keys says so instead of pretending nothing was found', function (t, done) {
    SubSearch.search({ name: 'Film.2019.mkv', lang: 'ar' }, function (err, list, notes) {
        assert.ifError(err);
        assert.deepStrictEqual(list, []);
        assert.deepStrictEqual(notes.sort(), ['subdl:nokey', 'subsource:nokey']);
        done();
    });
});

test('a downloaded SubDL file is decoded to text and cleaned up', function (t, done) {
    // windows-1256 Arabic, as the sites often hand it over.
    var bytes = Buffer.from([0x31, 0x0a, 0x30, 0x30, 0x3a, 0x30, 0x30, 0x3a, 0x30, 0x31, 0x2c, 0x30,
                             0x30, 0x30, 0x20, 0x2d, 0x2d, 0x3e, 0x20, 0x30, 0x30, 0x3a, 0x30, 0x30,
                             0x3a, 0x30, 0x32, 0x2c, 0x30, 0x30, 0x30, 0x0a, 0xcd, 0xc8, 0x0a]);
    SubSearch.setHttp(fakeHttp({ 'https://dl.subdl.com/subtitle/1/f1': { bytes: bytes } }), 0);
    SubSearch.download({ provider: 'subdl', url: 'https://dl.subdl.com/subtitle/1/f1', name: 'a.srt', ext: 'srt', pack: false },
        { name: 'Film.2019.mkv', lang: 'ar' }, function (err, got) {
            assert.ifError(err);
            assert.strictEqual(got.ext, 'srt');
            assert.ok(got.text.indexOf('00:00:01,000 --> 00:00:02,000') > 0, got.text);
            assert.ok(got.text.indexOf('\u062d\u0628') > 0, 'Arabic from windows-1256: ' + got.text);
            assert.ok(got.text.indexOf('\n') > 0 && got.text.indexOf('\r') < 0);
            done();
        });
});

test('a SubSource zip gives up the file for the episode that is playing', function (t, done) {
    var zip = makeZip([
        { name: 'Show.S01E01.srt', data: '1\n00:00:01,000 --> 00:00:02,000\nfirst episode\n' },
        { name: 'Show.S01E02.srt', data: '1\n00:00:01,000 --> 00:00:02,000\nsecond episode\n' }
    ]);
    SubSearch.setHttp(fakeHttp({ 'https://api.subsource.net/api/v1/subtitles/9/download': { bytes: zip } }), 0);
    SubSearch.download({ provider: 'subsource', url: 'https://api.subsource.net/api/v1/subtitles/9/download', name: '9', ext: 'srt', pack: true },
        { name: 'Show.S01E02.1080p.mkv', subsourceKey: 'K2' }, function (err, got) {
            assert.ifError(err);
            assert.strictEqual(got.name, 'Show.S01E02.srt');
            assert.ok(got.text.indexOf('second episode') > 0, got.text);
            done();
        });
});

/* ── 1.0.4: the names real folders carry, and the retries they need ─── */

test('a site tag in the file name is not part of the title', function () {
    var q = SubSearch.parse('[EgyBest].Harry.Potter.And.The.Sorcerers.Stone.2001.BluRay.1080p.x264.mp4');
    assert.strictEqual(q.title, 'Harry Potter And The Sorcerers Stone');
    assert.strictEqual(q.year, 2001);
    assert.strictEqual(q.isTv, false);
    assert.strictEqual(q.ext, 'mp4');
    // The tag is not part of the release either, so it cannot skew a match.
    assert.deepStrictEqual(SubSearch.tokens(q.fileName).indexOf('egybest'), -1);

    // Other shapes of the same thing.
    assert.strictEqual(SubSearch.parse('{rarbg}Film.2019.1080p.mkv').title, 'Film');
    assert.strictEqual(SubSearch.parse('Film.(2019).1080p.mkv').year, 2019);
    assert.strictEqual(SubSearch.parse('EgyBest - Film 2019 1080p.mkv').title, 'Film');
    assert.strictEqual(SubSearch.parse('Film.2019.(1080p).mkv').title, 'Film');
});

test('a film titled two ways is still found on SubSource', function () {
    // Their row says Sorcerer's, the file says Sorcerers.
    var q = SubSearch.parse('[EgyBest].Harry.Potter.And.The.Sorcerers.Stone.2001.BluRay.1080p.x264.mp4');
    var movie = SubSearch.mapSsMovies({ success: true, data: [
        { movieId: 42203, type: 'movie', title: "Harry Potter and the Sorcerer's Stone", releaseYear: 2001 },
        { movieId: 999, type: 'movie', title: 'Harry Potter and the Deathly Hallows', releaseYear: 2011 }
    ] }, q);
    assert.strictEqual(movie.movieId, 42203);

    // A sequel is not swallowed by its own first film.
    var matrix = SubSearch.parse('The.Matrix.1999.1080p.mkv');
    assert.strictEqual(SubSearch.mapSsMovies({ success: true, data: [
        { movieId: 5, type: 'movie', title: 'The Matrix Reloaded', releaseYear: 2003 }
    ] }, matrix), null);
});

test('SubDL is asked again with fewer words when the title finds nothing', function (t, done) {
    var calls = [];
    var no = { status: false, error: "can't find movie or tv" };
    SubSearch.setHttp(fakeHttp({
        'https://api.subdl.com/api/v1/subtitles?api_key=K1&file_name': no,
        // The whole title answers "can't find" too; only a refusal of the key
        // ends the chain early (1.0.6).
        'https://api.subdl.com/api/v1/subtitles?api_key=K1&film_name=Harry%20Potter%20And%20The%20Sorcerers%20Stone': no,
        'https://api.subdl.com/api/v1/subtitles?api_key=K1&film_name=Harry%20Potter%20And&year=2001':
            { status: true, subtitles: [
                { release_name: 'Harry.Potter.And.The.Sorcerers.Stone.2001.BluRay.1080p.x264', name: 'a.srt',
                  url: '/subtitle/9-1.zip', language: 'AR' }
            ] }
    }, calls), 0);

    SubSearch.search({ name: '[EgyBest].Harry.Potter.And.The.Sorcerers.Stone.2001.BluRay.1080p.x264.mp4',
                       lang: 'ar', subdlKey: 'K1' },
        function (err, list) {
            assert.ifError(err);
            assert.strictEqual(list.length, 1, 'the shorter title found it');
            assert.strictEqual(list[0].provider, 'subdl');
            var titles = calls.filter(function (c) { return c.url.indexOf('film_name=') > 0; });
            assert.ok(titles.length >= 2, 'the full title was tried before the shorter one');
            assert.ok(titles[0].url.indexOf('Harry%20Potter%20And%20The%20Sorcerers%20Stone') > 0, titles[0].url);
            assert.ok(calls[0].url.indexOf('file_name=Harry.Potter.And.The.Sorcerers.Stone.2001.BluRay.1080p.x264.mp4') > 0,
                      'the release name is asked first, with the extension it really has');
            done();
        });
});

test('the title queries step down a word at a time and stop at two', function () {
    assert.deepStrictEqual(SubSearch.titleQueries({ title: 'Harry Potter And The Sorcerers Stone' }),
        ['Harry Potter And The Sorcerers Stone', 'Harry Potter And', 'Harry Potter']);
    assert.deepStrictEqual(SubSearch.titleQueries({ title: 'Inception' }), ['Inception']);
});

test('a release group after the last dash is not part of the title', function () {
    var q = SubSearch.parse('Film.2019.1080p.BluRay.x264-GROUP.mkv');
    assert.strictEqual(q.title, 'Film');
    assert.strictEqual(q.year, 2019);
    // A real hyphen in a title survives: only a tag before the dash is cut.
    assert.strictEqual(SubSearch.parse('Spider-Man.2002.1080p.BluRay.x264-SPARKS.mkv').title, 'Spider Man');
    assert.strictEqual(SubSearch.parse('Spider-Man.mkv').title, 'Spider Man');
    // And the group does not count when two releases are compared.
    assert.deepStrictEqual(SubSearch.tokens('Film.2019.1080p.BluRay.x264-GROUP.mkv'), ['film']);
    assert.strictEqual(SubSearch.similarity('Film.2019.1080p.BluRay.x264-GROUP.mkv', 'Film.2019.1080p.WEB-DL'), 1);
});

test('the whole pile of junk comes off one name', function () {
    var q = SubSearch.parse('[EgyBest] The.Matrix.1999.2160p.UHD.BluRay.REMUX.HDR.10bit.DDP5.1.Atmos-FraMeSToR.mkv');
    assert.strictEqual(q.title, 'The Matrix');
    assert.strictEqual(q.year, 1999);
    assert.strictEqual(q.isTv, false);
    assert.strictEqual(q.ext, 'mkv');
    // The release name itself keeps its group: that is what SubDL matches on.
    assert.strictEqual(q.base, 'The.Matrix.1999.2160p.UHD.BluRay.REMUX.HDR.10bit.DDP5.1.Atmos-FraMeSToR');
});
